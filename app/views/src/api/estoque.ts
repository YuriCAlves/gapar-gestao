import type {
  CategoriaInsumo,
  DetalheItemEstoque,
  ItemEstoque,
  LoteEstoque,
  MovimentoEstoque,
  SugestaoFefo,
  TipoMovimento,
  UnidadeInsumo,
} from "../types/contratos";
import { ErroApi, requisitar, textoDoErro } from "./http";

export interface FiltrosEstoque {
  categoria?: CategoriaInsumo | "";
  inativos?: boolean;
}

export interface NovoItemEstoque {
  nome: string;
  categoria: CategoriaInsumo;
  unidade: UnidadeInsumo;
  estoque_minimo: number;
}

export interface AtualizacaoItemEstoque {
  nome?: string;
  estoque_minimo?: number;
  is_active?: boolean;
}

export interface NovoLoteEstoque {
  codigo_lote: string;
  data_validade?: string | null;
  quantidade: number;
  motivo?: string;
}

export interface NovoMovimentoEstoque {
  tipo: Exclude<TipoMovimento, "SAIDA_USO">;
  quantidade: number;
  motivo: string;
}

export interface RespostaMovimentoEstoque {
  lote: LoteEstoque;
  movimento: MovimentoEstoque;
}

export async function listarItensEstoque(
  filtros?: FiltrosEstoque,
  sinal?: AbortSignal,
): Promise<ItemEstoque[]> {
  const resposta = await requisitar<{ itens: ItemEstoque[] }>("/api/estoque/itens", {
    consulta: {
      categoria: filtros?.categoria || undefined,
      inativos: filtros?.inativos ? 1 : undefined,
    },
    sinal,
  });
  return resposta.itens;
}

export async function criarItemEstoque(dados: NovoItemEstoque): Promise<ItemEstoque> {
  const resposta = await requisitar<{ item: ItemEstoque }>("/api/estoque/itens", {
    metodo: "POST",
    json: dados,
  });
  return resposta.item;
}

export async function atualizarItemEstoque(
  id: number,
  dados: AtualizacaoItemEstoque,
): Promise<ItemEstoque> {
  const resposta = await requisitar<{ item: ItemEstoque }>(`/api/estoque/itens/${id}`, {
    metodo: "PATCH",
    json: dados,
  });
  return resposta.item;
}

export function obterDetalheItemEstoque(
  id: number,
  sinal?: AbortSignal,
): Promise<DetalheItemEstoque> {
  return requisitar<DetalheItemEstoque>(`/api/estoque/itens/${id}`, { sinal });
}

export function criarLoteEstoque(
  itemId: number,
  dados: NovoLoteEstoque,
): Promise<RespostaMovimentoEstoque> {
  return requisitar<RespostaMovimentoEstoque>(`/api/estoque/itens/${itemId}/lotes`, {
    metodo: "POST",
    json: dados,
  });
}

export function registrarMovimentoEstoque(
  loteId: number,
  dados: NovoMovimentoEstoque,
): Promise<RespostaMovimentoEstoque> {
  return requisitar<RespostaMovimentoEstoque>(`/api/estoque/lotes/${loteId}/movimentos`, {
    metodo: "POST",
    json: dados,
  });
}

export function buscarSugestaoFefo(
  itemId: number,
  quantidade?: number,
  sinal?: AbortSignal,
): Promise<SugestaoFefo> {
  return requisitar<SugestaoFefo>("/api/estoque/fefo", {
    consulta: {
      item_id: itemId,
      quantidade: quantidade !== undefined ? quantidade : undefined,
    },
    sinal,
  });
}

const PADRAO_LOTE_DUPLICADO = /j[aá]\s+exist|duplicad|repetid|c[oó]digo\s+(?:de\s+)?lote/i;

/** Traduz erros das operações de estoque (RN18 saldo insuficiente, RN20 lote vencido) para português claro. */
export function mensagemErroEstoque(causa: unknown): string {
  if (causa instanceof ErroApi) {
    if (causa.status === 422) {
      return "Este lote está vencido e não pode ser usado.";
    }
    if (causa.status === 409) {
      const mensagemServidor = typeof causa.corpo?.mensagem === "string" ? causa.corpo.mensagem : "";
      const detalhe = `${causa.erro} ${mensagemServidor} ${causa.message}`;
      if (PADRAO_LOTE_DUPLICADO.test(detalhe)) {
        return causa.message || "Já existe um lote com este código neste item. Use a opção de ajustar saldo.";
      }
      return "Não há saldo suficiente neste lote.";
    }
  }
  return textoDoErro(causa);
}
