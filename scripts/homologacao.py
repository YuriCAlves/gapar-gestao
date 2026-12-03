"""Homologação do deploy (Checkpoint 7 e Fase 2): confere a aplicação publicada de fora para dentro.

Uso:
    python scripts/homologacao.py https://gapar.vercel.app
    python scripts/homologacao.py https://gapar.vercel.app --cookie "session=..."
    python scripts/homologacao.py http://localhost:5000 --permitir-http

Sem cookie de sessão, verifica roteamento, HTTPS, travas de acesso, configuração pública e os
pontos públicos/protegidos da Fase 2 sem alterar dados (pulando os cenários autenticados de escrita).
Com `--cookie` ou a variável de ambiente `GAPAR_HOMOLOG_COOKIE` (sessão de Administradora),
executa também os cenários de escrita da Fase 2 (Vitrine, Estoque, Microchip e Isolamento) e limpa
todos os registros temporários em `try/finally`.

Sai com código 1 se alguma verificação falhar. Verificações puladas (`[PULADO]`) não contam como falha.
"""
import argparse
import os
import re
import sys
import time
from datetime import date, timedelta
from urllib.parse import parse_qs, urlparse

import requests

TIMEOUT = 20
FLAGS_FASE2 = ("vitrine", "estoque", "microchip", "isolamento")
USER_AGENT_CRAWLER_OG = "WhatsApp/2.23.20.0"


def _normalizar_cookie(valor):
    """Aceita 'session=...' ou 'Cookie: session=...' e devolve o valor limpo do cabeçalho."""
    if not valor:
        return None
    texto = valor.strip()
    if texto.lower().startswith("cookie:"):
        texto = texto.split(":", 1)[1].strip()
    return texto or None


class Homologacao:
    def __init__(self, base, cookie=None, permitir_http=False):
        self.base = base.rstrip("/")
        self.permitir_http = bool(permitir_http)
        self.cookie_auth = _normalizar_cookie(cookie)
        self.falhas = 0
        self.pulados = 0
        self.sessao = requests.Session()
        self.sessao_auth = None
        self.auth_valida = False
        self.perfil_auth = None
        self.flags = {}
        self._execucao_tag = f"{int(time.time()) % 1000000:06d}"

        if self.cookie_auth:
            self.sessao_auth = requests.Session()
            self.sessao_auth.headers["Cookie"] = self.cookie_auth

    def _requisitar(self, metodo, caminho, autenticado=False, **kw):
        cliente = self.sessao_auth if autenticado else self.sessao
        kw.setdefault("timeout", TIMEOUT)
        kw.setdefault("allow_redirects", False)
        return cliente.request(metodo, self.base + caminho, **kw)

    def get(self, caminho, **kw):
        return self._requisitar("GET", caminho, **kw)

    def post(self, caminho, **kw):
        return self._requisitar("POST", caminho, **kw)

    def patch(self, caminho, **kw):
        return self._requisitar("PATCH", caminho, **kw)

    def delete(self, caminho, **kw):
        return self._requisitar("DELETE", caminho, **kw)

    @staticmethod
    def _eh_json(resposta):
        return resposta.headers.get("content-type", "").startswith("application/json")

    def _json(self, resposta):
        if not self._eh_json(resposta):
            return {}
        try:
            dados = resposta.json()
            return dados if isinstance(dados, dict) else {}
        except ValueError:
            return {}

    def checar(self, descricao, condicao, detalhe=""):
        status = "OK " if condicao else "FALHOU"
        sufixo = f" ({detalhe})" if detalhe and not condicao else ""
        print(f"[{status}] {descricao}{sufixo}")
        if not condicao:
            self.falhas += 1
        return bool(condicao)

    def pular(self, descricao, motivo=""):
        sufixo = f" ({motivo})" if motivo else ""
        print(f"[PULADO] {descricao}{sufixo}")
        self.pulados += 1

    def flag_ativa(self, nome):
        return bool(self.flags.get(nome))

    def _checar_exige_login(self, rota, descricao=None):
        r = self.get(rota)
        corpo = self._json(r)
        rotulo = descricao or f"{rota} exige login (401 em JSON)"
        return self.checar(
            rotulo,
            r.status_code == 401 and self._eh_json(r) and corpo.get("codigo") == 401,
            f"status {r.status_code}",
        )

    def _pode_executar_escrita(self, titulo_cenario):
        if not self.cookie_auth:
            self.pular(
                titulo_cenario,
                "sem sessão autenticada (informe --cookie ou GAPAR_HOMOLOG_COOKIE)",
            )
            return False
        if not self.auth_valida:
            self.pular(titulo_cenario, "sessão autenticada informada não está ativa")
            return False
        if self.perfil_auth != "Administradora":
            self.pular(
                titulo_cenario,
                f"requer perfil Administradora (perfil atual: {self.perfil_auth or 'desconhecido'})",
            )
            return False
        return True

    def _criar_animal_temporario(self, sufixo, extras=None):
        payload = {
            "nome": f"Homolog {sufixo} {self._execucao_tag}",
            "sexo": "Macho",
            "porte": "Médio",
        }
        if extras:
            payload.update(extras)
        r = self.post("/api/animais", autenticado=True, json=payload)
        corpo = self._json(r)
        return r, corpo, corpo.get("animal") or {}

    def _limpar_animal_temporario(self, animal_id, rotulo, *, despublicar=False, limpar_microchip=False):
        if not animal_id:
            return
        if despublicar:
            try:
                self.patch(
                    f"/api/animais/{animal_id}/vitrine",
                    autenticado=True,
                    json={"publicar": False},
                )
            except requests.RequestException:
                pass
        if limpar_microchip:
            try:
                r_chip = self.patch(
                    f"/api/animais/{animal_id}",
                    autenticado=True,
                    json={"numero_microchip": None},
                )
                self.checar(
                    f"{rotulo} · limpeza do microchip no animal temporário",
                    r_chip.status_code == 200,
                    f"status {r_chip.status_code}",
                )
            except requests.RequestException as exc:
                self.checar(f"{rotulo} · limpeza do microchip no animal temporário", False, str(exc))
        try:
            r_del = self.delete(f"/api/animais/{animal_id}", autenticado=True)
            self.checar(
                f"{rotulo} · exclusão lógica do animal temporário #{animal_id}",
                r_del.status_code == 200,
                f"status {r_del.status_code}",
            )
        except requests.RequestException as exc:
            self.checar(f"{rotulo} · exclusão lógica do animal temporário #{animal_id}", False, str(exc))

    def _verificar_sessao_autenticada(self):
        if not self.cookie_auth:
            return
        r = self.get("/auth/status", autenticado=True)
        corpo = self._json(r)
        self.auth_valida = r.status_code == 200 and corpo.get("autenticado") is True
        self.perfil_auth = corpo.get("role") or (corpo.get("usuario") or {}).get("role")
        self.checar(
            f"Sessão autenticada informada está ativa (perfil: {self.perfil_auth or 'indefinido'})",
            self.auth_valida,
            f"status {r.status_code}, corpo={str(corpo)[:120]}",
        )

    def _carregar_config_publica(self):
        r = self.get("/api/public/config")
        corpo = self._json(r)
        flags_brutas = corpo.get("flags")
        ok = r.status_code == 200 and self._eh_json(r) and isinstance(flags_brutas, dict)
        self.checar("API pública responde em /api/public/config com flags", ok, f"status {r.status_code}")
        if ok:
            self.flags = {chave: bool(valor) for chave, valor in flags_brutas.items()}
            resumo = ", ".join(f"{f}={'on' if self.flag_ativa(f) else 'off'}" for f in FLAGS_FASE2)
            print(f"       Flags Fase 2: {resumo}")
        else:
            self.flags = {}

    # ------------------------------------------------------------------
    # Cenários da Fase 2 (cada um pulado quando sua flag está desligada)
    # ------------------------------------------------------------------

    def _homologar_vitrine(self):
        if not self.flag_ativa("vitrine"):
            self.pular("Fase 2 · Vitrine (CP-02)", "flag 'vitrine' desligada")
            return

        print("\n--- Fase 2 · Vitrine (flag: vitrine) ---")
        r_lista = self.get("/api/public/animais", params={"pagina": 1})
        corpo_lista = self._json(r_lista)
        self.checar(
            "Vitrine · GET /api/public/animais?pagina=1 retorna 200 JSON",
            r_lista.status_code == 200
            and self._eh_json(r_lista)
            and isinstance(corpo_lista.get("animais"), list)
            and corpo_lista.get("pagina") == 1,
            f"status {r_lista.status_code}",
        )

        r_og = self.get(
            "/adote/slug-inexistente-homolog",
            headers={"User-Agent": USER_AGENT_CRAWLER_OG},
        )
        cache_og = r_og.headers.get("cache-control", "")
        self.checar(
            "Vitrine · GET /adote/slug-inexistente-homolog retorna 200 HTML com Cache-Control: no-store",
            r_og.status_code == 200
            and "text/html" in r_og.headers.get("content-type", "")
            and "no-store" in cache_og.lower(),
            f"status {r_og.status_code}, content-type={r_og.headers.get('content-type', '')!r}, "
            f"cache-control={cache_og!r}",
        )

        if not self._pode_executar_escrita("Vitrine · ciclo completo de publicação e retirada (autenticado)"):
            return

        animal_id = None
        publicado = False
        try:
            r_cria, corpo_cria, animal = self._criar_animal_temporario("Vitrine")
            animal_id = animal.get("id")
            if not self.checar(
                "Vitrine · cria animal temporário de homologação",
                r_cria.status_code == 201 and bool(animal_id),
                f"status {r_cria.status_code}, {str(corpo_cria)[:120]}",
            ):
                return

            r_disp = self.patch(
                f"/api/animais/{animal_id}/status",
                autenticado=True,
                json={"status_operacional": "disponível"},
            )
            corpo_disp = self._json(r_disp)
            if not self.checar(
                "Vitrine · altera status para 'disponível'",
                r_disp.status_code == 200
                and (corpo_disp.get("animal") or {}).get("status_operacional") == "disponível",
                f"status {r_disp.status_code}, {str(corpo_disp)[:120]}",
            ):
                return

            r_pub = self.patch(
                f"/api/animais/{animal_id}/vitrine",
                autenticado=True,
                json={
                    "publicar": True,
                    "descricao_publica": "Registro temporário de homologação automatizada.",
                },
            )
            corpo_pub = self._json(r_pub)
            animal_pub = corpo_pub.get("animal") or {}
            slug = animal_pub.get("slug_publico")
            publicado = bool(animal_pub.get("is_publicado"))
            if not self.checar(
                "Vitrine · publica animal via PATCH /api/animais/:id/vitrine",
                r_pub.status_code == 200 and publicado and bool(slug),
                f"status {r_pub.status_code}, {str(corpo_pub)[:120]}",
            ):
                return

            # Query param único evita leitura de cache anterior da CDN durante o mesmo teste
            r_pub_lista = self.get(
                "/api/public/animais",
                params={"pagina": 1, "_homolog": f"{self._execucao_tag}-pub"},
            )
            lista_pub = self._json(r_pub_lista).get("animais") or []
            self.checar(
                "Vitrine · animal publicado aparece em GET /api/public/animais",
                r_pub_lista.status_code == 200 and any(a.get("slug") == slug for a in lista_pub),
                f"status {r_pub_lista.status_code}, slug={slug!r}",
            )

            r_pub_det = self.get(
                f"/api/public/animais/{slug}",
                params={"_homolog": f"{self._execucao_tag}-pub"},
            )
            det_pub = (self._json(r_pub_det).get("animal") or {})
            self.checar(
                f"Vitrine · animal publicado aparece em GET /api/public/animais/{slug}",
                r_pub_det.status_code == 200 and det_pub.get("slug") == slug,
                f"status {r_pub_det.status_code}",
            )

            r_trat = self.patch(
                f"/api/animais/{animal_id}/status",
                autenticado=True,
                json={"status_operacional": "em tratamento"},
            )
            corpo_trat = self._json(r_trat)
            animal_trat = corpo_trat.get("animal") or {}
            if r_trat.status_code == 200 and animal_trat.get("is_publicado") is False:
                publicado = False
            self.checar(
                "Vitrine · mudar status para 'em tratamento' retira da vitrine (RN17)",
                r_trat.status_code == 200 and animal_trat.get("is_publicado") is False,
                f"status {r_trat.status_code}, {str(corpo_trat)[:120]}",
            )

            r_off_det = self.get(
                f"/api/public/animais/{slug}",
                params={"_homolog": f"{self._execucao_tag}-off"},
            )
            self.checar(
                "Vitrine · animal fora de 'disponível' devolve 404 no detalhe público",
                r_off_det.status_code == 404,
                f"status {r_off_det.status_code}",
            )

            r_off_lista = self.get(
                "/api/public/animais",
                params={"pagina": 1, "_homolog": f"{self._execucao_tag}-off"},
            )
            lista_off = self._json(r_off_lista).get("animais") or []
            self.checar(
                "Vitrine · animal fora de 'disponível' some da lista pública",
                r_off_lista.status_code == 200 and all(a.get("slug") != slug for a in lista_off),
                f"status {r_off_lista.status_code}, slug={slug!r}",
            )
        finally:
            self._limpar_animal_temporario(animal_id, "Vitrine", despublicar=publicado)

    def _homologar_estoque(self):
        if not self.flag_ativa("estoque"):
            self.pular("Fase 2 · Estoque (CP-03)", "flag 'estoque' desligada")
            return

        print("\n--- Fase 2 · Estoque (flag: estoque) ---")
        self._checar_exige_login("/api/estoque/itens", "Estoque · /api/estoque/itens exige login (401 em JSON)")

        if not self._pode_executar_escrita("Estoque · ciclo de item, lote, baixa e saldo insuficiente (autenticado)"):
            return

        item_id = None
        animal_id = None
        try:
            r_item = self.post(
                "/api/estoque/itens",
                autenticado=True,
                json={
                    "nome": f"Vacina Homolog {self._execucao_tag}",
                    "categoria": "Vacina",
                    "unidade": "doses",
                    "estoque_minimo": 1,
                },
            )
            corpo_item = self._json(r_item)
            item_id = (corpo_item.get("item") or {}).get("id")
            if not self.checar(
                "Estoque · cria item de categoria 'Vacina' via POST /api/estoque/itens",
                r_item.status_code == 201 and bool(item_id),
                f"status {r_item.status_code}, {str(corpo_item)[:120]}",
            ):
                return

            validade = (date.today() + timedelta(days=180)).isoformat()
            r_lote = self.post(
                f"/api/estoque/itens/{item_id}/lotes",
                autenticado=True,
                json={
                    "codigo_lote": f"HOMOLOG-{self._execucao_tag}",
                    "data_validade": validade,
                    "quantidade": 1,
                    "motivo": "Entrada de homologação automatizada",
                },
            )
            corpo_lote = self._json(r_lote)
            lote_id = (corpo_lote.get("lote") or {}).get("id")
            if not self.checar(
                "Estoque · cria lote com saldo 1 via POST /api/estoque/itens/:id/lotes",
                r_lote.status_code == 201 and bool(lote_id),
                f"status {r_lote.status_code}, {str(corpo_lote)[:120]}",
            ):
                return

            r_ani, corpo_ani, animal = self._criar_animal_temporario("Estoque")
            animal_id = animal.get("id")
            if not self.checar(
                "Estoque · cria animal temporário para consumo de vacina",
                r_ani.status_code == 201 and bool(animal_id),
                f"status {r_ani.status_code}, {str(corpo_ani)[:120]}",
            ):
                return

            r_vac = self.post(
                f"/api/saude/vacinas/{animal_id}",
                autenticado=True,
                json={
                    "nome_vacina": f"V10 Homolog {self._execucao_tag}",
                    "lote_id": lote_id,
                    "quantidade": 1,
                },
            )
            corpo_vac = self._json(r_vac)
            self.checar(
                "Estoque · registra vacina com baixa do lote (POST /api/saude/vacinas/:id)",
                r_vac.status_code == 201,
                f"status {r_vac.status_code}, {str(corpo_vac)[:120]}",
            )

            r_estouro = self.post(
                f"/api/estoque/lotes/{lote_id}/movimentos",
                autenticado=True,
                json={
                    "tipo": "PERDA",
                    "quantidade": 1,
                    "motivo": "Verificação de saldo negativo na homologação",
                },
            )
            self.checar(
                "Estoque · tentativa de consumo além do saldo retorna 409 (RN18)",
                r_estouro.status_code == 409,
                f"status {r_estouro.status_code}, {str(self._json(r_estouro))[:120]}",
            )
        finally:
            if item_id:
                try:
                    r_des = self.patch(
                        f"/api/estoque/itens/{item_id}",
                        autenticado=True,
                        json={"is_active": False},
                    )
                    self.checar(
                        f"Estoque · desativa item temporário #{item_id}",
                        r_des.status_code == 200,
                        f"status {r_des.status_code}",
                    )
                except requests.RequestException as exc:
                    self.checar(f"Estoque · desativa item temporário #{item_id}", False, str(exc))
            self._limpar_animal_temporario(animal_id, "Estoque")

    def _homologar_microchip(self):
        if not self.flag_ativa("microchip"):
            self.pular("Fase 2 · Microchip (CP-04)", "flag 'microchip' desligada")
            return

        print("\n--- Fase 2 · Microchip (flag: microchip) ---")
        self._checar_exige_login(
            "/api/animais/microchip/999000000000001",
            "Microchip · /api/animais/microchip/:numero exige login (401 em JSON)",
        )

        if not self._pode_executar_escrita("Microchip · cadastro, busca e bloqueio de duplicidade (autenticado)"):
            return

        animal1_id = None
        animal2_id = None
        # Prefixo 999 (reservado ISO 11784/11785 para testes) + 12 dígitos de timestamp em ms
        microchip = f"999{int(time.time() * 1000) % 10**12:012d}"
        try:
            r_ani1, corpo_ani1, animal1 = self._criar_animal_temporario(
                "Chip1",
                extras={"numero_microchip": microchip},
            )
            animal1_id = animal1.get("id")
            if not self.checar(
                f"Microchip · cadastra animal 1 com microchip {microchip}",
                r_ani1.status_code == 201
                and bool(animal1_id)
                and animal1.get("numero_microchip") == microchip
                and animal1.get("is_microchipado") is True,
                f"status {r_ani1.status_code}, {str(corpo_ani1)[:120]}",
            ):
                return

            r_busca = self.get(f"/api/animais/microchip/{microchip}", autenticado=True)
            corpo_busca = self._json(r_busca)
            self.checar(
                "Microchip · GET /api/animais/microchip/:numero localiza animal 1",
                r_busca.status_code == 200 and (corpo_busca.get("animal") or {}).get("id") == animal1_id,
                f"status {r_busca.status_code}, {str(corpo_busca)[:120]}",
            )

            r_dup, corpo_dup, animal2 = self._criar_animal_temporario(
                "Chip2",
                extras={"numero_microchip": microchip},
            )
            if r_dup.status_code == 201:
                animal2_id = animal2.get("id")
            self.checar(
                "Microchip · segundo cadastro com o mesmo número retorna 409 apontando animal 1 (RN21)",
                r_dup.status_code == 409 and corpo_dup.get("animal_id") == animal1_id,
                f"status {r_dup.status_code}, {str(corpo_dup)[:120]}",
            )
        finally:
            self._limpar_animal_temporario(animal1_id, "Microchip (animal 1)", limpar_microchip=True)
            if animal2_id:
                self._limpar_animal_temporario(animal2_id, "Microchip (animal 2)", limpar_microchip=True)

    def _homologar_isolamento(self):
        if not self.flag_ativa("isolamento"):
            self.pular("Fase 2 · Isolamento (CP-05)", "flag 'isolamento' desligada")
            return

        print("\n--- Fase 2 · Isolamento (flag: isolamento) ---")
        self._checar_exige_login(
            "/api/animais/1/isolamentos",
            "Isolamento · /api/animais/:id/isolamentos exige login (401 em JSON)",
        )

        if not self._pode_executar_escrita("Isolamento · abertura, bloqueio de duplicidade e encerramento (autenticado)"):
            return

        animal_id = None
        iso_id = None
        encerrado = False
        try:
            r_ani, corpo_ani, animal = self._criar_animal_temporario("Isolamento")
            animal_id = animal.get("id")
            if not self.checar(
                "Isolamento · cria animal temporário de homologação",
                r_ani.status_code == 201 and bool(animal_id),
                f"status {r_ani.status_code}, {str(corpo_ani)[:120]}",
            ):
                return

            r_abre = self.post(
                f"/api/animais/{animal_id}/isolamentos",
                autenticado=True,
                json={
                    "motivo": f"Isolamento temporário de homologação ({self._execucao_tag})",
                    "protocolo_cuidados": "Monitoramento automatizado de homologação.",
                },
            )
            corpo_abre = self._json(r_abre)
            iso = corpo_abre.get("isolamento") or {}
            iso_id = iso.get("id")
            if not self.checar(
                "Isolamento · abre isolamento via POST /api/animais/:id/isolamentos",
                r_abre.status_code == 201 and bool(iso_id) and iso.get("aberto") is True,
                f"status {r_abre.status_code}, {str(corpo_abre)[:120]}",
            ):
                return

            r_dup = self.post(
                f"/api/animais/{animal_id}/isolamentos",
                autenticado=True,
                json={"motivo": "Tentativa duplicada na homologação"},
            )
            self.checar(
                "Isolamento · segunda abertura simultânea retorna 409 (RN22)",
                r_dup.status_code == 409,
                f"status {r_dup.status_code}, {str(self._json(r_dup))[:120]}",
            )

            r_enc = self.post(
                f"/api/isolamentos/{iso_id}/encerrar",
                autenticado=True,
                json={"observacoes_alta": "Encerrado automaticamente pela homologação."},
            )
            corpo_enc = self._json(r_enc)
            iso_enc = corpo_enc.get("isolamento") or {}
            encerrado = r_enc.status_code == 200 and iso_enc.get("aberto") is False and bool(iso_enc.get("fim_real"))
            self.checar(
                "Isolamento · encerra via POST /api/isolamentos/:id/encerrar",
                encerrado,
                f"status {r_enc.status_code}, {str(corpo_enc)[:120]}",
            )

            r_hist = self.get(f"/api/animais/{animal_id}/isolamentos", autenticado=True)
            lista_iso = self._json(r_hist).get("isolamentos") or []
            encontrado = next((item for item in lista_iso if item.get("id") == iso_id), None)
            self.checar(
                "Isolamento · confirmação de encerramento no histórico do animal",
                r_hist.status_code == 200
                and encontrado is not None
                and encontrado.get("aberto") is False
                and bool(encontrado.get("fim_real")),
                f"status {r_hist.status_code}, registro={str(encontrado)[:120]}",
            )
        finally:
            if iso_id and not encerrado:
                try:
                    self.post(
                        f"/api/isolamentos/{iso_id}/encerrar",
                        autenticado=True,
                        json={"observacoes_alta": "Encerramento de limpeza da homologação."},
                    )
                except requests.RequestException:
                    pass
            self._limpar_animal_temporario(animal_id, "Isolamento")

    def executar(self):
        print(f"Homologando {self.base}\n")
        if self.permitir_http and self.base.startswith("http://"):
            self.pular("Endereço usa HTTPS", "modo --permitir-http ativo")
        else:
            self.checar("Endereço usa HTTPS", self.base.startswith("https://"))

        # --- Camada View: SPA servida pela CDN, inclusive em links diretos ---
        raiz = self.get("/")
        self.checar("SPA responde em /", raiz.status_code == 200 and "text/html" in raiz.headers.get("content-type", ""),
                    f"status {raiz.status_code}")
        for rota in ("/animais", "/hoje", "/admin", "/rota-que-nao-existe"):
            r = self.get(rota)
            self.checar(f"Link direto {rota} cai na SPA", r.status_code == 200 and 'id="root"' in r.text,
                        f"status {r.status_code}")
        scripts = re.findall(r'src="(/assets/[^"]+\.js)"', raiz.text)
        self.checar("index.html referencia o bundle em /assets", bool(scripts))
        for script in scripts[:1]:
            r = self.get(script)
            self.checar("Bundle JS é servido", r.status_code == 200 and "javascript" in r.headers.get("content-type", ""),
                        f"status {r.status_code}")

        # --- Controllers: API Flask na função serverless ---
        status = self.get("/auth/status")
        corpo = self._json(status)
        self.checar("API responde em /auth/status", status.status_code == 200 and bool(corpo), f"status {status.status_code}")
        self.checar("Sem sessão, /auth/status informa deslogado", corpo.get("autenticado") is False,
                    str(corpo)[:120])

        resposta_login = self.get("/auth/login")
        try:
            login = resposta_login.json()
        except ValueError:
            login = {}
            self.checar("/auth/login responde JSON (não está atrás de proteção da Vercel?)", False,
                        f"status {resposta_login.status_code}")
        self.checar("Login de desenvolvimento desligado", login.get("dev_login") is False, str(login))
        self.checar("Google OAuth configurado", login.get("google_configurado") is True, str(login))

        dev = self.post("/auth/dev-login", json={})
        self.checar("POST /auth/dev-login não existe (404)", dev.status_code == 404, f"status {dev.status_code}")

        for rota in ("/api/hoje", "/api/animais", "/api/admin/whitelist", "/api/admin/nao-aptos"):
            self._checar_exige_login(rota)

        google = self.get("/auth/google")
        destino = google.headers.get("Location", "")
        parametros = parse_qs(urlparse(destino).query)
        redirect_uri = parametros.get("redirect_uri", [""])[0]
        client_id = parametros.get("client_id", [""])[0]
        self.checar("Client ID do Google é real (não é o de exemplo)",
                    client_id.endswith(".apps.googleusercontent.com") and "mock" not in client_id, client_id)
        self.checar("/auth/google redireciona ao Google", google.status_code == 302 and "accounts.google.com" in destino,
                    f"status {google.status_code}")
        self.checar("Retorno do Google aponta para este domínio em HTTPS", redirect_uri == self.base + "/auth/callback",
                    redirect_uri or "sem redirect_uri")
        cookie = google.headers.get("Set-Cookie", "")
        if self.permitir_http and self.base.startswith("http://"):
            self.checar("Cookie de sessão é HttpOnly (Secure dispensado em --permitir-http)",
                        "HttpOnly" in cookie, cookie[:120])
        else:
            self.checar("Cookie de sessão é Secure e HttpOnly", "Secure" in cookie and "HttpOnly" in cookie, cookie[:120])

        # --- Fase 2: configuração pública e cenários condicionados às feature flags ---
        print("\n--- Configuração pública e Fase 2 ---")
        self._carregar_config_publica()
        self._verificar_sessao_autenticada()
        self._homologar_vitrine()
        self._homologar_estoque()
        self._homologar_microchip()
        self._homologar_isolamento()

        nota_pulados = f" ({self.pulados} verificação(ões) pulada(s))" if self.pulados else ""
        if not self.falhas:
            print(f"\nHomologação aprovada{nota_pulados}.")
        else:
            print(f"\n{self.falhas} verificação(ões) falharam{nota_pulados}.")
        return 0 if not self.falhas else 1


def _parse_args(argv):
    parser = argparse.ArgumentParser(
        description="Homologação do deploy do GAPAR (base + Fase 2).",
    )
    parser.add_argument(
        "url",
        help="URL base da aplicação publicada (ex.: https://gapar.vercel.app).",
    )
    parser.add_argument(
        "--cookie",
        default=os.getenv("GAPAR_HOMOLOG_COOKIE"),
        help="Cookie de sessão autenticada (Administradora) para cenários de escrita da Fase 2 "
             "(ou defina a variável de ambiente GAPAR_HOMOLOG_COOKIE).",
    )
    parser.add_argument(
        "--permitir-http",
        action="store_true",
        help="Permite URL em HTTP local para testes (por padrão exige HTTPS).",
    )
    return parser.parse_args(argv)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    args = _parse_args(sys.argv[1:])
    sys.exit(Homologacao(args.url, cookie=args.cookie, permitir_http=args.permitir_http).executar())
