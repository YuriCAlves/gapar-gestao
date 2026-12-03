"""Correções antes da extensão: idade numérica, máscaras validadas no back e perfis neutros."""
from datetime import date

import pytest

from app.extensions import db
from app.models.adoption import Adoption
from app.models.animal import Animal
from app.utils.idade import meses_entre, subtrair_meses, texto_da_idade, valor_e_unidade
from app.utils.pii import cpf_valido
from app.utils.validation import ApiError, parse_cpf, parse_telefone

BASE = {"nome": "Bidu", "sexo": "Macho", "porte": "Médio"}


# --- Correção 1: idade ---------------------------------------------------------------------

def test_subtrair_meses_ajusta_fim_do_mes():
    assert subtrair_meses(date(2026, 3, 31), 1) == date(2026, 2, 28)
    assert subtrair_meses(date(2026, 1, 15), 13) == date(2024, 12, 15)
    assert meses_entre(date(2024, 12, 15), date(2026, 1, 14)) == 12
    assert meses_entre(date(2024, 12, 15), date(2026, 1, 15)) == 13


@pytest.mark.parametrize("meses,texto,par", [
    (0, "menos de 1 mês", (0, "meses")), (1, "1 mês", (1, "meses")), (8, "8 meses", (8, "meses")),
    (23, "23 meses", (23, "meses")), (24, "2 anos", (2, "anos")), (12 * 3 + 5, "3 anos", (3, "anos")),
])
def test_exibicao_da_idade(meses, texto, par):
    assert texto_da_idade(meses) == texto
    assert valor_e_unidade(meses) == par


@pytest.mark.parametrize("valor,unidade,meses", [(8, "meses", 8), ("3", "anos", 36), (0, "meses", 0), (30, "anos", 360)])
def test_cadastro_guarda_idade_em_meses(vol_client, valor, unidade, meses):
    r = vol_client.post("/api/animais", json={**BASE, "idade_valor": valor, "idade_unidade": unidade,
                                              "idade_aproximada": True})
    assert r.status_code == 201
    a = r.get_json()["animal"]
    assert a["idade_meses"] == meses and a["idade_aproximada"] is True
    assert a["data_nascimento_estimada"] == subtrair_meses(date.today(), meses).isoformat()
    assert "idade_estimada" not in a


@pytest.mark.parametrize("extra", [
    {}, {"idade_valor": 3}, {"idade_unidade": "anos"}, {"idade_valor": "2,5", "idade_unidade": "anos"},
    {"idade_valor": "uns 3", "idade_unidade": "meses"}, {"idade_valor": -1, "idade_unidade": "anos"},
    {"idade_valor": 24, "idade_unidade": "meses"}, {"idade_valor": 31, "idade_unidade": "anos"},
    {"idade_valor": 2, "idade_unidade": "semanas"}, {"idade_valor": True, "idade_unidade": "anos"},
])
def test_cadastro_recusa_idade_invalida_ou_ausente(vol_client, extra):
    assert vol_client.post("/api/animais", json={**BASE, **extra}).status_code == 400


def test_edicao_da_idade_nao_rejuvenesce_quando_igual(vol_client, app):
    a = Animal(**BASE, status_operacional="em acolhimento", data_entrada=date.today(),
               data_nascimento_estimada=subtrair_meses(date.today(), 12 * 4 + 7))
    db.session.add(a)
    db.session.commit()
    # A tela mostra "4 anos"; reenviar 4 anos mantém a data original
    r = vol_client.patch(f"/api/animais/{a.id}", json={"idade_valor": 4, "idade_unidade": "anos", "pelagem": "Preta"})
    assert r.status_code == 200 and r.get_json()["animal"]["idade_meses"] == 12 * 4 + 7
    r = vol_client.patch(f"/api/animais/{a.id}", json={"idade_valor": 6, "idade_unidade": "meses"})
    assert r.get_json()["animal"]["idade_meses"] == 6
    assert vol_client.patch(f"/api/animais/{a.id}", json={"idade_valor": 6}).status_code == 400


def test_filtro_por_faixa_etaria(vol_client, app):
    hoje = date.today()
    for nome, meses in (("Filhote", 5), ("Jovem", 20), ("Adulto", 60), ("Senior", 120)):
        db.session.add(Animal(nome=nome, sexo="Macho", porte="Médio", status_operacional="em acolhimento",
                              data_entrada=hoje, data_nascimento_estimada=subtrair_meses(hoje, meses)))
    db.session.add(Animal(nome="SemIdade", sexo="Macho", porte="Médio", status_operacional="em acolhimento",
                          data_entrada=hoje))
    db.session.commit()
    for faixa, esperado in (("filhote", "Filhote"), ("jovem", "Jovem"), ("adulto", "Adulto"), ("senior", "Senior")):
        nomes = [a["nome"] for a in vol_client.get(f"/api/animais?faixa_etaria={faixa}").get_json()["animais"]]
        assert nomes == [esperado]
    assert vol_client.get("/api/animais?faixa_etaria=velho").status_code == 400


# --- Correção 2: máscaras validadas no back ------------------------------------------------

def test_cpf_digito_verificador():
    assert cpf_valido("52998224725") and not cpf_valido("52998224724") and not cpf_valido("11111111111")
    assert parse_cpf("529.982.247-25") == "52998224725" and parse_cpf("") is None
    for ruim in ("123", "529.982.247-24", "000.000.000-00"):
        with pytest.raises(ApiError):
            parse_cpf(ruim)


@pytest.mark.parametrize("entrada,saida", [("(85) 99999-8888", "85999998888"), ("85 3333-4444", "8533334444")])
def test_telefone_aceito_e_guardado_sem_mascara(entrada, saida):
    assert parse_telefone(entrada) == saida


@pytest.mark.parametrize("ruim", ["9999-8888", "(05) 99999-8888", "(85) 89999-8888", "859999988881", "abc"])
def test_telefone_invalido(ruim):
    with pytest.raises(ApiError):
        parse_telefone(ruim)


@pytest.mark.parametrize("extra", [{"peso_kg": "12,555"}, {"peso_kg": "121"}])
def test_peso_com_limite_e_casas(vol_client, extra):
    assert vol_client.post("/api/animais", json={**BASE, "idade_valor": 1, "idade_unidade": "anos", **extra}).status_code == 400


def test_peso_decimal_volta_como_numero(vol_client):
    r = vol_client.post("/api/animais", json={**BASE, "idade_valor": 1, "idade_unidade": "anos", "peso_kg": "12,5"})
    assert r.get_json()["animal"]["peso_kg"] == 12.5


def test_adocao_guarda_telefone_e_cpf_sem_mascara(vol_client, app):
    a = Animal(**BASE, status_operacional="disponível", data_entrada=date.today())
    db.session.add(a)
    db.session.commit()
    r = vol_client.post(f"/api/adocoes/{a.id}", json={
        "adotante_nome": "  Ana   Maria ", "adotante_telefone": "(85) 99999-8888", "adotante_cpf": "529.982.247-25"})
    assert r.status_code == 201
    adocao = db.session.query(Adoption).filter_by(animal_id=a.id).one()
    assert (adocao.adotante_nome, adocao.adotante_telefone, adocao.adotante_cpf) == ("Ana Maria", "85999998888", "52998224725")


@pytest.mark.parametrize("extra", [
    {"adotante_nome": "Ana 2"}, {"adotante_telefone": "9999-8888"}, {"adotante_cpf": "529.982.247-24"}])
def test_adocao_recusa_formato_invalido(vol_client, app, extra):
    a = Animal(**BASE, status_operacional="disponível", data_entrada=date.today())
    db.session.add(a)
    db.session.commit()
    payload = {"adotante_nome": "Ana", "adotante_telefone": "85999998888", **extra}
    assert vol_client.post(f"/api/adocoes/{a.id}", json=payload).status_code == 400


def test_nao_apto_guarda_sem_mascara_e_busca_com_mascara(admin_client):
    r = admin_client.post("/api/admin/nao-aptos", json={
        "nome": "Fulano", "motivo_impedimento": "x", "cpf": "529.982.247-25", "telefone": "(85) 3333-4444"})
    assert r.status_code == 201
    item = r.get_json()["nao_apto"]
    # Guardado só com dígitos (e cifrado na extensão); a API devolve formatado para exibição
    assert item["cpf"] == "529.982.247-25"
    # Na extensão a busca é por POST e só com o número completo (D2); a máscara digitada é ignorada
    assert admin_client.post("/api/admin/nao-aptos/busca", json={"telefone": "(85) 3333-4444"}).get_json()["total"] == 1


# --- Correção 3: mensagens sem cargo no feminino fixo --------------------------------------

def test_mensagem_de_acesso_exclusivo_neutra(vol_client):
    corpo = vol_client.get("/api/admin/whitelist").get_json()
    assert "Administração" in corpo["mensagem"] and "Administradora" not in corpo["mensagem"]
