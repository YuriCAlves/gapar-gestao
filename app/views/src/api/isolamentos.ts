import type { IsolamentoRegistro } from "../types/contratos";
import { ErroApi, requisitar, textoDoErro } from "./http";

export interface DadosNovoIsolamento {
  motivo: string;
  protocolo_cuidados?: string;
  data_inicio?: string;
  data_fim_prevista?: string;
}

interface RespostaListaIsolamentos {
  isolamentos: IsolamentoRegistro[];
}

interface RespostaIsolamento {
  isolamento: IsolamentoRegistro;
}

/** Lista o histórico de isolamentos do animal (mais recentes primeiro). */
export async function listarIsolamentos(
  animalId: number,
  sinal?: AbortSignal,
): Promise<IsolamentoRegistro[]> {
  const resposta = await requisitar<RespostaListaIsolamentos>(
    `/api/animais/${animalId}/isolamentos`,
    { sinal },
  );
  return resposta.isolamentos;
}

/** Abre um novo registro de isolamento para o animal (RN22: apenas um aberto por vez). */
export async function abrirIsolamento(
  animalId: number,
  dados: DadosNovoIsolamento,
): Promise<IsolamentoRegistro> {
  const corpo: Record<string, string> = {
    motivo: dados.motivo.trim(),
  };

  const protocolo = dados.protocolo_cuidados?.trim();
  if (protocolo) corpo.protocolo_cuidados = protocolo;
  if (dados.data_inicio) corpo.data_inicio = dados.data_inicio;
  if (dados.data_fim_prevista) corpo.data_fim_prevista = dados.data_fim_prevista;

  const resposta = await requisitar<RespostaIsolamento>(
    `/api/animais/${animalId}/isolamentos`,
    {
      metodo: "POST",
      json: corpo,
    },
  );
  return resposta.isolamento;
}

/** Encerra um isolamento em andamento, com observações opcionais de alta. */
export async function encerrarIsolamento(
  isolamentoId: number,
  observacoesAlta?: string,
): Promise<IsolamentoRegistro> {
  const textoAlta = observacoesAlta?.trim();
  const corpo = textoAlta ? { observacoes_alta: textoAlta } : {};

  const resposta = await requisitar<RespostaIsolamento>(
    `/api/isolamentos/${isolamentoId}/encerrar`,
    {
      metodo: "POST",
      json: corpo,
    },
  );
  return resposta.isolamento;
}

/** Converte erros da API de isolamento em mensagens claras para a equipe. */
export function mensagemErroIsolamento(
  causa: unknown,
  acao: "abrir" | "encerrar",
): string {
  if (causa instanceof ErroApi) {
    if (causa.status === 409) {
      return acao === "abrir"
        ? "Este animal já está em isolamento"
        : "Este isolamento já foi encerrado.";
    }
    if (causa.status === 422) {
      return "Ficha congelada (adotado ou óbito)";
    }
  }
  return textoDoErro(causa);
}
