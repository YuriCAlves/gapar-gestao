import { useMemo, useState } from "react";
import type { DragEvent } from "react";
import { Link } from "react-router-dom";
import { alterarStatus } from "../api/animais";
import { textoDoErro } from "../api/http";
import { useAvisos } from "../contexts/AvisosContext";
import type { Animal, StatusAnimal } from "../types";
import {
  estaCongelado,
  rotuloDoStatus,
  statusDisponiveisParaTroca,
  TODOS_OS_STATUS,
} from "../utils/status";
import { Botao } from "./Botao";
import { Dialogo } from "./Dialogo";
import { FotoAnimal } from "./FotoAnimal";
import { IconeAvancar, IconeCadeado } from "./Icones";
import { SeloIsolamento } from "./SeloIsolamento";
import { SeloDeStatus } from "./Selos";

export interface PropsDoQuadroKanban {
  animais: Animal[];
  aoMudarLista: (atualizar: (atuais: Animal[]) => Animal[]) => void;
}

/**
 * Define se o cartão do animal pode ser movido no quadro.
 * Fichas adotadas, em óbito ou congeladas nunca saem de sua coluna.
 */
export function podeArrastarNoKanban(
  animal: Pick<Animal, "status_operacional" | "congelado">,
): boolean {
  if (animal.congelado) return false;
  return !estaCongelado(animal.status_operacional);
}

/**
 * Situações válidas como destino no Kanban a partir da situação atual.
 * Garante que "adotado" e "óbito" nunca apareçam como destino.
 */
export function destinosPermitidosKanban(statusAtual: StatusAnimal): StatusAnimal[] {
  return statusDisponiveisParaTroca(statusAtual).filter(
    (status) => status !== "adotado" && status !== "óbito",
  );
}

/** Verifica se um animal da coluna `origem` pode ser solto na coluna `destino`. */
export function podeSoltarNaColuna(
  origem: StatusAnimal,
  destino: StatusAnimal,
): boolean {
  return destinosPermitidosKanban(origem).includes(destino);
}

/**
 * Quadro Kanban de situações operacionais dos animais (CP-05):
 * - No desktop (md+): colunas lado a lado com arrastar e soltar nativo HTML5.
 * - No celular (360px) e teclado: colunas empilhadas sem rolagem horizontal + botão "Mover…".
 */
export function QuadroKanbanAnimais({
  animais,
  aoMudarLista,
}: PropsDoQuadroKanban) {
  const { avisarSucesso, avisarErro } = useAvisos();
  const [animalArrastadoId, setAnimalArrastadoId] = useState<number | null>(null);
  const [colunaSobre, setColunaSobre] = useState<StatusAnimal | null>(null);
  const [animalParaMover, setAnimalParaMover] = useState<Animal | null>(null);
  const [movendoIds, setMovendoIds] = useState<Record<number, boolean>>({});

  const porStatus = useMemo(() => {
    const grupos = new Map<StatusAnimal, Animal[]>(
      TODOS_OS_STATUS.map((status) => [status, []]),
    );
    for (const animal of animais) {
      const lista = grupos.get(animal.status_operacional);
      if (lista) lista.push(animal);
    }
    return grupos;
  }, [animais]);

  const animalArrastado =
    animalArrastadoId !== null
      ? animais.find((item) => item.id === animalArrastadoId) ?? null
      : null;

  async function moverAnimal(animal: Animal, destino: StatusAnimal) {
    if (movendoIds[animal.id]) return;
    if (!podeArrastarNoKanban(animal)) return;
    if (!podeSoltarNaColuna(animal.status_operacional, destino)) return;

    const animalAnterior = animal;

    // Atualização otimista imediata
    setMovendoIds((atuais) => ({ ...atuais, [animal.id]: true }));
    aoMudarLista((atuais) =>
      atuais.map((item) =>
        item.id === animal.id ? { ...item, status_operacional: destino } : item,
      ),
    );

    try {
      const animalAtualizado = await alterarStatus(animal.id, destino);
      aoMudarLista((atuais) =>
        atuais.map((item) => (item.id === animal.id ? animalAtualizado : item)),
      );
      avisarSucesso(`${animal.nome} movido para ${rotuloDoStatus(destino)}.`);
    } catch (causa) {
      // Rollback instantâneo em caso de erro do servidor
      aoMudarLista((atuais) =>
        atuais.map((item) => (item.id === animal.id ? animalAnterior : item)),
      );
      avisarErro(textoDoErro(causa));
    } finally {
      setMovendoIds((atuais) => {
        const proximo = { ...atuais };
        delete proximo[animal.id];
        return proximo;
      });
    }
  }

  function aoIniciarArraste(evento: DragEvent<HTMLElement>, animal: Animal) {
    if (!podeArrastarNoKanban(animal) || movendoIds[animal.id]) {
      evento.preventDefault();
      return;
    }
    evento.dataTransfer.effectAllowed = "move";
    evento.dataTransfer.setData("text/plain", String(animal.id));
    setAnimalArrastadoId(animal.id);
  }

  function aoFinalizarArraste() {
    setAnimalArrastadoId(null);
    setColunaSobre(null);
  }

  function aoPassarSobreColuna(
    evento: DragEvent<HTMLElement>,
    statusColuna: StatusAnimal,
  ) {
    if (
      animalArrastado &&
      podeSoltarNaColuna(animalArrastado.status_operacional, statusColuna)
    ) {
      evento.preventDefault();
      evento.dataTransfer.dropEffect = "move";
      if (colunaSobre !== statusColuna) setColunaSobre(statusColuna);
      return;
    }
    evento.dataTransfer.dropEffect = "none";
  }

  function aoSairDaColuna(
    evento: DragEvent<HTMLElement>,
    statusColuna: StatusAnimal,
  ) {
    const proximoAlvo = evento.relatedTarget as Node | null;
    if (proximoAlvo && evento.currentTarget.contains(proximoAlvo)) return;
    if (colunaSobre === statusColuna) setColunaSobre(null);
  }

  function aoSoltarNaColuna(
    evento: DragEvent<HTMLElement>,
    statusColuna: StatusAnimal,
  ) {
    evento.preventDefault();
    const idTransferido = Number(evento.dataTransfer.getData("text/plain"));
    const alvo =
      animalArrastado ??
      (Number.isInteger(idTransferido)
        ? animais.find((item) => item.id === idTransferido) ?? null
        : null);

    setAnimalArrastadoId(null);
    setColunaSobre(null);

    if (!alvo) return;
    if (!podeArrastarNoKanban(alvo)) return;
    if (!podeSoltarNaColuna(alvo.status_operacional, statusColuna)) return;

    void moverAnimal(alvo, statusColuna);
  }

  const destinosDoDialogo = animalParaMover
    ? destinosPermitidosKanban(animalParaMover.status_operacional)
    : [];

  return (
    <div aria-label="Quadro de situações dos animais">
      <p className="mb-3 text-sm text-tinta-700">
        <span className="hidden md:inline">
          Arraste um animal para mudar a situação ou toque em &ldquo;Mover…&rdquo;.{" "}
        </span>
        <span className="md:hidden">
          Toque em &ldquo;Mover…&rdquo; para mudar a situação do animal.{" "}
        </span>
        Adoção e óbito continuam sendo registrados na ficha.
      </p>

      <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-3 md:overflow-x-auto md:pb-4">
        {TODOS_OS_STATUS.map((status) => {
          const itens = porStatus.get(status) ?? [];
          const colunaCongelada = estaCongelado(status);
          const alvoValido =
            animalArrastado !== null &&
            podeSoltarNaColuna(animalArrastado.status_operacional, status);
          const destacandoAlvo = alvoValido && colunaSobre === status;
          const esmaecida = animalArrastado !== null && !alvoValido;

          const classeColuna = destacandoAlvo
            ? "border-mata-700 bg-mata-50 ring-2 ring-mata-600/30"
            : alvoValido
              ? "border-dashed border-mata-600 bg-mata-50/50"
              : colunaCongelada
                ? "border-creme-200 bg-creme-100/75"
                : "border-creme-200 bg-creme-100/60";

          return (
            <section
              key={status}
              aria-label={`Coluna ${rotuloDoStatus(status)} (${itens.length})`}
              onDragOver={(evento) => aoPassarSobreColuna(evento, status)}
              onDragLeave={(evento) => aoSairDaColuna(evento, status)}
              onDrop={(evento) => aoSoltarNaColuna(evento, status)}
              className={`flex min-w-0 flex-col rounded-cartao border-2 p-3 transition-colors md:w-72 md:shrink-0 ${classeColuna} ${
                esmaecida ? "opacity-70" : ""
              }`}
            >
              <header className="mb-3 flex items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-1.5">
                  <SeloDeStatus status={status} curto />
                </div>
                <span
                  className="inline-flex min-w-7 shrink-0 items-center justify-center rounded-full bg-white px-2 py-0.5 text-sm font-extrabold text-tinta-900 shadow-xs"
                  aria-label={`${itens.length} ${itens.length === 1 ? "animal" : "animais"}`}
                >
                  {itens.length}
                </span>
              </header>

              {colunaCongelada && (
                <p className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-tinta-500">
                  <IconeCadeado tamanho={14} />
                  <span>Registro feito pela ficha do animal</span>
                </p>
              )}

              {alvoValido && (
                <p
                  className={`mb-2.5 rounded-xl px-2.5 py-1.5 text-center text-sm font-bold ${
                    destacandoAlvo
                      ? "bg-mata-700 text-white"
                      : "bg-mata-100 text-mata-900"
                  }`}
                >
                  {destacandoAlvo ? "Solte aqui para mover" : "Área válida para soltar"}
                </p>
              )}

              {itens.length === 0 ? (
                <div className="rounded-xl border border-dashed border-creme-300 bg-white/50 px-3 py-5 text-center text-sm text-tinta-500">
                  Nenhum animal nesta situação
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {itens.map((animal) => {
                    const arrastavel = podeArrastarNoKanban(animal);
                    const movendo = Boolean(movendoIds[animal.id]);
                    const sendoArrastado = animalArrastadoId === animal.id;
                    const detalhes = [animal.sexo, animal.porte]
                      .filter(Boolean)
                      .join(" · ");

                    return (
                      <li
                        key={animal.id}
                        draggable={arrastavel && !movendo}
                        onDragStart={(evento) => aoIniciarArraste(evento, animal)}
                        onDragEnd={aoFinalizarArraste}
                        className={`rounded-2xl border bg-white p-3 shadow-cartao transition-opacity ${
                          animal.isolamento_aberto
                            ? "border-perigo-600/60"
                            : "border-creme-200"
                        } ${
                          arrastavel && !movendo
                            ? "md:cursor-grab md:active:cursor-grabbing"
                            : ""
                        } ${sendoArrastado || movendo ? "opacity-55" : ""}`}
                      >
                        <div className="flex items-start gap-3">
                          <FotoAnimal
                            nome={animal.nome}
                            fotoUrl={animal.foto_url}
                            className={`size-14 shrink-0 rounded-xl ${
                              animal.congelado ? "grayscale-[40%]" : ""
                            }`}
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <Link
                              to={`/animais/${animal.id}`}
                              draggable={false}
                              className="block truncate text-base font-extrabold text-tinta-900 hover:underline"
                            >
                              {animal.nome}
                            </Link>
                            <p className="truncate text-sm text-tinta-700">{detalhes}</p>
                            {animal.isolamento_aberto && (
                              <div className="pt-0.5">
                                <SeloIsolamento
                                  isolamento={animal.isolamento_aberto}
                                  compacto
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        {arrastavel && (
                          <div className="mt-2.5 pt-2 border-t border-creme-100">
                            <Botao
                              variante="suave"
                              tamanho="compacto"
                              larguraTotal
                              ocupado={movendo}
                              onClick={() => setAnimalParaMover(animal)}
                              aria-label={`Mover ${animal.nome} para outra situação`}
                            >
                              {movendo ? "Movendo..." : "Mover…"}
                            </Botao>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {/* Folha inferior / diálogo para mover no celular e por teclado */}
      <Dialogo
        aberto={animalParaMover !== null}
        aoFechar={() => setAnimalParaMover(null)}
        titulo={animalParaMover ? `Mover ${animalParaMover.nome}` : "Mover animal"}
        rodape={
          <Botao
            variante="secundario"
            onClick={() => setAnimalParaMover(null)}
          >
            Cancelar
          </Botao>
        }
      >
        {animalParaMover && (
          <div className="space-y-3">
            <p className="text-tinta-700">
              Situação atual:{" "}
              <strong className="text-tinta-900">
                {rotuloDoStatus(animalParaMover.status_operacional)}
              </strong>
              . Escolha para onde mover:
            </p>

            <ul className="space-y-2">
              {destinosDoDialogo.map((destino) => (
                <li key={destino}>
                  <button
                    type="button"
                    onClick={() => {
                      const alvo = animalParaMover;
                      setAnimalParaMover(null);
                      void moverAnimal(alvo, destino);
                    }}
                    className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border-2 border-creme-200 bg-white px-4 py-2.5 text-left font-bold text-tinta-900 transition-colors hover:border-mata-700 hover:bg-mata-50 active:bg-mata-100"
                  >
                    <SeloDeStatus status={destino} />
                    <IconeAvancar tamanho={20} className="shrink-0 text-mata-800" />
                  </button>
                </li>
              ))}
            </ul>

            <p className="text-sm text-tinta-500">
              Para registrar adoção ou óbito, abra a ficha de {animalParaMover.nome}.
            </p>
          </div>
        )}
      </Dialogo>
    </div>
  );
}

export default QuadroKanbanAnimais;
