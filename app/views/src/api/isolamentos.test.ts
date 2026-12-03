import { afterEach, describe, expect, it, vi } from "vitest";
import type { IsolamentoRegistro } from "../types/contratos";
import { ErroApi } from "./http";
import {
  abrirIsolamento,
  encerrarIsolamento,
  listarIsolamentos,
  mensagemErroIsolamento,
} from "./isolamentos";

const ISOLAMENTO_ABERTO: IsolamentoRegistro = {
  id: 10,
  animal_id: 7,
  motivo: "Suspeita de cinomose",
  protocolo_cuidados: "Trocar luvas e desinfetar o solário após o manejo.",
  data_inicio: "2026-11-20",
  data_fim_prevista: "2026-12-04",
  fim_real: null,
  observacoes_alta: null,
  aberto_por: "Maria",
  encerrado_por: null,
  aberto: true,
  created_at: "2026-11-20T12:00:00Z",
};

const ISOLAMENTO_ENCERRADO: IsolamentoRegistro = {
  ...ISOLAMENTO_ABERTO,
  fim_real: "2026-11-27T15:30:00Z",
  observacoes_alta: "Exame negativo, liberado para baia comum.",
  encerrado_por: "Ana",
  aberto: false,
};

function respostaJson(dados: unknown, status = 200): Response {
  return new Response(JSON.stringify(dados), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("API de isolamentos (CP-05)", () => {
  it("listarIsolamentos chama GET /api/animais/:id/isolamentos e retorna a lista", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(respostaJson({ isolamentos: [ISOLAMENTO_ABERTO] }, 200));
    vi.stubGlobal("fetch", fetchMock);

    const lista = await listarIsolamentos(7);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/animais/7/isolamentos",
      expect.objectContaining({
        method: "GET",
        credentials: "same-origin",
      }),
    );
    expect(lista).toEqual([ISOLAMENTO_ABERTO]);
  });

  it("abrirIsolamento chama POST /api/animais/:id/isolamentos com os campos preenchidos", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(respostaJson({ isolamento: ISOLAMENTO_ABERTO }, 201));
    vi.stubGlobal("fetch", fetchMock);

    const criado = await abrirIsolamento(7, {
      motivo: "  Suspeita de cinomose  ",
      protocolo_cuidados: "  Trocar luvas e desinfetar o solário após o manejo. ",
      data_inicio: "2026-11-20",
      data_fim_prevista: "2026-12-04",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/animais/7/isolamentos",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        body: JSON.stringify({
          motivo: "Suspeita de cinomose",
          protocolo_cuidados: "Trocar luvas e desinfetar o solário após o manejo.",
          data_inicio: "2026-11-20",
          data_fim_prevista: "2026-12-04",
        }),
      }),
    );
    expect(criado).toEqual(ISOLAMENTO_ABERTO);
  });

  it("abrirIsolamento omite campos opcionais em branco", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(respostaJson({ isolamento: ISOLAMENTO_ABERTO }, 201));
    vi.stubGlobal("fetch", fetchMock);

    await abrirIsolamento(7, {
      motivo: "Quarentena de entrada",
      protocolo_cuidados: "   ",
      data_fim_prevista: "",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/animais/7/isolamentos",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ motivo: "Quarentena de entrada" }),
      }),
    );
  });

  it("encerrarIsolamento envia observacoes_alta quando preenchida e {} quando vazia", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respostaJson({ isolamento: ISOLAMENTO_ENCERRADO }, 200))
      .mockResolvedValueOnce(respostaJson({ isolamento: ISOLAMENTO_ENCERRADO }, 200));
    vi.stubGlobal("fetch", fetchMock);

    const comObservacao = await encerrarIsolamento(
      10,
      "  Exame negativo, liberado para baia comum.  ",
    );
    expect(comObservacao).toEqual(ISOLAMENTO_ENCERRADO);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/isolamentos/10/encerrar",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          observacoes_alta: "Exame negativo, liberado para baia comum.",
        }),
      }),
    );

    await encerrarIsolamento(10, "   ");
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/isolamentos/10/encerrar",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({}),
      }),
    );
  });

  it("mensagemErroIsolamento traduz 409 ao abrir, 409 ao encerrar, 422 congelado e outros erros", () => {
    const conflito = new ErroApi(409, { erro: "Conflito" });
    const congelado = new ErroApi(422, { erro: "Ficha congelada" });
    const validacao = new ErroApi(400, { mensagem: "Motivo obrigatório." });
    const servidor = new ErroApi(500, { mensagem: "Falha interna" });

    expect(mensagemErroIsolamento(conflito, "abrir")).toBe(
      "Este animal já está em isolamento",
    );
    expect(mensagemErroIsolamento(conflito, "encerrar")).toBe(
      "Este isolamento já foi encerrado.",
    );
    expect(mensagemErroIsolamento(congelado, "abrir")).toBe(
      "Ficha congelada (adotado ou óbito)",
    );
    expect(mensagemErroIsolamento(congelado, "encerrar")).toBe(
      "Ficha congelada (adotado ou óbito)",
    );
    expect(mensagemErroIsolamento(validacao, "abrir")).toBe(
      "Motivo obrigatório.",
    );
    expect(mensagemErroIsolamento(servidor, "abrir")).toBe(
      "O sistema teve um problema inesperado. Tente de novo em instantes.",
    );
    expect(mensagemErroIsolamento(new Error("desconhecido"), "abrir")).toBe(
      "Algo deu errado. Tente de novo.",
    );
  });
});
