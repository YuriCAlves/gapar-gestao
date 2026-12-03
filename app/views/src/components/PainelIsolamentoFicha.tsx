import { useState } from "react";
import type { FormEvent } from "react";
import {
  abrirIsolamento,
  encerrarIsolamento,
  listarIsolamentos,
  mensagemErroIsolamento,
} from "../api/isolamentos";
import { useAvisos } from "../contexts/AvisosContext";
import { useCarregar } from "../hooks/useCarregar";
import type { Animal } from "../types";
import type { IsolamentoAbertoResumo, IsolamentoRegistro } from "../types/contratos";
import { formatarData, formatarDataHora, hojeISO } from "../utils/datas";
import { Botao } from "./Botao";
import { CampoArea, CampoTexto } from "./Campos";
import { Dialogo } from "./Dialogo";
import { Aviso, Esqueleto } from "./Estados";
import { IconeAlerta, IconeAtualizar, IconeCerto } from "./Icones";
import { Selo } from "./Selos";

const LIMITE_MOTIVO = 200;

interface PropsDoPainelIsolamento {
  animal: Animal;
  congelado: boolean;
  aoAtualizar: () => void;
}

function formatarFimReal(iso: string | null): string {
  if (!iso) return "—";
  return iso.includes("T") ? formatarDataHora(iso) : formatarData(iso);
}

/**
 * Painel de isolamento da ficha do animal (CP-05):
 * exibe o banner ativo, os modais de abertura e alta, e o histórico recolhível.
 */
export function PainelIsolamentoFicha({
  animal,
  congelado,
  aoAtualizar,
}: PropsDoPainelIsolamento) {
  const { avisarSucesso } = useAvisos();
  const historico = useCarregar(
    (sinal) => listarIsolamentos(animal.id, sinal),
    [animal.id],
  );

  // Modais de abrir e encerrar isolamento
  const [modalAbrirAberto, setModalAbrirAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [protocoloCuidados, setProtocoloCuidados] = useState("");
  const [dataInicio, setDataInicio] = useState(() => hojeISO());
  const [dataFimPrevista, setDataFimPrevista] = useState("");
  const [erroMotivo, setErroMotivo] = useState<string | null>(null);
  const [erroPrevisao, setErroPrevisao] = useState<string | null>(null);
  const [erroAbrir, setErroAbrir] = useState<string | null>(null);
  const [salvandoAbrir, setSalvandoAbrir] = useState(false);

  const [modalEncerrarAberto, setModalEncerrarAberto] = useState(false);
  const [observacoesAlta, setObservacoesAlta] = useState("");
  const [erroEncerrar, setErroEncerrar] = useState<string | null>(null);
  const [salvandoEncerrar, setSalvandoEncerrar] = useState(false);

  const registros = historico.dados ?? [];
  const abertoDoHistorico = registros.find((item) => item.aberto) ?? null;
  const isolamentoAberto: IsolamentoRegistro | IsolamentoAbertoResumo | null =
    historico.dados !== null
      ? abertoDoHistorico
      : (animal.isolamento_aberto ?? null);

  const protocoloAtivo: string | null =
    isolamentoAberto &&
    "protocolo_cuidados" in isolamentoAberto &&
    typeof isolamentoAberto.protocolo_cuidados === "string"
      ? isolamentoAberto.protocolo_cuidados
      : null;

  const abertoPorAtivo: string | null =
    isolamentoAberto &&
    "aberto_por" in isolamentoAberto &&
    typeof isolamentoAberto.aberto_por === "string"
      ? isolamentoAberto.aberto_por
      : null;

  function abrirModalNovoIsolamento() {
    setMotivo("");
    setProtocoloCuidados("");
    setDataInicio(hojeISO());
    setDataFimPrevista("");
    setErroMotivo(null);
    setErroPrevisao(null);
    setErroAbrir(null);
    setModalAbrirAberto(true);
  }

  function fecharModalNovoIsolamento() {
    if (salvandoAbrir) return;
    setModalAbrirAberto(false);
  }

  function abrirModalAlta() {
    setObservacoesAlta("");
    setErroEncerrar(null);
    setModalEncerrarAberto(true);
  }

  function fecharModalAlta() {
    if (salvandoEncerrar) return;
    setModalEncerrarAberto(false);
  }

  async function enviarNovoIsolamento(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const motivoLimpo = motivo.trim();
    let invalido = false;

    if (!motivoLimpo) {
      setErroMotivo("Informe o motivo do isolamento.");
      invalido = true;
    } else if (motivoLimpo.length > LIMITE_MOTIVO) {
      setErroMotivo(`Use no máximo ${LIMITE_MOTIVO} caracteres no motivo.`);
      invalido = true;
    } else {
      setErroMotivo(null);
    }

    if (dataFimPrevista && dataInicio && dataFimPrevista < dataInicio) {
      setErroPrevisao("A data prevista de alta não pode ser anterior ao início.");
      invalido = true;
    } else {
      setErroPrevisao(null);
    }

    if (invalido) return;

    setSalvandoAbrir(true);
    setErroAbrir(null);
    try {
      await abrirIsolamento(animal.id, {
        motivo: motivoLimpo,
        protocolo_cuidados: protocoloCuidados.trim() || undefined,
        data_inicio: dataInicio || undefined,
        data_fim_prevista: dataFimPrevista || undefined,
      });
      setModalAbrirAberto(false);
      avisarSucesso(`${animal.nome} foi colocado em isolamento.`);
      historico.recarregar();
      aoAtualizar();
    } catch (causa) {
      setErroAbrir(mensagemErroIsolamento(causa, "abrir"));
    } finally {
      setSalvandoAbrir(false);
    }
  }

  async function enviarEncerramento(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!isolamentoAberto) return;

    setSalvandoEncerrar(true);
    setErroEncerrar(null);
    try {
      await encerrarIsolamento(isolamentoAberto.id, observacoesAlta);
      setModalEncerrarAberto(false);
      avisarSucesso(`Isolamento de ${animal.nome} encerrado.`);
      historico.recarregar();
      aoAtualizar();
    } catch (causa) {
      setErroEncerrar(mensagemErroIsolamento(causa, "encerrar"));
    } finally {
      setSalvandoEncerrar(false);
    }
  }

  // Sem isolamento aberto, sem histórico e ficha congelada: nada a exibir (exceto erro de carregamento)
  if (!isolamentoAberto && congelado && !historico.carregando && registros.length === 0 && !historico.erro) {
    return null;
  }

  return (
    <section aria-label="Isolamento do animal" className="mt-4 space-y-3">
      {isolamentoAberto ? (
        <div
          role="region"
          aria-label="Isolamento em andamento"
          className="rounded-cartao border-2 border-perigo-600 bg-perigo-50 p-4 text-perigo-900 shadow-cartao"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-perigo-700" aria-hidden="true">
                  <IconeAlerta tamanho={22} />
                </span>
                <h2 className="text-lg font-extrabold text-perigo-900">
                  Animal em isolamento
                </h2>
              </div>

              <p className="font-bold break-words text-perigo-900">
                Motivo: <span className="font-semibold">{isolamentoAberto.motivo}</span>
              </p>

              <p className="text-sm font-semibold text-perigo-900">
                Desde {formatarData(isolamentoAberto.data_inicio)}
                {isolamentoAberto.data_fim_prevista && (
                  <> · Previsão de alta: {formatarData(isolamentoAberto.data_fim_prevista)}</>
                )}
              </p>

              {protocoloAtivo && (
                <div className="mt-2 rounded-xl border border-perigo-100 bg-white/80 p-3 text-tinta-900">
                  <p className="text-sm font-extrabold text-perigo-900">
                    Protocolo de cuidados
                  </p>
                  <p className="mt-0.5 whitespace-pre-line break-words text-tinta-700">
                    {protocoloAtivo}
                  </p>
                </div>
              )}

              {abertoPorAtivo && (
                <p className="text-sm text-perigo-900">
                  Registrado por {abertoPorAtivo}
                </p>
              )}
            </div>

            <div className="shrink-0 sm:pt-0.5">
              <Botao
                variante="perigoContorno"
                larguraTotal
                className="sm:w-auto"
                icone={<IconeCerto tamanho={20} />}
                onClick={abrirModalAlta}
              >
                Encerrar isolamento
              </Botao>
            </div>
          </div>
        </div>
      ) : historico.carregando && !congelado ? (
        <Esqueleto className="h-14" />
      ) : !congelado ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-cartao bg-white p-4 shadow-cartao">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-extrabold text-tinta-900">Isolamento</h2>
            <p className="text-sm text-tinta-700">
              {animal.nome} não está em isolamento no momento.
            </p>
          </div>
          <Botao
            variante="perigoContorno"
            tamanho="compacto"
            icone={<IconeAlerta tamanho={18} />}
            onClick={abrirModalNovoIsolamento}
          >
            Colocar em isolamento
          </Botao>
        </div>
      ) : null}

      {historico.erro && (
        <Aviso tipo="atencao" titulo="Não foi possível carregar o histórico de isolamentos">
          <p className="text-sm">{historico.erro}</p>
          <Botao
            variante="secundario"
            tamanho="compacto"
            icone={<IconeAtualizar tamanho={18} />}
            onClick={historico.recarregar}
            className="mt-2"
          >
            Tentar de novo
          </Botao>
        </Aviso>
      )}

      {registros.length > 0 && (
        <details className="group rounded-cartao bg-white shadow-cartao">
          <summary className="flex min-h-12 list-none items-center justify-between gap-3 px-4 py-3 font-extrabold text-tinta-900">
            <span>
              Histórico de isolamentos ({registros.length})
            </span>
            <span className="text-sm font-bold text-mata-800 group-open:hidden">
              Ver registros
            </span>
            <span className="hidden text-sm font-bold text-mata-800 group-open:inline">
              Ocultar
            </span>
          </summary>

          <ul className="divide-y divide-creme-200 border-t border-creme-200 px-4">
            {registros.map((registro) => (
              <li key={registro.id} className="space-y-1.5 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 font-bold break-words text-tinta-900">
                    {registro.motivo}
                  </p>
                  <Selo cor={registro.aberto ? "perigo" : "pedra"}>
                    {registro.aberto ? "Em andamento" : "Encerrado"}
                  </Selo>
                </div>

                <p className="text-sm text-tinta-700">
                  Início: {formatarData(registro.data_inicio)}
                  {registro.data_fim_prevista && (
                    <> · Previsão: {formatarData(registro.data_fim_prevista)}</>
                  )}
                  {registro.fim_real && (
                    <> · Alta: {formatarFimReal(registro.fim_real)}</>
                  )}
                </p>

                {registro.protocolo_cuidados && (
                  <p className="text-sm break-words text-tinta-700">
                    <strong className="text-tinta-900">Cuidados:</strong>{" "}
                    {registro.protocolo_cuidados}
                  </p>
                )}

                {registro.observacoes_alta && (
                  <p className="text-sm break-words text-tinta-700">
                    <strong className="text-tinta-900">Observações da alta:</strong>{" "}
                    {registro.observacoes_alta}
                  </p>
                )}

                {(registro.aberto_por || registro.encerrado_por) && (
                  <p className="text-sm text-tinta-500">
                    {registro.aberto_por && <>Aberto por {registro.aberto_por}</>}
                    {registro.aberto_por && registro.encerrado_por && " · "}
                    {registro.encerrado_por && <>Encerrado por {registro.encerrado_por}</>}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Modal: Colocar em isolamento */}
      <Dialogo
        aberto={modalAbrirAberto}
        aoFechar={fecharModalNovoIsolamento}
        titulo="Colocar em isolamento"
        rodape={
          <>
            <Botao
              variante="secundario"
              onClick={fecharModalNovoIsolamento}
              disabled={salvandoAbrir}
            >
              Cancelar
            </Botao>
            <Botao
              type="submit"
              form="form-abrir-isolamento"
              variante="perigo"
              ocupado={salvandoAbrir}
            >
              Confirmar isolamento
            </Botao>
          </>
        }
      >
        <form
          id="form-abrir-isolamento"
          onSubmit={enviarNovoIsolamento}
          className="space-y-4"
          noValidate
        >
          <p className="text-tinta-700">
            Enquanto estiver em isolamento, {animal.nome} fica em destaque na lista e sai
            da vitrine pública automaticamente.
          </p>

          {erroAbrir && (
            <Aviso tipo="perigo" anunciar>
              {erroAbrir}
            </Aviso>
          )}

          <div>
            <CampoArea
              rotulo="Motivo do isolamento"
              obrigatorio
              rows={2}
              maxLength={LIMITE_MOTIVO}
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                if (erroMotivo) setErroMotivo(null);
              }}
              placeholder="Ex.: Suspeita de parvovirose, quarentena de chegada, pós-operatório"
              erro={erroMotivo}
            />
            <p className="mt-1 text-right text-sm font-semibold text-tinta-500" aria-live="polite">
              {motivo.length}/{LIMITE_MOTIVO}
            </p>
          </div>

          <CampoArea
            rotulo="Protocolo de cuidados"
            dica="Opcional. Informe cuidados especiais para a equipe na baia."
            rows={3}
            value={protocoloCuidados}
            onChange={(e) => setProtocoloCuidados(e.target.value)}
            placeholder="Ex.: Usar luvas descartáveis, trocar calçados ao sair, não misturar comedouros"
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <CampoTexto
              rotulo="Data de início"
              type="date"
              value={dataInicio}
              onChange={(e) => {
                const novaData = e.target.value;
                setDataInicio(novaData);
                if (dataFimPrevista && novaData && dataFimPrevista < novaData) {
                  setErroPrevisao("A data prevista de alta não pode ser anterior ao início.");
                } else {
                  setErroPrevisao(null);
                }
              }}
            />

            <CampoTexto
              rotulo="Previsão de alta"
              dica="Opcional."
              type="date"
              min={dataInicio || undefined}
              value={dataFimPrevista}
              onChange={(e) => {
                const novaPrevisao = e.target.value;
                setDataFimPrevista(novaPrevisao);
                if (novaPrevisao && dataInicio && novaPrevisao < dataInicio) {
                  setErroPrevisao("A data prevista de alta não pode ser anterior ao início.");
                } else {
                  setErroPrevisao(null);
                }
              }}
              erro={erroPrevisao}
            />
          </div>
        </form>
      </Dialogo>

      {/* Modal: Encerrar isolamento */}
      <Dialogo
        aberto={modalEncerrarAberto}
        aoFechar={fecharModalAlta}
        titulo="Encerrar isolamento"
        rodape={
          <>
            <Botao
              variante="secundario"
              onClick={fecharModalAlta}
              disabled={salvandoEncerrar}
            >
              Cancelar
            </Botao>
            <Botao
              type="submit"
              form="form-encerrar-isolamento"
              variante="primario"
              ocupado={salvandoEncerrar}
            >
              Encerrar isolamento
            </Botao>
          </>
        }
      >
        <form
          id="form-encerrar-isolamento"
          onSubmit={enviarEncerramento}
          className="space-y-4"
        >
          {isolamentoAberto && (
            <div className="rounded-xl bg-creme-100 p-3 text-sm text-tinta-700">
              <p className="font-bold text-tinta-900">{isolamentoAberto.motivo}</p>
              <p className="mt-0.5">
                Em isolamento desde {formatarData(isolamentoAberto.data_inicio)}.
              </p>
            </div>
          )}

          {erroEncerrar && (
            <Aviso tipo="perigo" anunciar>
              {erroEncerrar}
            </Aviso>
          )}

          <CampoArea
            rotulo="Observações da alta"
            dica="Opcional. Registre como o animal recebeu alta do isolamento."
            rows={3}
            value={observacoesAlta}
            onChange={(e) => setObservacoesAlta(e.target.value)}
            placeholder="Ex.: Liberado pela veterinária após término do tratamento"
          />
        </form>
      </Dialogo>
    </section>
  );
}

export default PainelIsolamentoFicha;
