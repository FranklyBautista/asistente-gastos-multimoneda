"""Reglas del bot que la base repite para el registro manual desde la app (Fase 14).

create_transaction no pasa por Python: si una lista cambia aquí y no en la migración, la app
aceptaría conceptos que el bot rechaza (o al revés).
"""

import re
from pathlib import Path

from gastos.domain.transaction import GENERIC_CONCEPTS

MIGRATIONS = Path(__file__).resolve().parents[3] / "supabase" / "migrations"


def _latest_function_body(name: str) -> str:
    """El cuerpo de la última migración que crea o reemplaza la función `name`."""
    pattern = re.compile(rf"create (?:or replace )?function {name}\(.*?\n\$\$;", re.S)
    bodies = [
        match.group(0)
        for path in sorted(MIGRATIONS.glob("*.sql"))
        for match in pattern.finditer(path.read_text(encoding="utf-8"))
    ]
    assert bodies, f"ninguna migración define {name}"
    return bodies[-1]


def test_create_transaction_rechaza_los_mismos_conceptos_genericos() -> None:
    body = _latest_function_body("create_transaction")
    in_list = re.search(r"lower\(v_description\) in \((.*?)\)", body, re.S)
    assert in_list is not None
    sql_concepts = set(re.findall(r"'([^']*)'", in_list.group(1)))
    assert sql_concepts == set(GENERIC_CONCEPTS)
