/**
 * O que falta para uma ação, dito a quem clicou. Uma lista vira "Falta: título, preço." e leva ao campo
 * de cada nome; uma frase pronta vai como está, para o que não é campo vazio ("Salve o card antes").
 */
export type Falta = string | false | null | undefined | (string | false | null | undefined)[];

export const nomesDaFalta = (f: Falta): string[] => (Array.isArray(f) ? f.filter((x): x is string => !!x) : []);

export function textoDaFalta(f: Falta): string {
  if (!Array.isArray(f)) return f || "";
  const nomes = nomesDaFalta(f);
  if (!nomes.length) return "";
  // o aviso some em segundos: lista longa cita as primeiras e conta o resto
  const cabem = nomes.length > 4 ? nomes.slice(0, 3) : nomes;
  return `Falta: ${cabem.join(", ")}${nomes.length > cabem.length ? ` e mais ${nomes.length - cabem.length}` : ""}.`;
}
