// Correção 2: máscaras dos campos com formato conhecido. A mesma regra é validada de novo no back,
// que guarda só os dígitos; aqui a máscara só ajuda a digitar e a ler.

export const apenasDigitos = (texto: string | null | undefined) => (texto ?? "").replace(/\D/g, "");

/** (00) 00000-0000 para celular e (00) 0000-0000 para fixo, formatando enquanto se digita. */
export function mascararTelefone(texto: string): string {
  const d = apenasDigitos(texto).slice(0, 11);
  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const resto = d.slice(2);
  if (resto.length <= 4) return `(${ddd}) ${resto}`;
  const corte = d.length === 11 ? 5 : 4;
  return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`;
}

/** 000.000.000-00 */
export function mascararCpf(texto: string): string {
  const d = apenasDigitos(texto).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

/** Peso em kg com até 3 dígitos inteiros e 1 casa decimal: "12,5". Aceita ponto ou vírgula. */
export function mascararPeso(texto: string): string {
  const limpo = texto.replace(/\./g, ",").replace(/[^\d,]/g, "");
  const [inteiro, ...resto] = limpo.split(",");
  const parteInteira = inteiro.replace(/^0+(?=\d)/, "").slice(0, 3);
  if (resto.length === 0) return parteInteira;
  return `${parteInteira || "0"},${resto.join("").slice(0, 1)}`;
}

/** Só dígitos, com limite de tamanho (idade e outros inteiros). */
export const mascararInteiro = (texto: string, maximoDeDigitos = 2) => apenasDigitos(texto).slice(0, maximoDeDigitos);

export function cpfValido(texto: string): boolean {
  const d = apenasDigitos(texto);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const tamanho of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(d[i]) * (tamanho + 1 - i);
    if (((soma * 10) % 11) % 10 !== Number(d[tamanho])) return false;
  }
  return true;
}

/** Telefone com DDD: 10 dígitos (fixo) ou 11 (celular, começando com 9 depois do DDD). */
export function telefoneValido(texto: string): boolean {
  const d = apenasDigitos(texto);
  if (d.length !== 10 && d.length !== 11) return false;
  if (d[0] === "0" || d[1] === "0") return false;
  return d.length === 10 || d[2] === "9";
}

/** Nome de pessoa: sem números e sem espaços repetidos. */
export const limparNome = (texto: string) => texto.trim().replace(/\s+/g, " ");
export const nomeTemNumero = (texto: string) => /\d/.test(texto);

/** Para mostrar o que veio do banco (só dígitos) já formatado. */
export function exibirTelefone(valor: string | null | undefined): string {
  const d = apenasDigitos(valor);
  return d.length === 10 || d.length === 11 ? mascararTelefone(d) : (valor ?? "");
}

export function exibirCpf(valor: string | null | undefined): string {
  const d = apenasDigitos(valor);
  return d.length === 11 ? mascararCpf(d) : (valor ?? "");
}

export const exibirPeso = (peso: number | null | undefined) =>
  peso === null || peso === undefined ? null : `${String(peso).replace(".", ",")} kg`;
