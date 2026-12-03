import { afterEach, describe, expect, it, vi } from "vitest";
import { buscarAnimalPorMicrochip, extrairConflitoMicrochip } from "./animais";
import { ErroApi } from "./http";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("API Microchip (CP-04)", () => {
  it("devolve ResumoMicrochip quando encontra o animal pelo número de 15 dígitos", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          animal: {
            id: 12,
            nome: "Rex",
            status_operacional: "disponível",
            foto_url: null,
            localizacao_baia: "Canil 2",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const encontrado = await buscarAnimalPorMicrochip("900123456789012");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/animais/microchip/900123456789012",
      expect.objectContaining({ method: "GET" }),
    );
    expect(encontrado?.id).toBe(12);
    expect(encontrado?.nome).toBe("Rex");
  });

  it("devolve null quando o servidor responde 404 para microchip inexistente", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ erro: "Não encontrado", codigo: 404 }), {
        status: 404,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const encontrado = await buscarAnimalPorMicrochip("900000000000000");
    expect(encontrado).toBeNull();
  });

  it("extrai ConflitoMicrochip em erro 409 com animal_id e animal_nome", () => {
    const erro = new ErroApi(409, {
      erro: "Microchip duplicado",
      codigo: 409,
      mensagem: "Este número já está em uso.",
      animal_id: 7,
      animal_nome: "Bolinha",
    });

    const conflito = extrairConflitoMicrochip(erro);
    expect(conflito).toEqual({
      erro: "Microchip duplicado",
      codigo: 409,
      mensagem: "Este número já está em uso.",
      animal_id: 7,
      animal_nome: "Bolinha",
    });
    expect(extrairConflitoMicrochip(new ErroApi(400, { erro: "Inválido" }))).toBeNull();
  });
});
