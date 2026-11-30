"""Convierte un mensaje en una `Extraction` validada y la pasa a borradores de dominio."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

import structlog

from gastos.domain.budget import BudgetDraft
from gastos.domain.correction import CorrectionDraft, CorrectionExample
from gastos.domain.debt import DebtDraft, PaymentDraft, clean_counterparty
from gastos.domain.exchange import ExchangeDraft
from gastos.domain.transaction import FALLBACK_CATEGORY, TransactionDraft, concept_or_none
from gastos.extraction.prompt import PROMPT_VERSION, system_prompt, user_prompt
from gastos.extraction.schema import (
    Extraction,
    ParsedBudget,
    ParsedCorrection,
    ParsedDebt,
    ParsedDebtPayment,
    ParsedExchange,
    ParsedTransaction,
)
from gastos.llm.base import LLMClient

log = structlog.get_logger()


@dataclass(frozen=True, slots=True)
class Categories:
    expense: Sequence[str]
    income: Sequence[str]


class Extractor:
    def __init__(self, llm: LLMClient) -> None:
        self._llm = llm

    async def extract(
        self,
        text: str,
        categories: Categories,
        now_local: datetime,
        previous: tuple[str, str] | None = None,
        corrections: Sequence[CorrectionExample] = (),
    ) -> Extraction:
        """`previous` = (mensaje anterior, pregunta del bot) si `text` responde a esa pregunta.

        `corrections` son las últimas correcciones del usuario: van al prompt como ejemplos.
        """
        extraction = await self._llm.structured(
            system=system_prompt(categories.expense, categories.income, now_local, corrections),
            prompt=user_prompt(text, previous),
            schema=Extraction,
        )
        log.info(
            "message_extracted",
            prompt_version=PROMPT_VERSION,
            intent=extraction.intent,
            transactions=len(extraction.transactions),
            exchange=extraction.exchange is not None,
            correction=extraction.correction is not None,
            debt=extraction.debt is not None,
            debt_payment=extraction.debt_payment is not None,
            learned_from=len(corrections),
            # Herramienta y parámetros elegidos: sin datos del usuario, solo la decisión.
            query=extraction.query.model_dump(exclude_none=True, exclude_defaults=True)
            if extraction.query
            else None,
            followup=previous is not None,
            confidence=extraction.confidence,
        )
        return extraction


def to_drafts(
    parsed: Sequence[ParsedTransaction], categories: Categories, now_local: datetime
) -> list[TransactionDraft]:
    """Pasa la salida del LLM al dominio: montos a Decimal, fechas con zona y categorías válidas.

    Una categoría que no está en la lista se descarta (el servicio usa la de respaldo) y una
    fecha futura o ilegible se toma como "ahora".
    """
    drafts: list[TransactionDraft] = []
    for item in parsed:
        valid = categories.expense if item.kind == "expense" else categories.income
        category = item.category if item.category in valid else None
        # Sin concepto, una categoría concreta lo dice («gasté 15 en comida»); la de
        # respaldo («otros») no dice nada y el bot pregunta (ADR 0020).
        concept = concept_or_none(item.description)
        if concept is None and category is not None and category != FALLBACK_CATEGORY[item.kind]:
            concept = category
        drafts.append(
            TransactionDraft(
                kind=item.kind,
                amount=_to_decimal(item.amount),
                currency=item.currency,
                currency_confidence=item.currency_confidence,
                description=concept,
                category=category,
                account_hint=item.account_hint,
                occurred_at=_parse_occurred_at(item.occurred_at, now_local),
            )
        )
    return drafts


def to_correction_draft(parsed: ParsedCorrection) -> CorrectionDraft:
    return CorrectionDraft(
        category=parsed.category,
        currency=parsed.currency,
        amount=_optional_decimal(parsed.amount),
        kind=parsed.kind,
        account_hint=parsed.account_hint,
        target_hint=parsed.target_hint,
    )


def to_debt_draft(parsed: ParsedDebt, categories: Categories) -> DebtDraft:
    """Deuda del LLM al dominio; la categoría solo si es una de gasto de la lista."""
    description = (parsed.description or "").strip()[:200] or None
    return DebtDraft(
        direction=parsed.direction,
        counterparty=clean_counterparty(parsed.counterparty),
        amount=_to_decimal(parsed.amount),
        currency=parsed.currency,
        currency_confidence=parsed.currency_confidence,
        category=parsed.category if parsed.category in categories.expense else None,
        description=description,
    )


def to_payment_draft(parsed: ParsedDebtPayment) -> PaymentDraft:
    return PaymentDraft(
        direction=parsed.direction,
        counterparty=clean_counterparty(parsed.counterparty),
        amount=_optional_decimal(parsed.amount),
        currency=parsed.currency,
        account_hint=parsed.account_hint,
        debt_amount=_optional_decimal(parsed.debt_amount),
        debt_currency=parsed.debt_currency,
    )


def to_budget_draft(parsed: ParsedBudget) -> BudgetDraft:
    category = (parsed.category or "").strip().casefold() or None
    return BudgetDraft(
        category=category,
        amount=_optional_decimal(parsed.amount),
        currency=parsed.currency,
        remove=parsed.remove,
    )


def to_exchange_draft(parsed: ParsedExchange, now_local: datetime) -> ExchangeDraft:
    return ExchangeDraft(
        from_currency=parsed.from_currency,
        to_currency=parsed.to_currency,
        from_amount=_optional_decimal(parsed.from_amount),
        to_amount=_optional_decimal(parsed.to_amount),
        quoted_rate=None if parsed.rate is None else _exact_decimal(parsed.rate),
        from_account_hint=parsed.from_account_hint,
        to_account_hint=parsed.to_account_hint,
        occurred_at=_parse_occurred_at(parsed.occurred_at, now_local),
    )


def _exact_decimal(value: float) -> Decimal:
    """El LLM entrega float; se pasa por str para no arrastrar errores binarios (0.1 → 0.1)."""
    try:
        return Decimal(str(value))
    except InvalidOperation as exc:
        raise ValueError(f"número inválido: {value}") from exc


def _to_decimal(value: float) -> Decimal:
    """Monto a la escala de la base de datos (numeric(20,6))."""
    return _exact_decimal(value).quantize(Decimal("1e-6"))


def _optional_decimal(value: float | None) -> Decimal | None:
    return None if value is None else _to_decimal(value)


def _parse_occurred_at(value: str | None, now_local: datetime) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        log.warning("llm_bad_date", value=value)
        return None
    if parsed.tzinfo is None:
        tz = now_local.tzinfo or ZoneInfo("UTC")
        parsed = parsed.replace(tzinfo=tz)
    return None if parsed > now_local else parsed
