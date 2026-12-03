// Correção 1: idade digitada como número inteiro + unidade.
import type { UnidadeDeIdade } from "../types";

export const IDADE_MAX_MESES = 23;
export const IDADE_MAX_ANOS = 30;

/** Mensagem de erro da idade, ou null quando está certa. */
export function erroDaIdade(valor: string, unidade: UnidadeDeIdade): string | null {
  if (!valor.trim()) return "Informe a idade. Se não souber, estime e marque \"idade aproximada\".";
  if (!/^\d+$/.test(valor.trim())) return "Use só números inteiros.";
  const n = Number(valor);
  if (unidade === "meses" && n > IDADE_MAX_MESES) return "Em meses, vai de 0 a 23. A partir de 24 meses, informe em anos.";
  if (unidade === "anos" && n > IDADE_MAX_ANOS) return `Em anos, vai de 0 a ${IDADE_MAX_ANOS}.`;
  return null;
}

/** Texto da idade como a API manda, com "aprox." quando é estimada. */
export function textoDaIdade(animal: { idade_texto?: string | null; idade_aproximada?: boolean }): string | null {
  if (!animal.idade_texto) return null;
  return animal.idade_aproximada ? `${animal.idade_texto} (aprox.)` : animal.idade_texto;
}

export const FAIXAS_ETARIAS = [
  { valor: "filhote", rotulo: "Filhote (até 1 ano)" },
  { valor: "jovem", rotulo: "Jovem (1 a 3 anos)" },
  { valor: "adulto", rotulo: "Adulto (3 a 8 anos)" },
  { valor: "senior", rotulo: "Sênior (8 anos ou mais)" },
] as const;

export type FaixaEtaria = (typeof FAIXAS_ETARIAS)[number]["valor"];
