import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { buscarAnimalPorMicrochip, listarAnimais } from "../api/animais";
import { foiCancelada, textoDoErro } from "../api/http";
import { Botao, classesDoBotao } from "../components/Botao";
import { CampoSelecao } from "../components/Campos";
import { Aviso, Esqueleto, EstadoErro, EstadoVazio } from "../components/Estados";
import { FotoAnimal } from "../components/FotoAnimal";
import { IconeBusca, IconeFechar, IconeFiltro, IconeMais, IconePata } from "../components/Icones";
import { IndicadoresDoAnimal, SeloDeStatus } from "../components/Selos";
import { SeloIsolamento } from "../components/SeloIsolamento";
import { useAvisos } from "../contexts/AvisosContext";
import { RequerFlag, useFlags } from "../contexts/FlagsContext";
import { useLeitorMicrochip } from "../hooks/useLeitorMicrochip";
import type { Animal, FiltrosAnimais } from "../types";
import { FAIXAS_ETARIAS, textoDaIdade } from "../utils/idade";
import { rotuloDoStatus, TODOS_OS_STATUS } from "../utils/status";

const QuadroKanbanAnimais = lazy(() => import("../components/QuadroKanbanAnimais"));

const ESPERA_DA_BUSCA_MS = 350;
const CHAVE_VISAO_ANIMAIS = "gapar:visaoAnimais";

type ModoVisaoAnimais = "lista" | "quadro";

function lerVisaoSalva(): ModoVisaoAnimais {
  try {
    return localStorage.getItem(CHAVE_VISAO_ANIMAIS) === "quadro" ? "quadro" : "lista";
  } catch {
    return "lista";
  }
}

function salvarVisao(visao: ModoVisaoAnimais): void {
  try {
    localStorage.setItem(CHAVE_VISAO_ANIMAIS, visao);
  } catch {
    // armazenamento indisponível
  }
}

const CHAVES: (keyof FiltrosAnimais)[] = ["q", "status", "porte", "sexo", "castrado", "idoso", "cuidados", "faixa_etaria"];

function filtrosDaUrl(parametros: URLSearchParams): FiltrosAnimais {
  const ler = (chave: string) => parametros.get(chave) ?? "";
  return {
    q: ler("q"),
    status: ler("status") as FiltrosAnimais["status"],
    porte: ler("porte") as FiltrosAnimais["porte"],
    sexo: ler("sexo") as FiltrosAnimais["sexo"],
    castrado: ler("castrado") as FiltrosAnimais["castrado"],
    idoso: ler("idoso") as FiltrosAnimais["idoso"],
    cuidados: ler("cuidados") as FiltrosAnimais["cuidados"],
    faixa_etaria: ler("faixa_etaria") as FiltrosAnimais["faixa_etaria"],
  };
}

function CartaoDoAnimal({ animal }: { animal: Animal }) {
  const detalhes = [animal.sexo, animal.porte, textoDaIdade(animal)].filter(Boolean).join(" · ");
  return (
    <li>
      <Link
        to={`/animais/${animal.id}`}
        className="group flex h-full gap-3 rounded-cartao bg-white p-3 shadow-cartao transition-shadow hover:shadow-flutuante sm:flex-col sm:p-0"
      >
        <FotoAnimal
          nome={animal.nome}
          fotoUrl={animal.foto_url}
          className={`size-24 shrink-0 rounded-xl sm:aspect-[4/3] sm:h-auto sm:w-full sm:rounded-b-none sm:rounded-t-cartao ${animal.congelado ? "grayscale-[40%]" : ""}`}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:px-4 sm:pb-4">
          <p className="truncate text-lg font-extrabold text-tinta-900 group-hover:underline">{animal.nome}</p>
          <p className="text-tinta-700">{detalhes}</p>
          <span className="flex flex-wrap items-center gap-1.5">
            <SeloDeStatus status={animal.status_operacional} curto />
            <RequerFlag flag="isolamento">
              <SeloIsolamento isolamento={animal.isolamento_aberto} />
            </RequerFlag>
          </span>
          <IndicadoresDoAnimal animal={animal} />
        </div>
      </Link>
    </li>
  );
}

export default function AnimaisPage() {
  const navegar = useNavigate();
  const { ativa } = useFlags();
  const { avisarErro } = useAvisos();
  const [parametros, setParametros] = useSearchParams();
  const filtros = filtrosDaUrl(parametros);
  const [textoBusca, setTextoBusca] = useState(filtros.q);
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [visao, setVisao] = useState<ModoVisaoAnimais>(() => lerVisaoSalva());
  const [avisoMicrochip, setAvisoMicrochip] = useState<string | null>(null);
  const [buscandoMicrochip, setBuscandoMicrochip] = useState(false);

  const [animais, setAnimais] = useState<Animal[]>([]);
  const [consulta, setConsulta] = useState({ chave: "", pagina: 1 });
  const [totalPaginas, setTotalPaginas] = useState(1);
  const [total, setTotal] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const sentinela = useRef<HTMLDivElement>(null);

  const flagMicrochip = ativa("microchip");
  const flagIsolamento = ativa("isolamento");
  const modoAtual: ModoVisaoAnimais = flagIsolamento ? visao : "lista";

  function alterarVisao(nova: ModoVisaoAnimais) {
    setVisao(nova);
    salvarVisao(nova);
  }

  const aoLerMicrochip = useCallback(
    async (codigo: string) => {
      setBuscandoMicrochip(true);
      setAvisoMicrochip(null);
      setTextoBusca("");
      try {
        const encontrado = await buscarAnimalPorMicrochip(codigo);
        if (encontrado) {
          navegar(`/animais/${encontrado.id}`);
          return;
        }
        setAvisoMicrochip("Nenhum animal com este microchip.");
      } catch (causa) {
        avisarErro(textoDoErro(causa));
      } finally {
        setBuscandoMicrochip(false);
      }
    },
    [avisarErro, navegar],
  );

  const leitorMicrochip = useLeitorMicrochip({ aoLer: (codigo) => void aoLerMicrochip(codigo) });

  useEffect(() => {
    if (!flagMicrochip) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.ctrlKey || evento.metaKey || evento.altKey) return;
      const alvo = evento.target as HTMLElement | null;
      const tag = alvo?.tagName;
      if (tag === "TEXTAREA" || tag === "SELECT") return;
      const disparou = leitorMicrochip.registrarTecla(evento.key);
      if (disparou) {
        evento.preventDefault();
      }
    };
    window.addEventListener("keydown", aoTeclar);
    return () => {
      window.removeEventListener("keydown", aoTeclar);
      leitorMicrochip.limpar();
    };
  }, [flagMicrochip, leitorMicrochip]);

  const chaveDosFiltros = CHAVES.map((c) => filtros[c]).join("|");

  function definirFiltro(chave: keyof FiltrosAnimais, valor: string) {
    setParametros(
      (atuais) => {
        const novos = new URLSearchParams(atuais);
        if (valor) novos.set(chave, valor);
        else novos.delete(chave);
        return novos;
      },
      { replace: true },
    );
  }

  // Busca por nome só depois de a pessoa parar de digitar
  useEffect(() => {
    if (textoBusca.trim() === filtros.q) return;
    const espera = window.setTimeout(() => definirFiltro("q", textoBusca.trim()), ESPERA_DA_BUSCA_MS);
    return () => window.clearTimeout(espera);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textoBusca]);

  // Filtros mudaram: recomeça da primeira página (ajuste feito já na renderização,
  // para nunca buscar a página 2 de uma combinação nova de filtros)
  if (consulta.chave !== chaveDosFiltros) setConsulta({ chave: chaveDosFiltros, pagina: 1 });
  const pagina = consulta.chave === chaveDosFiltros ? consulta.pagina : 1;
  const setPagina = (atualizar: (p: number) => number) =>
    setConsulta((c) => ({ ...c, pagina: atualizar(c.pagina) }));

  useEffect(() => {
    if (consulta.chave !== chaveDosFiltros) return;
    const controle = new AbortController();
    setCarregando(true);
    setErro(null);
    listarAnimais(filtros, pagina, controle.signal)
      .then((resposta) => {
        setAnimais((atuais) => (pagina === 1 ? resposta.animais : [...atuais, ...resposta.animais.filter((a) => !atuais.some((b) => b.id === a.id))]));
        setTotalPaginas(resposta.total_paginas);
        setTotal(resposta.total_registros);
        setCarregando(false);
      })
      .catch((causa: unknown) => {
        if (foiCancelada(causa)) return;
        setErro(textoDoErro(causa));
        setCarregando(false);
      });
    return () => controle.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consulta, tentativa]);

  const temMais = pagina < totalPaginas;

  // Carregamento progressivo: ao chegar perto do fim da lista, traz a próxima página (RNF03)
  useEffect(() => {
    const alvo = sentinela.current;
    if (!alvo || !temMais || carregando || erro) return;
    const observador = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((e) => e.isIntersecting)) setPagina((p) => p + 1);
      },
      { rootMargin: "400px" },
    );
    observador.observe(alvo);
    return () => observador.disconnect();
  }, [temMais, carregando, erro]);

  const filtrosAtivos = CHAVES.filter((c) => c !== "q" && filtros[c]).length;

  function limparFiltros() {
    setTextoBusca("");
    setParametros(new URLSearchParams(), { replace: true });
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl">Animais</h1>
          <p className="mt-0.5 text-tinta-700" aria-live="polite">
            {carregando && pagina === 1 ? "Buscando..." : total === 1 ? "1 animal encontrado" : `${total} animais encontrados`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RequerFlag flag="isolamento">
            <div
              role="group"
              aria-label="Modo de exibição"
              className="inline-flex rounded-xl border-2 border-contorno bg-white p-0.5"
            >
              <button
                type="button"
                aria-pressed={modoAtual === "lista"}
                onClick={() => alterarVisao("lista")}
                className={`min-h-11 rounded-lg px-3 font-bold transition-colors ${
                  modoAtual === "lista" ? "bg-mata-700 text-white" : "text-tinta-700 hover:bg-mata-50"
                }`}
              >
                Lista
              </button>
              <button
                type="button"
                aria-pressed={modoAtual === "quadro"}
                onClick={() => alterarVisao("quadro")}
                className={`min-h-11 rounded-lg px-3 font-bold transition-colors ${
                  modoAtual === "quadro" ? "bg-mata-700 text-white" : "text-tinta-700 hover:bg-mata-50"
                }`}
              >
                Quadro
              </button>
            </div>
          </RequerFlag>
          <Link to="/animais/novo" className={classesDoBotao("primario", "compacto")}>
            <IconeMais tamanho={20} />
            Novo resgate
          </Link>
        </div>
      </div>

      {buscandoMicrochip && (
        <Aviso tipo="informacao" className="mb-3" anunciar>
          Procurando animal pelo microchip...
        </Aviso>
      )}
      {avisoMicrochip && (
        <Aviso tipo="atencao" className="mb-3" anunciar>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{avisoMicrochip}</span>
            <Botao variante="fantasma" tamanho="compacto" onClick={() => setAvisoMicrochip(null)}>
              Fechar
            </Botao>
          </div>
        </Aviso>
      )}

      <div className="sticky top-[4.1rem] z-30 -mx-4 bg-creme-50/95 px-4 pt-1 pb-3 backdrop-blur">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <label htmlFor="busca-animais" className="sr-only">
              Buscar animal por nome
            </label>
            <IconeBusca className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-tinta-500" />
            <input
              id="busca-animais"
              type="search"
              value={textoBusca}
              onChange={(e) => setTextoBusca(e.target.value)}
              placeholder="Buscar por nome"
              autoComplete="off"
              enterKeyHint="search"
              className="block min-h-12 w-full rounded-xl border-2 border-contorno bg-white pr-3 pl-11 text-tinta-900 placeholder:text-tinta-500 focus:border-mata-700 focus:outline-none"
            />
          </div>
          <Botao
            variante={mostrarFiltros || filtrosAtivos ? "primario" : "secundario"}
            onClick={() => setMostrarFiltros((v) => !v)}
            aria-expanded={mostrarFiltros}
            aria-controls="painel-filtros"
            icone={<IconeFiltro />}
            className="shrink-0 px-3.5"
          >
            <span className="hidden min-[400px]:inline">Filtros</span>
            {filtrosAtivos > 0 && <span className="ml-0.5">({filtrosAtivos})</span>}
            <span className="sr-only min-[400px]:hidden">Filtros</span>
          </Botao>
        </div>

        {mostrarFiltros && (
          <div id="painel-filtros" className="mt-3 grid animate-entrar grid-cols-2 gap-3 rounded-cartao bg-white p-4 shadow-cartao sm:grid-cols-3 lg:grid-cols-4">
            <CampoSelecao rotulo="Situação" value={filtros.status} onChange={(e) => definirFiltro("status", e.target.value)} className="col-span-2 sm:col-span-1">
              <option value="">Todas</option>
              {TODOS_OS_STATUS.map((s) => (
                <option key={s} value={s}>
                  {rotuloDoStatus(s)}
                </option>
              ))}
            </CampoSelecao>
            <CampoSelecao rotulo="Porte" value={filtros.porte} onChange={(e) => definirFiltro("porte", e.target.value)}>
              <option value="">Todos</option>
              <option value="Pequeno">Pequeno</option>
              <option value="Médio">Médio</option>
              <option value="Grande">Grande</option>
            </CampoSelecao>
            <CampoSelecao rotulo="Sexo" value={filtros.sexo} onChange={(e) => definirFiltro("sexo", e.target.value)}>
              <option value="">Todos</option>
              <option value="Macho">Macho</option>
              <option value="Fêmea">Fêmea</option>
            </CampoSelecao>
            <CampoSelecao rotulo="Castrado" value={filtros.castrado} onChange={(e) => definirFiltro("castrado", e.target.value)}>
              <option value="">Tanto faz</option>
              <option value="sim">Sim</option>
              <option value="nao">Não</option>
            </CampoSelecao>
            <CampoSelecao rotulo="Idade" value={filtros.faixa_etaria} onChange={(e) => definirFiltro("faixa_etaria", e.target.value)}>
              <option value="">Todas</option>
              {FAIXAS_ETARIAS.map((f) => (
                <option key={f.valor} value={f.valor}>
                  {f.rotulo}
                </option>
              ))}
            </CampoSelecao>
            <CampoSelecao rotulo="Idoso" value={filtros.idoso} onChange={(e) => definirFiltro("idoso", e.target.value)}>
              <option value="">Tanto faz</option>
              <option value="sim">Sim</option>
              <option value="nao">Não</option>
            </CampoSelecao>
            <CampoSelecao rotulo="Cuidados especiais" value={filtros.cuidados} onChange={(e) => definirFiltro("cuidados", e.target.value)} className="col-span-2 sm:col-span-1">
              <option value="">Tanto faz</option>
              <option value="sim">Precisa</option>
              <option value="nao">Não precisa</option>
            </CampoSelecao>
            {(filtrosAtivos > 0 || filtros.q) && (
              <Botao variante="fantasma" onClick={limparFiltros} icone={<IconeFechar tamanho={20} />} className="col-span-2 sm:col-span-3 lg:col-span-4 justify-self-start">
                Limpar busca e filtros
              </Botao>
            )}
          </div>
        )}
      </div>

      {erro && animais.length === 0 ? (
        <EstadoErro mensagem={erro} aoTentarDeNovo={() => setTentativa((t) => t + 1)} />
      ) : carregando && pagina === 1 && animais.length === 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <li key={i}>
              <Esqueleto className="h-32 sm:h-72" />
            </li>
          ))}
        </ul>
      ) : animais.length === 0 ? (
        <EstadoVazio
          icone={<IconePata tamanho={28} />}
          titulo={filtrosAtivos || filtros.q ? "Nenhum animal com essas características" : "Nenhum animal cadastrado ainda"}
          acao={
            filtrosAtivos || filtros.q ? (
              <Botao variante="secundario" onClick={limparFiltros}>
                Limpar busca e filtros
              </Botao>
            ) : (
              <Link to="/animais/novo" className={classesDoBotao("primario")}>
                Cadastrar resgate
              </Link>
            )
          }
        >
          {filtrosAtivos || filtros.q ? "Tente outro nome ou tire alguns filtros." : "Comece cadastrando o primeiro resgate."}
        </EstadoVazio>
      ) : modoAtual === "quadro" ? (
        <Suspense fallback={<Esqueleto className="h-96" />}>
          <QuadroKanbanAnimais animais={animais} aoMudarLista={setAnimais} />
          {temMais && (
            <div className="mt-4 flex justify-center">
              <Botao variante="secundario" ocupado={carregando} onClick={() => setPagina((p) => p + 1)}>
                Carregar mais animais no quadro
              </Botao>
            </div>
          )}
        </Suspense>
      ) : (
        <>
          <ul className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${carregando && pagina === 1 ? "opacity-60" : ""}`}>
            {animais.map((animal) => (
              <CartaoDoAnimal key={animal.id} animal={animal} />
            ))}
          </ul>
          <div ref={sentinela} className="mt-4 flex justify-center">
            {erro ? (
              <Botao variante="secundario" onClick={() => setTentativa((t) => t + 1)}>
                Não carregou o restante. Tentar de novo
              </Botao>
            ) : temMais ? (
              <Botao variante="secundario" ocupado={carregando} onClick={() => setPagina((p) => p + 1)}>
                Mostrar mais animais
              </Botao>
            ) : (
              total > 0 && <p className="py-2 text-tinta-700">Todos os animais foram mostrados.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
