"""correcoes antes da extensao: idade numerica, peso decimal e CPF/telefone sem mascara

Revision ID: c0003
Revises: 0002
Create Date: 2026-12-03 16:00:00

O que esta migração faz:

1. Correção 1 (idade): troca o texto livre `animals.idade_estimada` ("2 anos", "uns 3 meses") por
   `data_nascimento_estimada` (DATE) + `idade_aproximada` (BOOLEAN). A idade passa a se atualizar
   sozinha e a listagem filtra por faixa etária. Textos com número e unidade são convertidos a
   partir da data do cadastro; textos sem número ("filhote") ficam sem idade e são registrados no log.
2. Correção 2 (máscaras): `animals.peso_kg` vira NUMERIC(5,2); CPF e telefone de `adoptions` e
   `non_eligible_people` passam a ser guardados só com dígitos.

O identificador `c0003` não colide com as migrações da ampliação: na branch feat/cp01-nucleo a cadeia
é 0002 -> c0003 -> 0003a -> 0004 ... (a c0003 normaliza CPF/telefone em texto antes de a 0003a cifrá-los).
"""
import calendar
import logging
import re
from datetime import date, datetime

import sqlalchemy as sa
from alembic import op


revision = "c0003"
down_revision = "0002"
branch_labels = None
depends_on = None

log = logging.getLogger("alembic.runtime.migration")

_IDADE_RE = re.compile(r"(\d+)\s*(ano|anos|a|mes|meses|mês|m)?\b", re.IGNORECASE)


def _subtrair_meses(base, meses):
    total = base.year * 12 + (base.month - 1) - meses
    ano, mes = divmod(total, 12)
    mes += 1
    return date(ano, mes, min(base.day, calendar.monthrange(ano, mes)[1]))


def _meses_do_texto(texto):
    """'2 anos' -> 24; '8 meses' -> 8; '3' -> 36 (número sem unidade = anos); sem número -> None."""
    if not texto:
        return None
    achado = _IDADE_RE.search(texto)
    if not achado:
        return None
    numero = int(achado.group(1))
    unidade = (achado.group(2) or "anos").lower()
    meses = numero if unidade.startswith("m") else numero * 12
    return meses if meses <= 30 * 12 else None


def _como_data(valor):
    if isinstance(valor, datetime):
        return valor.date()
    if isinstance(valor, date):
        return valor
    return datetime.fromisoformat(str(valor)).date()


def _digitos(valor):
    return re.sub(r"\D", "", valor) if valor else valor


def upgrade():
    bind = op.get_bind()
    postgres = bind.dialect.name == "postgresql"

    # 1. Idade -------------------------------------------------------------------------------
    with op.batch_alter_table("animals") as batch:
        batch.add_column(sa.Column("data_nascimento_estimada", sa.Date(), nullable=True))
        batch.add_column(sa.Column("idade_aproximada", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_index("ix_animals_data_nascimento_estimada", "animals", ["data_nascimento_estimada"])

    animais = sa.table("animals", sa.column("id", sa.Integer), sa.column("idade_estimada", sa.String),
                       sa.column("created_at", sa.DateTime), sa.column("data_nascimento_estimada", sa.Date),
                       sa.column("idade_aproximada", sa.Boolean))
    linhas = bind.execute(sa.select(animais.c.id, animais.c.idade_estimada, animais.c.created_at)
                          .where(animais.c.idade_estimada.isnot(None))).fetchall()
    for animal_id, texto, criado_em in linhas:
        meses = _meses_do_texto(texto)
        if meses is None:
            log.warning("animal %s: idade '%s' sem número reconhecível; fica sem idade.", animal_id, texto)
            continue
        bind.execute(animais.update().where(animais.c.id == animal_id).values(
            data_nascimento_estimada=_subtrair_meses(_como_data(criado_em), meses), idade_aproximada=True))

    with op.batch_alter_table("animals") as batch:
        batch.drop_column("idade_estimada")

    # 2. Peso decimal --------------------------------------------------------------------------
    with op.batch_alter_table("animals") as batch:
        batch.alter_column("peso_kg", type_=sa.Numeric(5, 2), existing_nullable=True,
                           postgresql_using="round(peso_kg::numeric, 2)" if postgres else None)

    # 3. CPF e telefone só com dígitos ---------------------------------------------------------
    for tabela, colunas in (("adoptions", ("adotante_telefone", "adotante_cpf")),
                            ("non_eligible_people", ("telefone", "cpf"))):
        t = sa.table(tabela, sa.column("id", sa.Integer), *(sa.column(c, sa.String) for c in colunas))
        for linha in bind.execute(sa.select(t.c.id, *(t.c[c] for c in colunas))).fetchall():
            novos = {c: _digitos(linha[i + 1]) for i, c in enumerate(colunas)}
            if any(novos[c] != linha[i + 1] for i, c in enumerate(colunas)):
                bind.execute(t.update().where(t.c.id == linha[0]).values(**novos))


def downgrade():
    bind = op.get_bind()
    postgres = bind.dialect.name == "postgresql"

    with op.batch_alter_table("animals") as batch:
        batch.alter_column("peso_kg", type_=sa.Float(), existing_nullable=True,
                           postgresql_using="peso_kg::double precision" if postgres else None)
        batch.add_column(sa.Column("idade_estimada", sa.String(50), nullable=True))

    animais = sa.table("animals", sa.column("id", sa.Integer), sa.column("idade_estimada", sa.String),
                       sa.column("data_nascimento_estimada", sa.Date))
    hoje = date.today()
    for animal_id, nascimento in bind.execute(
            sa.select(animais.c.id, animais.c.data_nascimento_estimada)
            .where(animais.c.data_nascimento_estimada.isnot(None))).fetchall():
        nascimento = _como_data(nascimento)
        meses = (hoje.year - nascimento.year) * 12 + hoje.month - nascimento.month - (hoje.day < nascimento.day)
        texto = f"{meses} meses" if meses < 24 else f"{meses // 12} anos"
        bind.execute(animais.update().where(animais.c.id == animal_id).values(idade_estimada=texto))

    op.drop_index("ix_animals_data_nascimento_estimada", table_name="animals")
    with op.batch_alter_table("animals") as batch:
        batch.drop_column("idade_aproximada")
        batch.drop_column("data_nascimento_estimada")
