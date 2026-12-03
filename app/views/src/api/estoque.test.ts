import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  DetalheItemEstoque,
  ItemEstoque,
  LoteEstoque,
  MovimentoEstoque,
  SugestaoFefo,
} from "../types/contratos";
import {
  atualizarItemEstoque,
  buscarSugestaoFefo,
  criarItemEstoque,
  criarLoteEstoque,
  listarItensEstoque,
  mensagemErroEstoque,
  obterDetalheItemEstoque,
  registrarMovimentoEstoque,
} from "./estoque";
import { ErroApi } from "./http";

const ITEM_EXEMPLO: ItemEstoque = {
  id: 7,
  nome: "Vacina V10",
  categoria: "Vacina",
  unidade: "doses",
  estoque_minimo: 5,
  saldo_total: 12,
  abaixo_do_minimo: false,
  proxima_validade: "2026-12-15",
  is_active: true,
};

const LOTE_EXEMPLO: LoteEstoque = {
  id: 12,
  item_id: 7,
  codigo_lote: "V10-2026A",
  data_validade: "2026-12-15",
  saldo_atual: 12,
  vencido: false,
  vence_em_dias: 18,
};

const MOVIMENTO_EXEMPLO: MovimentoEstoque = {
  id: 30,
  batch_id: 12,
  tipo: "ENTRADA",
  quantidade: 12,
  saldo_apos: 12,
  motivo: "Compra mensal",
  animal_id: null,
  registrado_por: "Ana Admin",
  created_at: "2026-11-27T10:00:00Z",
};

function responderJson(dados: unknown, status = 200) {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify(dados), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("API de Estoque (CP-03)", () => {
  it("listarItensEstoque faz GET /api/estoque/itens sem query params quando sem filtros", async () => {
    const fetchMock = responderJson({ itens: [ITEM_EXEMPLO] });
    vi.stubGlobal("fetch", fetchMock);

    const itens = await listarItensEstoque();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/estoque/itens");
    expect(init.method).toBe("GET");
    expect(itens).toEqual([ITEM_EXEMPLO]);
  });

  it("listarItensEstoque envia categoria e inativos=1 na query string", async () => {
    const fetchMock = responderJson({ itens: [ITEM_EXEMPLO] });
    vi.stubGlobal("fetch", fetchMock);

    await listarItensEstoque({ categoria: "Vacina", inativos: true });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/estoque/itens?categoria=Vacina&inativos=1");
    expect(init.method).toBe("GET");
  });

  it("listarItensEstoque omite inativos quando falso e categoria quando vazia", async () => {
    const fetchMock = responderJson({ itens: [] });
    vi.stubGlobal("fetch", fetchMock);

    await listarItensEstoque({ categoria: "", inativos: false });

    const [url] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/estoque/itens");
  });

  it("criarItemEstoque faz POST /api/estoque/itens com corpo JSON e retorna o item", async () => {
    const fetchMock = responderJson({ item: ITEM_EXEMPLO }, 201);
    vi.stubGlobal("fetch", fetchMock);

    const payload = {
      nome: "Vacina V10",
      categoria: "Vacina" as const,
      unidade: "doses" as const,
      estoque_minimo: 5,
    };
    const item = await criarItemEstoque(payload);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/estoque/itens");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual(payload);
    expect(item).toEqual(ITEM_EXEMPLO);
  });

  it("atualizarItemEstoque faz PATCH /api/estoque/itens/:id com corpo JSON", async () => {
    const atualizado = { ...ITEM_EXEMPLO, estoque_minimo: 8, is_active: false };
    const fetchMock = responderJson({ item: atualizado });
    vi.stubGlobal("fetch", fetchMock);

    const resultado = await atualizarItemEstoque(7, { estoque_minimo: 8, is_active: false });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/estoque/itens/7");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({ estoque_minimo: 8, is_active: false });
    expect(resultado).toEqual(atualizado);
  });

  it("obterDetalheItemEstoque faz GET /api/estoque/itens/:id", async () => {
    const detalhe: DetalheItemEstoque = {
      item: ITEM_EXEMPLO,
      lotes: [LOTE_EXEMPLO],
      movimentos: [MOVIMENTO_EXEMPLO],
    };
    const fetchMock = responderJson(detalhe);
    vi.stubGlobal("fetch", fetchMock);

    const resultado = await obterDetalheItemEstoque(7);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/estoque/itens/7");
    expect(init.method).toBe("GET");
    expect(resultado).toEqual(detalhe);
  });

  it("criarLoteEstoque faz POST /api/estoque/itens/:id/lotes com corpo JSON", async () => {
    const fetchMock = responderJson({ lote: LOTE_EXEMPLO, movimento: MOVIMENTO_EXEMPLO }, 201);
    vi.stubGlobal("fetch", fetchMock);

    const payload = {
      codigo_lote: "V10-2026A",
      data_validade: "2026-12-15",
      quantidade: 12,
      motivo: "Compra mensal",
    };
    const resultado = await criarLoteEstoque(7, payload);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/estoque/itens/7/lotes");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual(payload);
    expect(resultado).toEqual({ lote: LOTE_EXEMPLO, movimento: MOVIMENTO_EXEMPLO });
  });

  it("registrarMovimentoEstoque faz POST /api/estoque/lotes/:id/movimentos com corpo JSON", async () => {
    const loteAtualizado: LoteEstoque = { ...LOTE_EXEMPLO, saldo_atual: 10 };
    const movAjuste: MovimentoEstoque = {
      ...MOVIMENTO_EXEMPLO,
      id: 31,
      tipo: "PERDA",
      quantidade: 2,
      saldo_apos: 10,
      motivo: "Frasco quebrado",
    };
    const fetchMock = responderJson({ lote: loteAtualizado, movimento: movAjuste }, 201);
    vi.stubGlobal("fetch", fetchMock);

    const payload = {
      tipo: "PERDA" as const,
      quantidade: 2,
      motivo: "Frasco quebrado",
    };
    const resultado = await registrarMovimentoEstoque(12, payload);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/estoque/lotes/12/movimentos");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual(payload);
    expect(resultado).toEqual({ lote: loteAtualizado, movimento: movAjuste });
  });

  it("buscarSugestaoFefo faz GET /api/estoque/fefo com item_id e quantidade", async () => {
    const fefo: SugestaoFefo = {
      lotes: [LOTE_EXEMPLO],
      sugerido_id: 12,
    };
    const fetchMock = responderJson(fefo);
    vi.stubGlobal("fetch", fetchMock);

    const resultado = await buscarSugestaoFefo(7, 2);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/estoque/fefo?item_id=7&quantidade=2");
    expect(init.method).toBe("GET");
    expect(resultado).toEqual(fefo);
  });

  it("buscarSugestaoFefo omite quantidade quando não informada", async () => {
    const fefo: SugestaoFefo = { lotes: [], sugerido_id: null };
    const fetchMock = responderJson(fefo);
    vi.stubGlobal("fetch", fetchMock);

    await buscarSugestaoFefo(7);

    const [url] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/estoque/fefo?item_id=7");
  });
});

describe("mensagemErroEstoque", () => {
  it("traduz 409 de saldo insuficiente para mensagem amigável", () => {
    const erro = new ErroApi(409, {
      erro: "Saldo insuficiente",
      mensagem: "Saldo ficaria negativo (RN18).",
    });
    expect(mensagemErroEstoque(erro)).toBe("Não há saldo suficiente neste lote.");
  });

  it("preserva mensagem clara no 409 quando o servidor informa código de lote repetido", () => {
    const erro = new ErroApi(409, {
      erro: "Conflito",
      mensagem: "Já existe um lote com este código neste item.",
    });
    expect(mensagemErroEstoque(erro)).toBe("Já existe um lote com este código neste item.");
  });

  it("traduz 422 de lote vencido para mensagem amigável", () => {
    const erro = new ErroApi(422, {
      erro: "Lote vencido",
      mensagem: "Lote vencido não pode ser usado (RN20).",
    });
    expect(mensagemErroEstoque(erro)).toBe("Este lote está vencido e não pode ser usado.");
  });

  it("delega outros erros para textoDoErro", () => {
    const erro500 = new ErroApi(500, { erro: "Falha interna" });
    expect(mensagemErroEstoque(erro500)).toBe(
      "O sistema teve um problema inesperado. Tente de novo em instantes.",
    );
    expect(mensagemErroEstoque(new Error("qualquer"))).toBe("Algo deu errado. Tente de novo.");
  });
});
