"""Idade do animal (correção 1).

Guarda-se a data de nascimento estimada: a idade se atualiza sozinha com o tempo e as listagens
podem filtrar por faixa etária. A tela recebe a idade de volta em meses (até 23) ou em anos.
"""
import calendar
from datetime import date


def subtrair_meses(base: date, meses: int) -> date:
    """`base` menos `meses` meses, ajustando o dia ao fim do mês quando preciso (31/03 - 1 = 28/02)."""
    total = base.year * 12 + (base.month - 1) - meses
    ano, mes = divmod(total, 12)
    mes += 1
    return date(ano, mes, min(base.day, calendar.monthrange(ano, mes)[1]))


def meses_entre(inicio: date, fim: date) -> int:
    """Meses completos de `inicio` até `fim` (nunca negativo)."""
    meses = (fim.year - inicio.year) * 12 + (fim.month - inicio.month)
    if fim.day < inicio.day:
        meses -= 1
    return max(meses, 0)


def valor_e_unidade(meses: int):
    """Até 23 meses a idade é dita em meses; a partir de 24, em anos completos."""
    if meses < 24:
        return meses, "meses"
    return meses // 12, "anos"


def texto_da_idade(meses: int) -> str:
    valor, unidade = valor_e_unidade(meses)
    if unidade == "meses":
        if valor == 0:
            return "menos de 1 mês"
        return "1 mês" if valor == 1 else f"{valor} meses"
    return "1 ano" if valor == 1 else f"{valor} anos"


# Faixas etárias do filtro da listagem, em meses: [mínimo, máximo)
FAIXAS_ETARIAS = {
    "filhote": (0, 12),     # até 1 ano
    "jovem": (12, 36),      # de 1 a 3 anos
    "adulto": (36, 96),     # de 3 a 8 anos
    "senior": (96, None),   # 8 anos ou mais
}
