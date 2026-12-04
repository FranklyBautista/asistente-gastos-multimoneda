"""Reglas del bot que la base repite para el registro manual desde la app (Fase 14).

create_transaction y edit_transaction no pasan por Python: si una lista cambia aquí y no en la
migración, la app aceptaría conceptos que el bot rechaza (o al revés).
"""

import re
from pathlib import Path

import pytest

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


@pytest.mark.parametrize("function", ["create_transaction", "edit_transaction"])
def test_la_base_rechaza_los_mismos_conceptos_genericos(function: str) -> None:
    # edit_transaction los revisa al corregir el concepto (migración 20261204120000).
    body = _latest_function_body(function)
    in_list = re.search(r"lower\(v_description\) in \((.*?)\)", body, re.S)
    assert in_list is not None
    sql_concepts = set(re.findall(r"'([^']*)'", in_list.group(1)))
    assert sql_concepts == set(GENERIC_CONCEPTS)
