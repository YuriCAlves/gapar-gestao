import { useEffect, useMemo, useRef, useState } from "react";
import { buscarSugestaoFefo, listarItensEstoque, obterDetalheItemEstoque } from "../api/estoque";
import { foiCancelada } from "../api/http";
import type { CategoriaInsumo, ItemEstoque, LoteEstoque } from "../types/contratos";
import { formatarData } from "../utils/datas";
import { CampoSelecao, CampoTexto } from "./Campos";

export interface ValorSeletorLote {
  loteId: number | null;
  quantidade: number;
  codigoLote?: string;
}

export interface PropsSeletorLoteFefo {
  categoria?: CategoriaInsumo;
  loteId: number | null;
  quantidade: number;
  aoMudar: (valor: ValorSeletorLote) => void;
  desabilitado?: boolean;
}

function formatarNumero(valor: number): string {
  return Number.isInteger(valor)
    ? String(valor)
    : valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

function rotuloDoLote(lote: LoteEstoque, unidade: string, sugerido: boolean): string {
  if (lote.vencido) {
    const validade = lote.data_validade ? ` · venceu em ${formatarData(lote.data_validade)}` : "";
    return `${lote.codigo_lote}${validade} (Vencido)`;
  }
  const saldo = `${formatarNumero(lote.saldo_atual)} ${unidade}`;
  const validade = lote.data_validade ? ` · vence ${formatarData(lote.data_validade)}` : " · sem validade";
  const sufixo = sugerido ? " · usar primeiro" : "";
  return `${lote.codigo_lote} — ${saldo}${validade}${sufixo}`;
}

export function SeletorLoteFefo({
  categoria,
  loteId,
  quantidade,
  aoMudar,
  desabilitado = false,
}: PropsSeletorLoteFefo) {
  const [itens, setItens] = useState<ItemEstoque[]>([]);
  const [carregandoItens, setCarregandoItens] = useState(true);
  const [falhouItens, setFalhouItens] = useState(false);

  const [itemIdSelecionado, setItemIdSelecionado] = useState<string>("");
  const [lotes, setLotes] = useState<LoteEstoque[]>([]);
  const [sugeridoId, setSugeridoId] = useState<number | null>(null);
  const [carregandoLotes, setCarregandoLotes] = useState(false);
  const [falhouLotes, setFalhouLotes] = useState(false);
  const [quantidadeTexto, setQuantidadeTexto] = useState<string>(String(quantidade || 1));

  const aoMudarRef = useRef(aoMudar);
  aoMudarRef.current = aoMudar;

  const loteIdRef = useRef(loteId);
  loteIdRef.current = loteId;

  const quantidadeRef = useRef(quantidade);
  quantidadeRef.current = quantidade;

  // Carrega itens ativos do estoque (falha silenciosa para nunca travar o formulário principal)
  useEffect(() => {
    const controle = new AbortController();
    setCarregandoItens(true);
    setFalhouItens(false);
    listarItensEstoque(categoria ? { categoria } : undefined, controle.signal)
      .then((lista) => {
        if (controle.signal.aborted) return;
        setItens(lista.filter((item) => item.is_active));
        setCarregandoItens(false);
      })
      .catch((causa: unknown) => {
        if (foiCancelada(causa) || controle.signal.aborted) return;
        setItens([]);
        setFalhouItens(true);
        setCarregandoItens(false);
      });
    return () => controle.abort();
  }, [categoria]);

  const itemSelecionado = useMemo(
    () => itens.find((i) => String(i.id) === itemIdSelecionado) ?? null,
    [itens, itemIdSelecionado],
  );

  // Busca sugestão FEFO e eventuais lotes vencidos ao selecionar um item ou mudar a quantidade
  const quantidadeParaConsulta = quantidade >= 0.01 ? quantidade : 1;

  useEffect(() => {
    if (!itemIdSelecionado) {
      setLotes([]);
      setSugeridoId(null);
      setCarregandoLotes(false);
      setFalhouLotes(false);
      return;
    }

    const idNum = Number(itemIdSelecionado);
    if (!Number.isFinite(idNum) || idNum <= 0) return;

    const controle = new AbortController();
    setCarregandoLotes(true);
    setFalhouLotes(false);

    Promise.all([
      buscarSugestaoFefo(idNum, quantidadeParaConsulta, controle.signal),
      obterDetalheItemEstoque(idNum, controle.signal).catch(() => null),
    ])
      .then(([sugestao, detalhe]) => {
        if (controle.signal.aborted) return;

        const idsVistos = new Set(sugestao.lotes.map((l) => l.id));
        const vencidosDoDetalhe = (detalhe?.lotes ?? []).filter(
          (l) => l.vencido && !idsVistos.has(l.id),
        );
        const combinados = [...sugestao.lotes, ...vencidosDoDetalhe];

        setLotes(combinados);
        setSugeridoId(sugestao.sugerido_id);
        setCarregandoLotes(false);

        const atual = combinados.find((l) => l.id === loteIdRef.current && !l.vencido);
        const atualComSaldo = atual && atual.saldo_atual >= quantidadeParaConsulta ? atual : null;

        if (atualComSaldo) {
          return;
        }

        const sugerido =
          sugestao.sugerido_id !== null
            ? combinados.find((l) => l.id === sugestao.sugerido_id)
            : undefined;

        aoMudarRef.current({
          loteId: sugestao.sugerido_id,
          quantidade: quantidadeRef.current >= 0.01 ? quantidadeRef.current : 1,
          codigoLote: sugerido?.codigo_lote,
        });
      })
      .catch((causa: unknown) => {
        if (foiCancelada(causa) || controle.signal.aborted) return;
        setLotes([]);
        setSugeridoId(null);
        setFalhouLotes(true);
        setCarregandoLotes(false);
      });

    return () => controle.abort();
  }, [itemIdSelecionado, quantidadeParaConsulta]);

  if (falhouItens || (!carregandoItens && itens.length === 0)) {
    return null;
  }

  function trocarItem(novoItemId: string) {
    setItemIdSelecionado(novoItemId);
    if (!novoItemId) {
      setQuantidadeTexto("1");
      aoMudar({ loteId: null, quantidade: 1 });
      return;
    }
    const qtd = quantidade >= 0.01 ? quantidade : 1;
    aoMudar({ loteId: null, quantidade: qtd });
  }

  function trocarLote(valor: string) {
    if (!valor) {
      aoMudar({ loteId: null, quantidade: quantidade >= 0.01 ? quantidade : 1 });
      return;
    }
    const id = Number(valor);
    const encontrado = lotes.find((l) => l.id === id);
    if (!encontrado || encontrado.vencido) return;
    aoMudar({
      loteId: encontrado.id,
      quantidade: quantidade >= 0.01 ? quantidade : 1,
      codigoLote: encontrado.codigo_lote,
    });
  }

  function trocarQuantidade(texto: string) {
    setQuantidadeTexto(texto);
    const normalizado = texto.replace(",", ".");
    const numero = Number(normalizado);
    if (Number.isFinite(numero) && numero >= 0.01) {
      const encontrado = lotes.find((l) => l.id === loteId);
      aoMudar({
        loteId,
        quantidade: numero,
        codigoLote: encontrado?.codigo_lote,
      });
    }
  }

  const unidade = itemSelecionado?.unidade ?? "unidades";
  const lotesValidos = lotes.filter((l) => !l.vencido && l.saldo_atual > 0);

  return (
    <div className="space-y-3 rounded-2xl border-2 border-creme-200 bg-creme-50 p-3.5">
      <CampoSelecao
        rotulo="Descontar do estoque (opcional)"
        value={itemIdSelecionado}
        onChange={(e) => trocarItem(e.target.value)}
        disabled={desabilitado || carregandoItens}
      >
        <option value="">
          {carregandoItens ? "Carregando itens do estoque..." : "Não descontar do estoque"}
        </option>
        {itens.map((item) => (
          <option key={item.id} value={item.id}>
            {item.nome} — {formatarNumero(item.saldo_total)} {item.unidade}
          </option>
        ))}
      </CampoSelecao>

      {itemSelecionado && (
        <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-[1fr_7.5rem]">
          <CampoSelecao
            rotulo="Lote"
            dica={
              carregandoLotes
                ? "Buscando o lote que vence primeiro..."
                : falhouLotes
                  ? "Não deu para carregar os lotes agora. Você pode salvar sem descontar."
                  : lotesValidos.length === 0
                    ? "Não há lote válido com saldo disponível para este item."
                    : sugeridoId === null
                      ? "Nenhum lote tem saldo suficiente para esta quantidade."
                      : "Sugerimos automaticamente o lote com validade mais próxima."
            }
            value={loteId !== null ? String(loteId) : ""}
            onChange={(e) => trocarLote(e.target.value)}
            disabled={desabilitado || carregandoLotes || lotesValidos.length === 0}
          >
            <option value="">Não descontar do estoque</option>
            {lotes.map((lote) => (
              <option key={lote.id} value={lote.id} disabled={lote.vencido}>
                {rotuloDoLote(lote, unidade, lote.id === sugeridoId)}
              </option>
            ))}
          </CampoSelecao>

          <CampoTexto
            rotulo={`Qtd. (${unidade})`}
            type="number"
            inputMode="decimal"
            min={0.01}
            step="any"
            value={quantidadeTexto}
            onChange={(e) => trocarQuantidade(e.target.value)}
            disabled={desabilitado}
          />
        </div>
      )}
    </div>
  );
}
