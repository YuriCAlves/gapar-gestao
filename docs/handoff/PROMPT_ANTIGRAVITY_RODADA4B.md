# Prompt para o Antigravity: Rodada 4b (corrigir a Fase 2 e liberar o CP-03 e o CP-04)

> Copie o bloco abaixo e cole no Antigravity.

---

Você continua na ampliação v5 do GAPAR Gestão, na pasta `C:\Trabalho_gapar`, branch `feat/cp01-nucleo`. Nesta rodada você **corrige o que a revisão da Rodada 4 apontou**. Não há telas novas.

A sua entrega da Rodada 4 já está no commit `95d3e9f`, exatamente como você deixou. Por cima dela entraram as correções da `main` (PR #6), no `4a77f13`. **Leia os arquivos de novo antes de editar:** `FormularioAnimal.tsx`, `AdminPage.tsx`, `AbaAdocao.tsx`, `Layout.tsx`, `AnimaisPage.tsx`, `AbaDados.tsx`, `types/index.ts` e `utils/mascaras.ts` mudaram.

## Leia antes de começar
1. **`docs/handoff/REVISAO_RODADA4_PARA_ANTIGRAVITY.md`, o arquivo inteiro.** Ele tem:
   - os 17 itens da primeira revisão;
   - o **Adendo de 03/12**, com os bloqueantes B1 e B2, os itens 18 a 25, o que veio da `main` e os textos para neutralizar.
2. `docs/handoff/ANTIGRAVITY_INSTRUCOES.md`, seção 2 (propriedade de arquivos) e seção 5 (o "pronto quando").
3. `docs/handoff/CP03-05-claude-para-antigravity.md`: as rotas reais do estoque, do microchip e do isolamento.

## O que veio da `main` (não desfazer)
- **Perfis:**
  - na tela, o perfil aparece só por `rotuloDoPerfil()` de `utils/perfis.ts`: "Administração" e "Voluntariado";
  - nenhum texto novo pode trazer cargo com gênero fixo ("a administradora", "a voluntária", "Obrigada", "Bem-vinda");
  - o código guardado continua `"Administradora"` / `"Voluntaria"`.
- **Idade:**
  - o formulário do animal usa `idade_valor` + `idade_unidade` + `idade_aproximada`, e o `idade_estimada` saiu do cadastro interno;
  - a vitrine pública (`pages/publico/**`) continua lendo `idade_estimada`, que o servidor agora manda como texto pronto: não mexa nela.
- **Máscaras:** `utils/mascaras.ts` ganhou `mascararPeso`, `mascararInteiro`, `limparNome`, `nomeTemNumero` e `exibirPeso`. Use o `mascararPeso` como base para as quantidades decimais do estoque (item 23).

## Ordem de trabalho
1. **Bloqueantes primeiro:**
   - **B1:** microchip com a flag desligada impede editar o animal;
   - **B2:** o 422 deve ser decidido por `causa.erro`, não por padrão "lote vencido". Com a flag `estoque` desligada, use sempre `textoDoErro`.
2. **CP-04 (microchip):**
   - item 8, interruptor × número;
   - item 9, aviso do 409 lido duas vezes;
   - item 10, não cortar o número;
   - item 18, ficha excluída;
   - item 19, `Enter` do leitor USB.
3. **CP-03 (estoque):**
   - itens 1 a 7;
   - item 20, lote anotado × lote descontado;
   - item 23, vírgula e limite ao saldo;
   - item 24b, o Hoje abre o item.
4. **CP-05 (isolamento e Kanban):**
   - itens 11 a 13;
   - item 21, `max` na data;
   - item 22, mensagem do animal excluído;
   - item 24a, cartão compacto na ficha;
   - os textos neutros do adendo.
5. **Homologação e impressão:** itens 14 a 17.

## Regras (as mesmas das rodadas anteriores)
- **Não edite:**
  - `app/models/**`, `migrations/**`, `app/controllers/**` (exceto `og_controller.py`), `app/services/**`, `app/utils/**`;
  - `app/__init__.py`, `app/config.py`, `vercel.json`, `tests/**`;
  - `types/contratos.ts`, `api/public.ts`, `utils/perfis.ts`, `docs/sdd/**`.
- **Não faça commit** e não rode `git add`, `git checkout`, `git stash` nem `git reset`. O Claude Code faz os commits depois da revisão.
- Leia cada arquivo imediatamente antes de editar e nunca reescreva por inteiro um arquivo que não é seu.
- Nenhuma dependência nova.
- Se precisar de algo do back-end, **pare e registre o pedido** no handoff. Exemplo: o back aceitar quantidade com vírgula. Hoje o front converte para ponto antes de enviar.

## Ao terminar
Acrescente uma seção **"Rodada 4b"** ao `docs/handoff/CP05-antigravity-para-claude.md` com:
- cada item corrigido, com o número da revisão e `arquivo:linha`;
- o que ficou de fora e o motivo;
- a saída real de `npx tsc -b`, `npm test`, `npm run build` (com os chunks) e `python -m pytest -q`. O número atual de testes do back passa de 700, não é 519.
