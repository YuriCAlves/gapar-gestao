import { useState } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  atualizarItemEstoque,
  criarItemEstoque,
  criarLoteEstoque,
  listarItensEstoque,
  mensagemErroEstoque,
  obterDetalheItemEstoque,
  registrarMovimentoEstoque,
} from "../api/estoque";
import { ErroApi } from "../api/http";
import { Botao } from "../components/Botao";
import { CaixaDeMarcacao, CampoArea, CampoSelecao, CampoTexto, Interruptor } from "../components/Campos";
import { Dialogo } from "../components/Dialogo";
import { Aviso, Esqueleto, EstadoErro, EstadoVazio } from "../components/Estados";
import {
  IconeAvancar,
  IconeLapis,
  IconeMais,
  IconeRemedio,
  IconeVoltar,
} from "../components/Icones";
import { Selo } from "../components/Selos";
import type { CorDoSelo } from "../components/Selos";
import { useAuth } from "../contexts/AuthContext";
import { useAvisos } from "../contexts/AvisosContext";
import { useCarregar } from "../hooks/useCarregar";
import type {
  CategoriaInsumo,
  ItemEstoque,
  LoteEstoque,
  TipoMovimento,
  UnidadeInsumo,
} from "../types/contratos";
import { diasEntre, formatarData, formatarDataHora, hojeISO } from "../utils/datas";

const CATEGORIAS: readonly CategoriaInsumo[] = [
  "Vacina",
  "Medicamento",
  "Vermífugo",
  "Antipulgas",
  "Ração",
  "Insumo Clínico",
  "Limpeza",
];

const UNIDADES: readonly UnidadeInsumo[] = ["doses", "comprimidos", "ml", "kg", "unidades"];

type TipoMovimentoManual = Exclude<TipoMovimento, "SAIDA_USO">;

const OPCOES_MOVIMENTO: { valor: TipoMovimentoManual; rotulo: string }[] = [
  { valor: "ENTRADA", rotulo: "Entrada de mais unidades" },
  { valor: "AJUSTE_MAIS", rotulo: "Ajuste para mais (contagem)" },
  { valor: "AJUSTE_MENOS", rotulo: "Ajuste para menos (contagem)" },
  { valor: "DESCARTE_VALIDADE", rotulo: "Descarte por validade" },
  { valor: "PERDA", rotulo: "Perda ou quebra" },
];

const ROTULO_MOVIMENTO: Record<TipoMovimento, { texto: string; cor: CorDoSelo }> = {
  ENTRADA: { texto: "Entrada", cor: "mata" },
  SAIDA_USO: { texto: "Uso no abrigo", cor: "ceu" },
  AJUSTE_MAIS: { texto: "Ajuste (+)", cor: "mata" },
  AJUSTE_MENOS: { texto: "Ajuste (−)", cor: "barro" },
  DESCARTE_VALIDADE: { texto: "Descarte por validade", cor: "perigo" },
  PERDA: { texto: "Perda", cor: "perigo" },
};

function formatarQuantidade(valor: number): string {
  return Number.isInteger(valor)
    ? String(valor)
    : valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

function textoVencimento(dias: number | null): string | null {
  if (dias === null || dias > 30) return null;
  if (dias < 0) return "Vencido";
  if (dias === 0) return "Vence hoje";
  if (dias === 1) return "Vence em 1 dia";
  return `Vence em ${dias} dias`;
}

function seloDeValidadeDoItem(item: ItemEstoque, hoje: string): { texto: string; cor: CorDoSelo } | null {
  if (!item.proxima_validade) return null;
  const dias = diasEntre(hoje, item.proxima_validade);
  const texto = textoVencimento(dias);
  if (!texto) return null;
  return { texto, cor: dias <= 0 ? "perigo" : "barro" };
}

function lerNumeroPositivo(texto: string): number {
  const normalizado = texto.trim().replace(",", ".");
  if (!normalizado) return Number.NaN;
  return Number(normalizado);
}

// ---------------------------------------------------------------------------
// Visão de detalhe de um item (lotes FEFO + histórico imutável)
// ---------------------------------------------------------------------------

function DetalheItem({
  itemId,
  ehAdministradora,
  aoVoltar,
  aoAlterarAlgo,
}: {
  itemId: number;
  ehAdministradora: boolean;
  aoVoltar: () => void;
  aoAlterarAlgo: () => void;
}) {
  const { avisarSucesso } = useAvisos();
  const hoje = hojeISO();
  const detalhe = useCarregar((sinal) => obterDetalheItemEstoque(itemId, sinal), [itemId]);

  // Modal: Entrada de lote
  const [modalLoteAberto, setModalLoteAberto] = useState(false);
  const [formLote, setFormLote] = useState({
    codigo_lote: "",
    data_validade: "",
    quantidade: "",
    motivo: "",
  });
  const [errosLote, setErrosLote] = useState<Record<string, string>>({});
  const [erroGeralLote, setErroGeralLote] = useState<string | null>(null);
  const [salvandoLote, setSalvandoLote] = useState(false);

  // Modal: Ajustar saldo de um lote
  const [loteParaAjustar, setLoteParaAjustar] = useState<LoteEstoque | null>(null);
  const [formAjuste, setFormAjuste] = useState<{
    tipo: TipoMovimentoManual;
    quantidade: string;
    motivo: string;
  }>({ tipo: "ENTRADA", quantidade: "", motivo: "" });
  const [errosAjuste, setErrosAjuste] = useState<Record<string, string>>({});
  const [erroGeralAjuste, setErroGeralAjuste] = useState<string | null>(null);
  const [salvandoAjuste, setSalvandoAjuste] = useState(false);

  // Modal: Editar dados do item
  const [modalEditarAberto, setModalEditarAberto] = useState(false);
  const [formEditar, setFormEditar] = useState({ nome: "", estoque_minimo: "0", is_active: true });
  const [errosEditar, setErrosEditar] = useState<Record<string, string>>({});
  const [erroGeralEditar, setErroGeralEditar] = useState<string | null>(null);
  const [salvandoEditar, setSalvandoEditar] = useState(false);

  function abrirModalLote() {
    setFormLote({ codigo_lote: "", data_validade: "", quantidade: "", motivo: "" });
    setErrosLote({});
    setErroGeralLote(null);
    setModalLoteAberto(true);
  }

  async function salvarNovoLote(evento: FormEvent) {
    evento.preventDefault();
    const novos: Record<string, string> = {};
    if (!formLote.codigo_lote.trim()) novos.codigo_lote = "Informe o código do lote.";
    const qtd = lerNumeroPositivo(formLote.quantidade);
    if (!Number.isFinite(qtd) || qtd <= 0) novos.quantidade = "Informe uma quantidade maior que zero.";
    setErrosLote(novos);
    if (Object.keys(novos).length) return;

    setSalvandoLote(true);
    setErroGeralLote(null);
    try {
      await criarLoteEstoque(itemId, {
        codigo_lote: formLote.codigo_lote.trim(),
        data_validade: formLote.data_validade || null,
        quantidade: qtd,
        motivo: formLote.motivo.trim() || undefined,
      });
      avisarSucesso("Lote cadastrado no estoque.");
      setModalLoteAberto(false);
      detalhe.recarregar();
      aoAlterarAlgo();
    } catch (causa) {
      if (causa instanceof ErroApi && causa.status === 409) {
        const msg = mensagemErroEstoque(causa);
        setErroGeralLote(
          msg === "Não há saldo suficiente neste lote."
            ? "Já existe um lote com este código neste item. Use a opção de ajustar saldo no lote existente."
            : msg,
        );
      } else {
        setErroGeralLote(mensagemErroEstoque(causa));
      }
    } finally {
      setSalvandoLote(false);
    }
  }

  function abrirModalAjuste(lote: LoteEstoque) {
    setLoteParaAjustar(lote);
    setFormAjuste({ tipo: "ENTRADA", quantidade: "", motivo: "" });
    setErrosAjuste({});
    setErroGeralAjuste(null);
  }

  async function salvarAjuste(evento: FormEvent) {
    evento.preventDefault();
    if (!loteParaAjustar) return;
    const novos: Record<string, string> = {};
    const qtd = lerNumeroPositivo(formAjuste.quantidade);
    if (!Number.isFinite(qtd) || qtd <= 0) novos.quantidade = "Informe uma quantidade maior que zero.";
    if (!formAjuste.motivo.trim()) novos.motivo = "Explique o motivo do ajuste.";
    setErrosAjuste(novos);
    if (Object.keys(novos).length) return;

    setSalvandoAjuste(true);
    setErroGeralAjuste(null);
    try {
      await registrarMovimentoEstoque(loteParaAjustar.id, {
        tipo: formAjuste.tipo,
        quantidade: qtd,
        motivo: formAjuste.motivo.trim(),
      });
      avisarSucesso("Saldo do lote atualizado.");
      setLoteParaAjustar(null);
      detalhe.recarregar();
      aoAlterarAlgo();
    } catch (causa) {
      setErroGeralAjuste(mensagemErroEstoque(causa));
    } finally {
      setSalvandoAjuste(false);
    }
  }

  function abrirModalEditar(item: ItemEstoque) {
    setFormEditar({
      nome: item.nome,
      estoque_minimo: String(item.estoque_minimo),
      is_active: item.is_active,
    });
    setErrosEditar({});
    setErroGeralEditar(null);
    setModalEditarAberto(true);
  }

  async function salvarEdicaoItem(evento: FormEvent) {
    evento.preventDefault();
    const novos: Record<string, string> = {};
    if (!formEditar.nome.trim()) novos.nome = "Informe o nome do item.";
    const minimo = lerNumeroPositivo(formEditar.estoque_minimo);
    if (!Number.isFinite(minimo) || minimo < 0) novos.estoque_minimo = "Informe zero ou um número positivo.";
    setErrosEditar(novos);
    if (Object.keys(novos).length) return;

    setSalvandoEditar(true);
    setErroGeralEditar(null);
    try {
      await atualizarItemEstoque(itemId, {
        nome: formEditar.nome.trim(),
        estoque_minimo: minimo,
        is_active: formEditar.is_active,
      });
      avisarSucesso("Dados do item atualizados.");
      setModalEditarAberto(false);
      detalhe.recarregar();
      aoAlterarAlgo();
    } catch (causa) {
      setErroGeralEditar(mensagemErroEstoque(causa));
    } finally {
      setSalvandoEditar(false);
    }
  }

  const dados = detalhe.dados;
  const item = dados?.item;
  const lotes = dados?.lotes ?? [];
  const movimentos = dados?.movimentos ?? [];

  const codigoPorLoteId = new Map(lotes.map((l) => [l.id, l.codigo_lote]));
  const primeiroLoteValidoId = lotes.find((l) => !l.vencido && l.saldo_atual > 0)?.id ?? null;

  return (
    <div className="space-y-6 animate-entrar">
      <div>
        <Botao variante="fantasma" tamanho="compacto" icone={<IconeVoltar tamanho={20} />} onClick={aoVoltar}>
          Voltar para estoque
        </Botao>
      </div>

      {detalhe.erro && !dados ? (
        <EstadoErro mensagem={detalhe.erro} aoTentarDeNovo={detalhe.recarregar} />
      ) : !dados || !item ? (
        <div className="space-y-4">
          <Esqueleto className="h-32" />
          <Esqueleto className="h-44" />
        </div>
      ) : (
        <>
          <section className="rounded-cartao bg-white p-5 shadow-cartao">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Selo cor="pedra">{item.categoria}</Selo>
                  {!item.is_active && <Selo cor="pedra">Inativo</Selo>}
                  {item.abaixo_do_minimo && <Selo cor="perigo">Acabando</Selo>}
                  {(() => {
                    const seloVal = seloDeValidadeDoItem(item, hoje);
                    return seloVal ? <Selo cor={seloVal.cor}>{seloVal.texto}</Selo> : null;
                  })()}
                </div>
                <h1 className="text-2xl break-words">{item.nome}</h1>
                <p className="text-lg font-extrabold text-mata-800">
                  Saldo disponível: {formatarQuantidade(item.saldo_total)} {item.unidade}
                </p>
                <p className="text-tinta-700">
                  Estoque mínimo: {formatarQuantidade(item.estoque_minimo)} {item.unidade}
                  {item.proxima_validade ? ` · Próxima validade: ${formatarData(item.proxima_validade)}` : ""}
                </p>
              </div>

              {ehAdministradora && (
                <div className="flex flex-wrap gap-2">
                  <Botao icone={<IconeMais />} onClick={abrirModalLote}>
                    Entrada de lote
                  </Botao>
                  <Botao variante="secundario" icone={<IconeLapis tamanho={20} />} onClick={() => abrirModalEditar(item)}>
                    Editar item
                  </Botao>
                </div>
              )}
            </div>
          </section>

          <section aria-labelledby="titulo-lotes" className="space-y-3">
            <h2 id="titulo-lotes" className="text-lg">
              Lotes ({lotes.length})
            </h2>
            {lotes.length === 0 ? (
              <EstadoVazio
                icone={<IconeRemedio tamanho={28} />}
                titulo="Nenhum lote cadastrado"
                acao={
                  ehAdministradora ? (
                    <Botao icone={<IconeMais />} onClick={abrirModalLote}>
                      Entrada de lote
                    </Botao>
                  ) : undefined
                }
              >
                {ehAdministradora
                  ? "Registre o primeiro lote para controlar a quantidade e a validade."
                  : "Ainda não há lotes registrados para este item."}
              </EstadoVazio>
            ) : (
              <ul className="space-y-3">
                {lotes.map((lote) => {
                  const seloVenc = !lote.vencido ? textoVencimento(lote.vence_em_dias) : null;
                  return (
                    <li
                      key={lote.id}
                      className={`rounded-cartao p-4 shadow-cartao ${
                        lote.vencido ? "bg-pedra-100 opacity-70" : "bg-white"
                      }`}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-lg font-extrabold break-all text-tinta-900">
                              Lote {lote.codigo_lote}
                            </p>
                            {lote.vencido && <Selo cor="perigo">Vencido</Selo>}
                            {!lote.vencido && lote.id === primeiroLoteValidoId && (
                              <Selo cor="mata">Usar primeiro</Selo>
                            )}
                            {seloVenc && (
                              <Selo cor={lote.vence_em_dias === 0 ? "perigo" : "barro"}>{seloVenc}</Selo>
                            )}
                          </div>
                          <p className="font-bold text-tinta-900">
                            Saldo: {formatarQuantidade(lote.saldo_atual)} {item.unidade}
                          </p>
                          <p className="text-tinta-700">
                            Validade: {lote.data_validade ? formatarData(lote.data_validade) : "Sem validade"}
                          </p>
                        </div>

                        {ehAdministradora && (
                          <Botao
                            variante="secundario"
                            tamanho="compacto"
                            onClick={() => abrirModalAjuste(lote)}
                          >
                            Ajustar saldo
                          </Botao>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="titulo-movimentos" className="space-y-3">
            <h2 id="titulo-movimentos" className="text-lg">
              Histórico de movimentações
            </h2>
            <p className="text-tinta-700">
              Mostrando as últimas movimentações registradas. O histórico é permanente para controle do abrigo.
            </p>
            {movimentos.length === 0 ? (
              <p className="rounded-2xl bg-white px-4 py-3 text-tinta-700 shadow-cartao">
                Nenhuma movimentação registrada ainda.
              </p>
            ) : (
              <ul className="space-y-2">
                {movimentos.map((mov) => {
                  const infoTipo = ROTULO_MOVIMENTO[mov.tipo] ?? { texto: mov.tipo, cor: "pedra" as const };
                  const codigoLote = codigoPorLoteId.get(mov.batch_id);
                  return (
                    <li key={mov.id} className="rounded-2xl bg-white p-4 shadow-cartao">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Selo cor={infoTipo.cor}>{infoTipo.texto}</Selo>
                          <span className="font-extrabold text-tinta-900">
                            {formatarQuantidade(mov.quantidade)} {item.unidade}
                          </span>
                          {codigoLote && (
                            <span className="text-sm font-semibold text-tinta-700">· Lote {codigoLote}</span>
                          )}
                        </div>
                        <span className="text-sm font-bold text-tinta-700">
                          Saldo após: {formatarQuantidade(mov.saldo_apos)} {item.unidade}
                        </span>
                      </div>
                      {mov.motivo && (
                        <p className="mt-1.5 break-words text-tinta-900">{mov.motivo}</p>
                      )}
                      <p className="mt-1 text-sm text-tinta-500">
                        {mov.registrado_por ? `Por ${mov.registrado_por}` : "Por equipe do abrigo"} ·{" "}
                        {formatarDataHora(mov.created_at)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Modal: Entrada de lote */}
          <Dialogo
            aberto={modalLoteAberto}
            aoFechar={() => !salvandoLote && setModalLoteAberto(false)}
            titulo="Entrada de lote"
            rodape={
              <>
                <Botao
                  variante="secundario"
                  onClick={() => setModalLoteAberto(false)}
                  disabled={salvandoLote}
                >
                  Cancelar
                </Botao>
                <Botao type="submit" form="form-novo-lote" ocupado={salvandoLote}>
                  Salvar lote
                </Botao>
              </>
            }
          >
            <form id="form-novo-lote" onSubmit={salvarNovoLote} noValidate className="space-y-4">
              <CampoTexto
                rotulo="Código do lote"
                obrigatorio
                value={formLote.codigo_lote}
                onChange={(e) => {
                  setFormLote((f) => ({ ...f, codigo_lote: e.target.value }));
                  setErrosLote((er) => ({ ...er, codigo_lote: "" }));
                }}
                erro={errosLote.codigo_lote}
                placeholder="Ex.: L2026-01"
              />
              <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
                <CampoTexto
                  rotulo={`Quantidade (${item.unidade})`}
                  obrigatorio
                  type="number"
                  inputMode="decimal"
                  min={0.01}
                  step="any"
                  value={formLote.quantidade}
                  onChange={(e) => {
                    setFormLote((f) => ({ ...f, quantidade: e.target.value }));
                    setErrosLote((er) => ({ ...er, quantidade: "" }));
                  }}
                  erro={errosLote.quantidade}
                />
                <CampoTexto
                  rotulo="Data de validade"
                  type="date"
                  value={formLote.data_validade}
                  onChange={(e) => setFormLote((f) => ({ ...f, data_validade: e.target.value }))}
                />
              </div>
              <CampoTexto
                rotulo="Motivo (opcional)"
                value={formLote.motivo}
                onChange={(e) => setFormLote((f) => ({ ...f, motivo: e.target.value }))}
                placeholder="Ex.: Compra mensal, doação"
              />
              {erroGeralLote && (
                <Aviso tipo="perigo" anunciar>
                  {erroGeralLote}
                </Aviso>
              )}
            </form>
          </Dialogo>

          {/* Modal: Ajustar saldo */}
          <Dialogo
            aberto={loteParaAjustar !== null}
            aoFechar={() => !salvandoAjuste && setLoteParaAjustar(null)}
            titulo="Ajustar saldo do lote"
            rodape={
              <>
                <Botao
                  variante="secundario"
                  onClick={() => setLoteParaAjustar(null)}
                  disabled={salvandoAjuste}
                >
                  Cancelar
                </Botao>
                <Botao type="submit" form="form-ajuste-lote" ocupado={salvandoAjuste}>
                  Confirmar ajuste
                </Botao>
              </>
            }
          >
            {loteParaAjustar && (
              <form id="form-ajuste-lote" onSubmit={salvarAjuste} noValidate className="space-y-4">
                <p className="rounded-xl bg-creme-100 px-3.5 py-2.5 text-tinta-900">
                  <strong>Lote {loteParaAjustar.codigo_lote}</strong> · Saldo atual:{" "}
                  <strong>
                    {formatarQuantidade(loteParaAjustar.saldo_atual)} {item.unidade}
                  </strong>
                </p>

                <CampoSelecao
                  rotulo="Tipo de movimentação"
                  obrigatorio
                  value={formAjuste.tipo}
                  onChange={(e) => setFormAjuste((f) => ({ ...f, tipo: e.target.value as TipoMovimentoManual }))}
                >
                  {OPCOES_MOVIMENTO.map((op) => (
                    <option key={op.valor} value={op.valor}>
                      {op.rotulo}
                    </option>
                  ))}
                </CampoSelecao>

                <CampoTexto
                  rotulo={`Quantidade (${item.unidade})`}
                  obrigatorio
                  type="number"
                  inputMode="decimal"
                  min={0.01}
                  step="any"
                  value={formAjuste.quantidade}
                  onChange={(e) => {
                    setFormAjuste((f) => ({ ...f, quantidade: e.target.value }));
                    setErrosAjuste((er) => ({ ...er, quantidade: "" }));
                  }}
                  erro={errosAjuste.quantidade}
                />

                <CampoArea
                  rotulo="Motivo"
                  obrigatorio
                  rows={2}
                  value={formAjuste.motivo}
                  onChange={(e) => {
                    setFormAjuste((f) => ({ ...f, motivo: e.target.value }));
                    setErrosAjuste((er) => ({ ...er, motivo: "" }));
                  }}
                  erro={errosAjuste.motivo}
                  placeholder="Ex.: Conferência física do armário, frasco quebrado"
                />

                {erroGeralAjuste && (
                  <Aviso tipo="perigo" anunciar>
                    {erroGeralAjuste}
                  </Aviso>
                )}
              </form>
            )}
          </Dialogo>

          {/* Modal: Editar item */}
          <Dialogo
            aberto={modalEditarAberto}
            aoFechar={() => !salvandoEditar && setModalEditarAberto(false)}
            titulo="Editar item"
            rodape={
              <>
                <Botao
                  variante="secundario"
                  onClick={() => setModalEditarAberto(false)}
                  disabled={salvandoEditar}
                >
                  Cancelar
                </Botao>
                <Botao type="submit" form="form-editar-item" ocupado={salvandoEditar}>
                  Salvar alterações
                </Botao>
              </>
            }
          >
            <form id="form-editar-item" onSubmit={salvarEdicaoItem} noValidate className="space-y-4">
              <CampoTexto
                rotulo="Nome do item"
                obrigatorio
                value={formEditar.nome}
                onChange={(e) => {
                  setFormEditar((f) => ({ ...f, nome: e.target.value }));
                  setErrosEditar((er) => ({ ...er, nome: "" }));
                }}
                erro={errosEditar.nome}
              />
              <CampoTexto
                rotulo={`Estoque mínimo (${item.unidade})`}
                obrigatorio
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={formEditar.estoque_minimo}
                onChange={(e) => {
                  setFormEditar((f) => ({ ...f, estoque_minimo: e.target.value }));
                  setErrosEditar((er) => ({ ...er, estoque_minimo: "" }));
                }}
                erro={errosEditar.estoque_minimo}
              />
              <Interruptor
                rotulo="Item ativo no estoque"
                dica="Itens desativados não aparecem para desconto nas vacinas e medicações."
                marcado={formEditar.is_active}
                aoMudar={(marcado) => setFormEditar((f) => ({ ...f, is_active: marcado }))}
              />
              {erroGeralEditar && (
                <Aviso tipo="perigo" anunciar>
                  {erroGeralEditar}
                </Aviso>
              )}
            </form>
          </Dialogo>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Página principal de Estoque
// ---------------------------------------------------------------------------

export default function EstoquePage() {
  const { ehAdministradora } = useAuth();
  const { avisarSucesso } = useAvisos();
  const [parametros, setParametros] = useSearchParams();
  const hoje = hojeISO();

  const itemUrl = Number(parametros.get("item"));
  const itemSelecionadoId = Number.isInteger(itemUrl) && itemUrl > 0 ? itemUrl : null;

  const [categoria, setCategoria] = useState<CategoriaInsumo | "">("");
  const [mostrarInativos, setMostrarInativos] = useState(false);

  const lista = useCarregar(
    (sinal) => listarItensEstoque({ categoria, inativos: mostrarInativos }, sinal),
    [categoria, mostrarInativos],
  );

  // Modal: Novo item (Admin)
  const [modalNovoAberto, setModalNovoAberto] = useState(false);
  const [formNovo, setFormNovo] = useState<{
    nome: string;
    categoria: CategoriaInsumo;
    unidade: UnidadeInsumo;
    estoque_minimo: string;
  }>({
    nome: "",
    categoria: "Vacina",
    unidade: "doses",
    estoque_minimo: "0",
  });
  const [errosNovo, setErrosNovo] = useState<Record<string, string>>({});
  const [erroGeralNovo, setErroGeralNovo] = useState<string | null>(null);
  const [salvandoNovo, setSalvandoNovo] = useState(false);

  function abrirItem(id: number) {
    setParametros((anterior) => {
      const proximo = new URLSearchParams(anterior);
      proximo.set("item", String(id));
      return proximo;
    });
  }

  function voltarParaLista() {
    setParametros((anterior) => {
      const proximo = new URLSearchParams(anterior);
      proximo.delete("item");
      return proximo;
    });
  }

  function abrirModalNovo() {
    setFormNovo({
      nome: "",
      categoria: categoria || "Vacina",
      unidade: "doses",
      estoque_minimo: "0",
    });
    setErrosNovo({});
    setErroGeralNovo(null);
    setModalNovoAberto(true);
  }

  async function salvarNovoItem(evento: FormEvent) {
    evento.preventDefault();
    const novos: Record<string, string> = {};
    if (!formNovo.nome.trim()) novos.nome = "Informe o nome do item.";
    const minimo = lerNumeroPositivo(formNovo.estoque_minimo);
    if (!Number.isFinite(minimo) || minimo < 0) novos.estoque_minimo = "Informe zero ou um número positivo.";
    setErrosNovo(novos);
    if (Object.keys(novos).length) return;

    setSalvandoNovo(true);
    setErroGeralNovo(null);
    try {
      await criarItemEstoque({
        nome: formNovo.nome.trim(),
        categoria: formNovo.categoria,
        unidade: formNovo.unidade,
        estoque_minimo: minimo,
      });
      avisarSucesso("Item adicionado ao estoque.");
      setModalNovoAberto(false);
      lista.recarregar();
    } catch (causa) {
      setErroGeralNovo(mensagemErroEstoque(causa));
    } finally {
      setSalvandoNovo(false);
    }
  }

  if (itemSelecionadoId !== null) {
    return (
      <DetalheItem
        itemId={itemSelecionadoId}
        ehAdministradora={ehAdministradora}
        aoVoltar={voltarParaLista}
        aoAlterarAlgo={lista.recarregar}
      />
    );
  }

  const itens = lista.dados ?? [];

  return (
    <div className="space-y-5 animate-entrar">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl">Estoque</h1>
          <p className="text-tinta-700">Vacinas, remédios e materiais do abrigo.</p>
        </div>
        {ehAdministradora && (
          <Botao icone={<IconeMais />} onClick={abrirModalNovo}>
            Novo item
          </Botao>
        )}
      </header>

      <section
        aria-label="Filtros do estoque"
        className="flex flex-col gap-3 rounded-cartao bg-white p-4 shadow-cartao sm:flex-row sm:items-end"
      >
        <CampoSelecao
          rotulo="Categoria"
          className="sm:max-w-xs sm:flex-1"
          value={categoria}
          onChange={(e) => setCategoria(e.target.value as CategoriaInsumo | "")}
        >
          <option value="">Todas as categorias</option>
          {CATEGORIAS.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </CampoSelecao>

        <div className="sm:pb-0.5">
          <CaixaDeMarcacao
            rotulo="Mostrar inativos"
            marcado={mostrarInativos}
            aoMudar={setMostrarInativos}
          />
        </div>
      </section>

      {lista.erro && !lista.dados ? (
        <EstadoErro mensagem={lista.erro} aoTentarDeNovo={lista.recarregar} />
      ) : !lista.dados ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Esqueleto className="h-28" />
          <Esqueleto className="h-28" />
          <Esqueleto className="h-28" />
        </div>
      ) : itens.length === 0 ? (
        <EstadoVazio
          icone={<IconeRemedio tamanho={28} />}
          titulo="Nenhum item encontrado"
          acao={
            ehAdministradora && !categoria ? (
              <Botao icone={<IconeMais />} onClick={abrirModalNovo}>
                Novo item
              </Botao>
            ) : undefined
          }
        >
          {categoria
            ? "Não há itens cadastrados nesta categoria com os filtros atuais."
            : "Cadastre vacinas, remédios, rações e materiais para acompanhar o saldo e as validades."}
        </EstadoVazio>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {itens.map((item) => {
            const seloValidade = seloDeValidadeDoItem(item, hoje);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => abrirItem(item.id)}
                  className={`flex min-h-24 w-full items-center justify-between gap-3 rounded-cartao bg-white p-4 text-left shadow-cartao transition-colors hover:bg-mata-50/50 active:bg-mata-50 ${
                    item.is_active ? "" : "opacity-75"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Selo cor="pedra">{item.categoria}</Selo>
                      {!item.is_active && <Selo cor="pedra">Inativo</Selo>}
                      {item.abaixo_do_minimo && <Selo cor="perigo">Acabando</Selo>}
                      {seloValidade && <Selo cor={seloValidade.cor}>{seloValidade.texto}</Selo>}
                    </div>
                    <p className="text-lg font-extrabold break-words text-tinta-900">{item.nome}</p>
                    <p className="font-bold text-mata-800">
                      {formatarQuantidade(item.saldo_total)} {item.unidade}
                      <span className="font-normal text-tinta-500">
                        {" "}
                        · mínimo {formatarQuantidade(item.estoque_minimo)}
                      </span>
                    </p>
                  </div>
                  <IconeAvancar className="shrink-0 text-tinta-500" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Dialogo
        aberto={modalNovoAberto}
        aoFechar={() => !salvandoNovo && setModalNovoAberto(false)}
        titulo="Novo item de estoque"
        rodape={
          <>
            <Botao
              variante="secundario"
              onClick={() => setModalNovoAberto(false)}
              disabled={salvandoNovo}
            >
              Cancelar
            </Botao>
            <Botao type="submit" form="form-novo-item" ocupado={salvandoNovo}>
              Salvar item
            </Botao>
          </>
        }
      >
        <form id="form-novo-item" onSubmit={salvarNovoItem} noValidate className="space-y-4">
          <CampoTexto
            rotulo="Nome do item"
            obrigatorio
            value={formNovo.nome}
            onChange={(e) => {
              setFormNovo((f) => ({ ...f, nome: e.target.value }));
              setErrosNovo((er) => ({ ...er, nome: "" }));
            }}
            erro={errosNovo.nome}
            placeholder="Ex.: Vacina V10, Doxiciclina 100 mg"
          />

          <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
            <CampoSelecao
              rotulo="Categoria"
              obrigatorio
              value={formNovo.categoria}
              onChange={(e) => setFormNovo((f) => ({ ...f, categoria: e.target.value as CategoriaInsumo }))}
            >
              {CATEGORIAS.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </CampoSelecao>

            <CampoSelecao
              rotulo="Unidade"
              obrigatorio
              value={formNovo.unidade}
              onChange={(e) => setFormNovo((f) => ({ ...f, unidade: e.target.value as UnidadeInsumo }))}
            >
              {UNIDADES.map((un) => (
                <option key={un} value={un}>
                  {un}
                </option>
              ))}
            </CampoSelecao>
          </div>

          <CampoTexto
            rotulo={`Estoque mínimo (${formNovo.unidade})`}
            dica="Abaixo dessa quantidade o item aparece marcado como acabando."
            obrigatorio
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={formNovo.estoque_minimo}
            onChange={(e) => {
              setFormNovo((f) => ({ ...f, estoque_minimo: e.target.value }));
              setErrosNovo((er) => ({ ...er, estoque_minimo: "" }));
            }}
            erro={errosNovo.estoque_minimo}
          />

          {erroGeralNovo && (
            <Aviso tipo="perigo" anunciar>
              {erroGeralNovo}
            </Aviso>
          )}
        </form>
      </Dialogo>
    </div>
  );
}
