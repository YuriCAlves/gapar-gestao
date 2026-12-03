import { useState } from "react";
import { Link } from "react-router-dom";
import { RequerFlag } from "../contexts/FlagsContext";
import type { Animal, DadosAnimal, Porte, Sexo, UnidadeDeIdade } from "../types";
import type { ConflitoMicrochip } from "../types/contratos";
import { erroDaIdade } from "../utils/idade";
import { mascararInteiro, mascararPeso } from "../utils/mascaras";
import { limparMicrochip, mascararMicrochip, mensagemErroMicrochip } from "../utils/microchip";
import { CaixaDeMarcacao, CampoArea, CampoTexto, GrupoDeOpcoes, Interruptor } from "./Campos";
import { Aviso } from "./Estados";

/** Valores do formulário como texto, do jeito que a pessoa digita. */
export interface ValoresDoAnimal {
  nome: string;
  sexo: Sexo | "";
  porte: Porte | "";
  /** Correção 1: idade em número inteiro + unidade, e se é estimada. */
  idade_valor: string;
  idade_unidade: UnidadeDeIdade;
  idade_aproximada: boolean;
  raca: string;
  pelagem: string;
  peso_kg: string;
  local_resgate: string;
  motivo_resgate: string;
  is_castrado: boolean;
  is_microchipado: boolean;
  numero_microchip: string;
  is_idoso: boolean;
  temCuidados: boolean;
  cuidados_especiais: string;
  localizacao_baia: string;
  codigo_identificador: string;
}

export type ErrosDoAnimal = Partial<Record<keyof ValoresDoAnimal, string>>;

export const VALORES_INICIAIS: ValoresDoAnimal = {
  nome: "",
  sexo: "",
  porte: "Médio",
  idade_valor: "",
  idade_unidade: "anos",
  idade_aproximada: false,
  raca: "",
  pelagem: "",
  peso_kg: "",
  local_resgate: "",
  motivo_resgate: "",
  is_castrado: false,
  is_microchipado: false,
  numero_microchip: "",
  is_idoso: false,
  temCuidados: false,
  cuidados_especiais: "",
  localizacao_baia: "",
  codigo_identificador: "",
};

export function valoresDoAnimal(animal: Animal): ValoresDoAnimal {
  return {
    nome: animal.nome,
    sexo: animal.sexo,
    porte: animal.porte,
    idade_valor: animal.idade_valor !== null && animal.idade_valor !== undefined ? String(animal.idade_valor) : "",
    idade_unidade: animal.idade_unidade ?? "anos",
    idade_aproximada: Boolean(animal.idade_aproximada),
    raca: animal.raca ?? "",
    pelagem: animal.pelagem ?? "",
    peso_kg: animal.peso_kg !== null && animal.peso_kg !== undefined ? String(animal.peso_kg).replace(".", ",") : "",
    local_resgate: animal.local_resgate ?? "",
    motivo_resgate: animal.motivo_resgate ?? "",
    is_castrado: animal.is_castrado,
    is_microchipado: animal.is_microchipado,
    numero_microchip: limparMicrochip(animal.numero_microchip ?? ""),
    is_idoso: animal.is_idoso,
    temCuidados: Boolean(animal.cuidados_especiais?.trim()),
    cuidados_especiais: animal.cuidados_especiais ?? "",
    localizacao_baia: animal.localizacao_baia ?? "",
    codigo_identificador: animal.codigo_identificador ?? "",
  };
}

export function validarAnimal(v: ValoresDoAnimal): ErrosDoAnimal {
  const erros: ErrosDoAnimal = {};
  if (!v.nome.trim()) erros.nome = "Informe o nome ou um apelido provisório.";
  if (!v.sexo) erros.sexo = "Escolha o sexo.";
  if (!v.porte) erros.porte = "Escolha o porte.";
  const erroIdade = erroDaIdade(v.idade_valor, v.idade_unidade);
  if (erroIdade) erros.idade_valor = erroIdade;
  if (v.peso_kg.trim()) {
    const peso = Number(v.peso_kg.replace(",", "."));
    if (!/^\d{1,3}(,\d{1,2})?$/.test(v.peso_kg.trim()) || !Number.isFinite(peso) || peso <= 0)
      erros.peso_kg = "Informe o peso em quilos, com uma casa decimal, por exemplo 12,5.";
    else if (peso > 120) erros.peso_kg = "Confira o peso: parece alto demais.";
  }
  const erroChip = mensagemErroMicrochip(v.numero_microchip, false);
  if (erroChip) erros.numero_microchip = erroChip;
  if (v.temCuidados && !v.cuidados_especiais.trim()) erros.cuidados_especiais = "Descreva os cuidados necessários.";
  return erros;
}

const textoOuNulo = (texto: string) => (texto.trim() ? texto.trim() : null);

/** Converte para o formato da API. Só chamar depois de validarAnimal sem erros. */
export function dadosDoAnimal(v: ValoresDoAnimal): DadosAnimal {
  const chip = limparMicrochip(v.numero_microchip);
  return {
    nome: v.nome.trim(),
    sexo: v.sexo as Sexo,
    porte: v.porte as Porte,
    idade_valor: Number(v.idade_valor),
    idade_unidade: v.idade_unidade,
    idade_aproximada: v.idade_aproximada,
    raca: textoOuNulo(v.raca),
    pelagem: textoOuNulo(v.pelagem),
    peso_kg: v.peso_kg.trim() ? Number(v.peso_kg.replace(",", ".")) : null,
    local_resgate: textoOuNulo(v.local_resgate),
    motivo_resgate: textoOuNulo(v.motivo_resgate),
    is_castrado: v.is_castrado,
    is_microchipado: chip ? true : v.is_microchipado,
    numero_microchip: chip || null,
    is_idoso: v.is_idoso,
    cuidados_especiais: v.temCuidados ? textoOuNulo(v.cuidados_especiais) : null,
    localizacao_baia: textoOuNulo(v.localizacao_baia),
    codigo_identificador: textoOuNulo(v.codigo_identificador),
  };
}

interface PropsDoFormulario {
  valores: ValoresDoAnimal;
  erros: ErrosDoAnimal;
  aoMudar: <K extends keyof ValoresDoAnimal>(campo: K, valor: ValoresDoAnimal[K]) => void;
  conflitoMicrochip?: ConflitoMicrochip | null;
}

/** Idade em dois campos lado a lado (número + unidade) e a marcação de idade estimada. */
function CampoDaIdade({
  valores,
  erro,
  aoMudar,
}: {
  valores: ValoresDoAnimal;
  erro?: string;
  aoMudar: PropsDoFormulario["aoMudar"];
}) {
  const id = "idade-do-animal";
  return (
    <fieldset className="col-span-2 min-[400px]:col-span-1" aria-describedby={erro ? `${id}-erro` : undefined}>
      <legend className="mb-1 block font-bold text-tinta-900">
        Idade
        <span className="text-perigo-700" aria-hidden="true">
          {" "}
          *
        </span>
      </legend>
      <div className="flex gap-2">
        <input
          id={id}
          aria-label="Idade (número)"
          aria-required
          aria-invalid={erro ? true : undefined}
          inputMode="numeric"
          pattern="[0-9]*"
          value={valores.idade_valor}
          onChange={(e) => aoMudar("idade_valor", mascararInteiro(e.target.value, 2))}
          placeholder="0"
          className={`block min-h-12 w-20 rounded-xl border-2 bg-white px-3.5 text-tinta-900 placeholder:text-tinta-500 focus:border-mata-700 focus:outline-none ${
            erro ? "border-perigo-600" : "border-contorno"
          }`}
        />
        <select
          aria-label="Unidade da idade"
          value={valores.idade_unidade}
          onChange={(e) => aoMudar("idade_unidade", e.target.value as UnidadeDeIdade)}
          className="block min-h-12 min-w-0 flex-1 rounded-xl border-2 border-contorno bg-white px-3 text-tinta-900 focus:border-mata-700 focus:outline-none"
        >
          <option value="anos">Anos</option>
          <option value="meses">Meses</option>
        </select>
      </div>
      {erro && (
        <p id={`${id}-erro`} className="mt-1.5 font-semibold text-perigo-700">
          {erro}
        </p>
      )}
      <CaixaDeMarcacao rotulo="Idade aproximada" marcado={valores.idade_aproximada} aoMudar={(v) => aoMudar("idade_aproximada", v)} />
    </fieldset>
  );
}

/** Campos do cadastro do animal, na ordem do atendimento: o essencial primeiro. */
export function CamposDoAnimal({ valores, erros, aoMudar, conflitoMicrochip }: PropsDoFormulario) {
  const [erroMicrochipBlur, setErroMicrochipBlur] = useState<string | null>(null);
  const erroMicrochip = erros.numero_microchip || (valores.numero_microchip ? erroMicrochipBlur : null);
  return (
    <div className="space-y-6">
      <fieldset className="space-y-4 rounded-cartao bg-white p-4 shadow-cartao">
        <legend className="sr-only">Identificação</legend>
        <CampoTexto
          rotulo="Nome ou apelido"
          obrigatorio
          value={valores.nome}
          onChange={(e) => aoMudar("nome", e.target.value)}
          erro={erros.nome}
          placeholder="Ex.: Thor, ou Pretinho da praça"
          autoComplete="off"
          maxLength={100}
          name="nome"
        />
        <GrupoDeOpcoes
          rotulo="Sexo"
          nome="sexo"
          obrigatorio
          valor={valores.sexo}
          aoMudar={(v) => aoMudar("sexo", v)}
          erro={erros.sexo}
          opcoes={[
            { valor: "Macho", rotulo: "Macho" },
            { valor: "Fêmea", rotulo: "Fêmea" },
          ]}
        />
        <GrupoDeOpcoes
          rotulo="Porte"
          nome="porte"
          obrigatorio
          valor={valores.porte}
          aoMudar={(v) => aoMudar("porte", v)}
          erro={erros.porte}
          opcoes={[
            { valor: "Pequeno", rotulo: "Pequeno" },
            { valor: "Médio", rotulo: "Médio" },
            { valor: "Grande", rotulo: "Grande" },
          ]}
        />
        <div className="grid grid-cols-2 gap-3">
          <CampoDaIdade valores={valores} erro={erros.idade_valor} aoMudar={aoMudar} />
          <CampoTexto
            rotulo="Peso (kg)"
            inputMode="decimal"
            value={valores.peso_kg}
            onChange={(e) => aoMudar("peso_kg", mascararPeso(e.target.value))}
            erro={erros.peso_kg}
            placeholder="0,0"
            maxLength={5}
            className="col-span-2 min-[400px]:col-span-1"
          />
          <CampoTexto rotulo="Raça" value={valores.raca} onChange={(e) => aoMudar("raca", e.target.value)} placeholder="Sem raça definida" maxLength={100} />
          <CampoTexto rotulo="Pelagem" value={valores.pelagem} onChange={(e) => aoMudar("pelagem", e.target.value)} placeholder="Ex.: caramelo" maxLength={50} />
        </div>
      </fieldset>

      <fieldset className="space-y-4 rounded-cartao bg-white p-4 shadow-cartao">
        <legend className="float-left mb-1 text-lg font-extrabold text-tinta-900">Resgate</legend>
        <CampoTexto className="clear-both" rotulo="Local do resgate" value={valores.local_resgate} onChange={(e) => aoMudar("local_resgate", e.target.value)} placeholder="Ex.: Bairro Centro, perto do mercado" maxLength={200} />
        <CampoArea rotulo="Motivo e história do resgate" value={valores.motivo_resgate} onChange={(e) => aoMudar("motivo_resgate", e.target.value)} placeholder="Como foi encontrado, estado em que estava..." />
        <div className="grid grid-cols-2 gap-3">
          <CampoTexto rotulo="Canil ou baia" value={valores.localizacao_baia} onChange={(e) => aoMudar("localizacao_baia", e.target.value)} placeholder="Ex.: Canil 04" maxLength={100} />
          <CampoTexto rotulo="Código ou coleira" value={valores.codigo_identificador} onChange={(e) => aoMudar("codigo_identificador", e.target.value)} placeholder="Opcional" maxLength={50} />
        </div>
      </fieldset>

      <fieldset className="rounded-cartao bg-white px-4 py-2 shadow-cartao">
        <legend className="sr-only">Características especiais</legend>
        <div className="divide-y divide-creme-200">
          <Interruptor rotulo="Castrado" dica="Já passou pela castração" marcado={valores.is_castrado} aoMudar={(v) => aoMudar("is_castrado", v)} />
          <Interruptor rotulo="Idoso" dica="Pode ser adotado normalmente" marcado={valores.is_idoso} aoMudar={(v) => aoMudar("is_idoso", v)} />
          <Interruptor rotulo="Tem microchip" marcado={valores.is_microchipado} aoMudar={(v) => aoMudar("is_microchipado", v)} />
          <RequerFlag flag="microchip">
            <div className="space-y-2 py-3">
              <CampoTexto
                rotulo="Número do microchip"
                dica="Opcional. 15 números (padrão ISO), pode digitar, colar ou passar no leitor USB."
                name="numero_microchip"
                inputMode="numeric"
                autoComplete="off"
                placeholder="000 000 000 000 000"
                value={mascararMicrochip(valores.numero_microchip)}
                onChange={(e) => {
                  const limpo = limparMicrochip(e.target.value);
                  setErroMicrochipBlur(null);
                  aoMudar("numero_microchip", limpo);
                  if (limpo.length === 15 && !valores.is_microchipado) {
                    aoMudar("is_microchipado", true);
                  }
                }}
                onBlur={() => setErroMicrochipBlur(mensagemErroMicrochip(valores.numero_microchip, false))}
                erro={erroMicrochip}
              />
              {conflitoMicrochip && (
                <Aviso tipo="perigo" anunciar>
                  <p>
                    Este número já está no cadastro de <strong>{conflitoMicrochip.animal_nome}</strong>.{" "}
                    <Link
                      to={`/animais/${conflitoMicrochip.animal_id}`}
                      className="font-extrabold underline underline-offset-4"
                    >
                      Abrir ficha de {conflitoMicrochip.animal_nome}
                    </Link>
                  </p>
                </Aviso>
              )}
            </div>
          </RequerFlag>
          <Interruptor rotulo="Precisa de cuidados especiais" dica="Deficiência, doença crônica, dieta..." marcado={valores.temCuidados} aoMudar={(v) => aoMudar("temCuidados", v)} />
        </div>
        {valores.temCuidados && (
          <CampoArea
            className="pb-3"
            rotulo="Quais cuidados?"
            obrigatorio
            value={valores.cuidados_especiais}
            onChange={(e) => aoMudar("cuidados_especiais", e.target.value)}
            erro={erros.cuidados_especiais}
            placeholder="Ex.: cego de um olho, ração renal"
          />
        )}
      </fieldset>
    </div>
  );
}
