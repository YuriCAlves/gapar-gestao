# Handoff — Antigravity → Claude Code (Rodada 4 · Fase 2 completa: CP-02 a CP-05 + Revisão Rodada 3)

- **Branch de trabalho (compartilhada):** `feat/cp01-nucleo` (sem commits executados pelo Antigravity)
- **Referências seguidas:** `docs/handoff/PROMPT_ANTIGRAVITY_RODADA4.md`, `docs/handoff/CP02-claude-para-antigravity.md`, `docs/handoff/REVISAO_RODADA3_PARA_ANTIGRAVITY.md`, `docs/sdd/CP03_05_FASE2_SPEC.md` e `app/views/src/types/contratos.ts`.

---

## 1. Resumo das entregas (Tarefas 1 a 5 + Revisão da Rodada 3)

### Tarefa 1 · Fechamento do CP-02 (Vitrine e Open Graph)
- **`app/controllers/og_controller.py`:** aplicados todos os pontos da revisão CP-02 e Rodada 3:
  - `og:url` usa **exclusivamente** `current_app.config.get("PUBLIC_BASE_URL")` (nunca `request.url_root`); quando vazio, a linha `og:url` é omitida.
  - No fallback institucional (flag desligada ou animal não encontrado), `og:url` usa no máximo `{base}/adote` (sem o `slug` enviado pelo visitante) e responde com `Cache-Control: no-store`.
  - Na prévia de animal publicado real, aplica cache curto `60 s + 60 s` (`Cache-Control: public, max-age=60` e `Vercel-CDN-Cache-Control: max-age=60, stale-while-revalidate=60`).
  - `mimetype="text/html"` (um único `charset=utf-8`) e chamada direta a `Animal.buscar_publicado(slug)` (sem `getattr`).
- **`app/controllers/__init__.py` (exceção autorizada na Tarefa 1b):** adicionado apenas `from .og_controller import og_bp` e `og_bp` em `BLUEPRINTS`. Canário anti-leak (`og.preview_animal`) exercitado e verde no `pytest`.
- **Integração real da vitrine (`app/views/src/api/animais.ts`, `app/views/src/pages/ficha/AbaDados.tsx`):**
  - Testada ponta a ponta contra o back-end real com `FEATURE_VITRINE=true` (`PATCH /api/animais/:id/vitrine`, `GET /api/public/animais`, `GET /api/public/animais/:slug`, `GET /adote/<slug>` e retirada imediata RN17 ao mudar status).
  - `AbaDados.tsx` agora usa `resposta.mensagem` do servidor no sucesso (ex.: `"Nada mudou na vitrine."`) e trata explicitamente `422` (trocando o valor interno do status pelo rótulo amigável de `rotuloDoStatus`), `409` e `400`.

### Ajustes da Revisão da Rodada 3 (`REVISAO_RODADA3_PARA_ANTIGRAVITY.md`)
- **`app/views/src/pages/AdminPage.tsx` (#3):** teste de `lista.erro && (tipoBusca !== "nome" || !lista.dados)` movido para **antes** do ramo do `<Esqueleto>`, evitando esqueleto infinito em caso de erro de rede/400/500 na busca por CPF/telefone.
- **`app/views/src/index.css` (#5):** regra de impressão A6 da etiqueta isolada em página nomeada (`@page etiqueta { size: A6 portrait; margin: 6mm; }` e `.area-impressao-etiqueta { page: etiqueta; }`), preservando a impressão normal das demais páginas.
- **`app/views/src/components/Campos.tsx` (#7):** `colandoRef` limpo automaticamente em `requestAnimationFrame` após o `onPaste` e também em `onKeyDown` (exceto Ctrl/Cmd), impedindo que o sinal de colagem fique preso.
- **`app/views/src/contexts/FlagsContext.tsx` (#8):** mantém fail-closed ao vencer o timeout de 8 s sem chamar `abort()`, mas se a resposta de `GET /api/public/config` chegar depois, aplica `setConfig(recebida)` normalmente.

### Tarefa 2 · CP-03 Estoque (telas)
- **`app/views/src/api/estoque.ts` + `app/views/src/api/estoque.test.ts` (14 testes):** todas as rotas do contrato (`ItemEstoque`, `DetalheItemEstoque`, `SugestaoFefo`, entrada de lote, movimentos) e `mensagemErroEstoque` (409 -> `"Não há saldo suficiente neste lote."`, 422 -> lote vencido).
- **`app/views/src/pages/EstoquePage.tsx` (rota `/estoque` *lazy* em `App.tsx` atrás de `<RotaComFlag flag="estoque">`):**
  - Lista de itens com saldo total, selos `"Acabando"` (`abaixo_do_minimo`) e `"Vence hoje"` / `"Vence em X dias"` (`proxima_validade` ≤ 30 dias), filtro por categoria (7 categorias) + inativos, botão `"Novo item"` exclusivo da Administradora.
  - Detalhe do item com lotes em ordem FEFO (vencidos acinzentados + selo `"Vencido"`), histórico imutável de movimentos **sem botão de editar nem apagar** (RN19), e modais `"Entrada de lote"`, `"Ajustar saldo"` (motivo obrigatório, tratando 409) e `"Editar item"` (só Administradora).
- **`app/views/src/components/SeletorLoteFefo.tsx`, `app/views/src/api/saude.ts`, `app/views/src/pages/ficha/AbaSaude.tsx` e `app/views/src/pages/ficha/AbaMedicacoes.tsx`:**
  - Consulta `GET /api/estoque/fefo`, sugere `sugerido_id`, mostra lotes vencidos desabilitados, quantidade padrão `1`, envia `lote_id` e `quantidade` em vacinas e baixas de medicação, trata `422` e `409`. Com a flag `estoque` desligada, os formulários permanecem inalterados.
- **`app/views/src/pages/HojePage.tsx`:** bloco `"Estoque"` (só Administradora, com flag `estoque` ligada e apenas quando `dados.estoque` vier presente) listando `acabando` e `vencendo`.

### Tarefa 3 · CP-04 Microchip (telas)
- **`app/views/src/api/animais.ts` + `app/views/src/api/animais.microchip.test.ts` (3 testes):** `buscarAnimalPorMicrochip` (`GET /api/animais/microchip/:numero`, devolve `null` em `404`) e `extrairConflitoMicrochip` (409 `ConflitoMicrochip`).
- **`app/views/src/components/FormularioAnimal.tsx`, `app/views/src/pages/AnimalNovoPage.tsx` e `app/views/src/pages/ficha/AbaDados.tsx`:**
  - Campo `"Número do microchip"` atrás de `<RequerFlag flag="microchip">`, usando `mascararMicrochip` (`000 000 000 000 000`), só dígitos, sem `maxLength`, validação de 15 dígitos ao sair do campo.
  - Tratamento de `409 ConflitoMicrochip` exibindo `"Este número já está no cadastro de {animal_nome}"` com link direto para `/animais/{animal_id}`.
- **`app/views/src/pages/AnimaisPage.tsx`:** `useLeitorMicrochip` ligado a `GET /api/animais/microchip/:numero` (flag `microchip`); abre a ficha direto se encontrar, ou mostra `"Nenhum animal com este microchip."` em `404`.
- **`app/views/src/pages/AnimalFichaPage.tsx`:** exibe o microchip formatado no cabeçalho e na `AbaDados`, repassando `animal` (com `numero_microchip`) para `<DialogoEtiquetaBaia />`.

### Tarefa 4 · CP-05 Isolamento e Kanban (telas)
- **`app/views/src/api/isolamentos.ts` + `app/views/src/api/isolamentos.test.ts` (5 testes):** `listarIsolamentos`, `abrirIsolamento`, `encerrarIsolamento` e `mensagemErroIsolamento` (`409` abrir -> `"Este animal já está em isolamento"`, `422` -> `"Ficha congelada (adotado ou óbito)"`).
- **`app/views/src/components/SeloIsolamento.tsx` e `app/views/src/components/PainelIsolamentoFicha.tsx` (*lazy* em `AnimalFichaPage.tsx`):**
  - Banner de isolamento aberto (motivo, desde quando, previsão, protocolo de cuidados), modais `"Colocar em isolamento"` (motivo obrigatório ≤ 200 caracteres, protocolo, início, previsão) e `"Encerrar isolamento"` (observações de alta), mais histórico recolhível.
- **`app/views/src/components/QuadroKanbanAnimais.tsx` (*lazy* em `AnimaisPage.tsx`) + `app/views/src/components/QuadroKanbanAnimais.test.ts` (3 testes):**
  - Alternador `Lista ↔ Quadro` persistido em `localStorage` com `try/catch` (atrás da flag `isolamento`).
  - 1 coluna por status operacional, drag-and-drop HTML5 nativo no desktop (zero bibliotecas), botão `"Mover…"` com folha inferior em 360 px contendo apenas destinos permitidos, `"adotado"` nunca aparece como destino, cartões `adotado`/`óbito` não são arrastáveis, `PATCH /api/animais/:id/status` com rollback automático ao falhar.
  - `<SeloIsolamento />` nos cards de `/animais` e no cabeçalho da ficha.
- **`app/views/src/pages/HojePage.tsx`:** bloco prioritário `"Em isolamento"` no topo do painel quando a flag `isolamento` estiver ligada e houver isolamentos abertos.

### Tarefa 5 · Homologação da Fase 2 (`scripts/homologacao.py`)
- Mantido 100% compatível com `python scripts/homologacao.py https://gapar.vercel.app`, adicionando suporte opcional a `--cookie` / `GAPAR_HOMOLOG_COOKIE` e `--permitir-http`.
- Lê `/api/public/config` e executa os 4 cenários da Fase 2 (**Vitrine**, **Estoque**, **Microchip** e **Isolamento**), pulando com `[PULADO]` quando a flag estiver desligada (ou sem sessão para etapas de escrita) e garantindo limpeza de todos os registros temporários em `try/finally`.

---

## 2. Arquivos alterados / criados pelo Antigravity

### Modificados
- `app/controllers/__init__.py` *(exceção autorizada na Tarefa 1b — apenas import e tupla `BLUEPRINTS`)*
- `app/views/src/App.tsx`
- `app/views/src/api/animais.ts`
- `app/views/src/api/saude.ts`
- `app/views/src/components/Campos.tsx`
- `app/views/src/components/FormularioAnimal.tsx`
- `app/views/src/contexts/FlagsContext.tsx`
- `app/views/src/index.css`
- `app/views/src/pages/AdminPage.tsx`
- `app/views/src/pages/AnimaisPage.tsx`
- `app/views/src/pages/AnimalFichaPage.tsx`
- `app/views/src/pages/AnimalNovoPage.tsx`
- `app/views/src/pages/HojePage.tsx`
- `app/views/src/pages/ficha/AbaDados.tsx`
- `app/views/src/pages/ficha/AbaMedicacoes.tsx`
- `app/views/src/pages/ficha/AbaSaude.tsx`
- `app/views/src/types/index.ts`
- `scripts/homologacao.py`

### Criados
- `app/controllers/og_controller.py`
- `app/views/src/api/animais.microchip.test.ts`
- `app/views/src/api/estoque.ts`
- `app/views/src/api/estoque.test.ts`
- `app/views/src/api/isolamentos.ts`
- `app/views/src/api/isolamentos.test.ts`
- `app/views/src/components/PainelIsolamentoFicha.tsx`
- `app/views/src/components/QuadroKanbanAnimais.tsx`
- `app/views/src/components/QuadroKanbanAnimais.test.ts`
- `app/views/src/components/SeletorLoteFefo.tsx`
- `app/views/src/components/SeloIsolamento.tsx`
- `app/views/src/pages/EstoquePage.tsx`
- `docs/handoff/CP05-antigravity-para-claude.md`

---

## 3. Evidências de validação

### `npm run build` (`tsc -b && vite build`) — PASSOU (0 erros)
Chunks principais e confirmação de code-splitting (*lazy* fora do `index`):
- `dist/assets/index-tRlu8GZe.js` — `249.77 kB` (`gzip: 79.14 kB`)
- `dist/assets/AnimalFichaPage-G2hwHDDY.js` — `42.26 kB` (`gzip: 12.48 kB`)
- **`dist/assets/browser-RY-i6kYR.js` (`qrcode`) — `25.78 kB` (`gzip: 10.13 kB`)**
- **`dist/assets/EstoquePage-dAYnhoim.js` — `17.51 kB` (`gzip: 5.28 kB`)** *(fora do `index`)*
- `dist/assets/AdminPage-DVG7SF-Q.js` — `16.76 kB` (`gzip: 5.81 kB`)
- **`dist/assets/PainelIsolamentoFicha-Sv1odfzi.js` — `9.69 kB` (`gzip: 3.24 kB`)** *(fora do `index`)*
- `dist/assets/SeletorDeFoto-D_PgtT7z.js` — `8.87 kB` (`gzip: 3.20 kB`)
- `dist/assets/VitrineAnimalPage-zzbpxyGj.js` — `6.75 kB` (`gzip: 2.40 kB`)
- **`dist/assets/QuadroKanbanAnimais-Dusl5B9U.js` — `6.27 kB` (`gzip: 2.61 kB`)** *(fora do `index`)*
- `dist/assets/PrivacidadePage-VKFqwbkH.js` — `6.21 kB` (`gzip: 2.11 kB`)
- `dist/assets/VitrinePage-CdFAwiaI.js` — `4.34 kB` (`gzip: 1.85 kB`)
- `dist/assets/DialogoEtiquetaBaia-zV7n0dLe.js` — `4.14 kB` (`gzip: 1.84 kB`)
- `dist/assets/AnimalNovoPage-CP7NeRfE.js` — `2.61 kB` (`gzip: 1.37 kB`)
- `dist/assets/Abas-D9KoAIuu.js` — `1.69 kB` (`gzip: 0.94 kB`)
- `dist/assets/estoque-B0ek4V0C.js` — `1.28 kB` (`gzip: 0.64 kB`)
- `dist/assets/EmBrevePublicoPage-Djbv_WoU.js` — `0.88 kB` (`gzip: 0.51 kB`)
- `dist/assets/vitrine-BgJf_3-8.js` — `0.87 kB` (`gzip: 0.50 kB`)
- `dist/assets/index-DK1DBWei.css` — `46.93 kB` (`gzip: 9.34 kB`)

### `npm test` (`vitest run`) — PASSOU (12 arquivos, 99/99 testes, 0 warnings)
- `src/utils/utils.test.ts` — 28 passed
- `src/api/estoque.test.ts` — 14 passed
- `src/utils/mascaras.test.ts` — 13 passed
- `src/hooks/useLeitorMicrochip.test.ts` — 9 passed
- `src/utils/microchip.test.ts` — 7 passed
- `src/api/vitrine.test.ts` — 6 passed
- `src/contexts/FlagsContext.test.ts` — 5 passed
- `src/api/isolamentos.test.ts` — 5 passed
- `src/api/admin.test.ts` — 4 passed
- `src/api/animais.microchip.test.ts` — 3 passed
- `src/components/QuadroKanbanAnimais.test.ts` — 3 passed
- `src/components/DialogoEtiquetaBaia.test.ts` — 2 passed

### `python -m pytest -q` — PASSOU (519/519 testes)
- `519 passed in 211.35s` (inclui canário exercitando `/adote/<slug>` via `og.preview_animal`).

### Validações complementares
- `python -m py_compile scripts/homologacao.py` + `python scripts/homologacao.py --help`: **OK**.
- Integração real CP-02 (vitrine + OG + RN17 + fallback `no-store` + `PUBLIC_BASE_URL` vazio ignorando `Host`): **OK** (`CP02_INTEGRACAO_REAL_OK`).

---

## 4. Pendências (aguardando handoffs do back-end e Preview)

1. **Integração contra API real dos CP-03, CP-04 e CP-05:** validar telas e ajustar qualquer divergência assim que `docs/handoff/CP03-claude-para-antigravity.md`, `CP04-…` e `CP05-…` forem publicados.
2. **Homologação em Preview da Vercel:** rodar `python scripts/homologacao.py https://<preview>` (e com `--cookie` para os fluxos de escrita) e registrar prints em 360 px e desktop + teste de preview de link no WhatsApp.

---

## 5. Confirmação de propriedade de arquivos e higiene Git

- **Exceção autorizada utilizada (Tarefa 1b):** `app/controllers/__init__.py` recebeu exclusivamente o import `from .og_controller import og_bp` e a inclusão de `og_bp` na tupla `BLUEPRINTS`.
- **Demais arquivos do back-end/contratos:** nenhum arquivo de propriedade do Claude foi tocado (`app/models/**`, `migrations/**`, `app/services/**`, `app/utils/**`, `app/__init__.py`, `app/config.py`, `app/extensions.py`, `vercel.json`, `tests/**`, `app/views/src/types/contratos.ts`, `app/views/src/api/public.ts`, `docs/sdd/**`).
- **Nenhuma dependência nova** foi instalada nesta rodada.
- **Zero operações de escrita no Git:** não executei `git commit`, `git add`, `git checkout`, `git stash` nem `git reset`.
