/** Dinheiro em centavos: inteiro por dentro, reais só na tela. A soma nunca perde um centavo. */

export class ValorInvalido extends Error {}

/** Reais (número da tela ou do banco antigo) para centavos inteiros */
export function centavos(reais: number): number {
  if (!Number.isFinite(reais)) throw new ValorInvalido("Valor inválido");
  return Math.round(reais * 100);
}

export const reais = (c: number) => c / 100;

/** Soma de centavos que recusa o que não é inteiro: um valor quebrado é erro de quem chamou */
export function somar(valores: number[]): number {
  let t = 0;
  for (const v of valores) {
    if (!Number.isSafeInteger(v)) throw new ValorInvalido("Centavos precisam ser inteiros");
    t += v;
  }
  return t;
}

/**
 * Divide um total em partes proporcionais aos pesos, sem perder centavo: o que sobra do
 * arredondamento vai para as maiores frações, na ordem.
 */
export function dividir(total: number, pesos: number[]): number[] {
  if (!Number.isSafeInteger(total)) throw new ValorInvalido("Centavos precisam ser inteiros");
  const soma = pesos.reduce((a, p) => a + Math.max(0, p), 0);
  if (!pesos.length || soma <= 0) throw new ValorInvalido("Sem pesos para dividir");
  const brutos = pesos.map((p) => (total * Math.max(0, p)) / soma);
  const partes = brutos.map(Math.floor);
  let resto = total - partes.reduce((a, p) => a + p, 0);
  const ordem = brutos.map((b, i) => ({ i, f: b - Math.floor(b) })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (const { i } of ordem) {
    if (resto <= 0) break;
    partes[i] += 1;
    resto -= 1;
  }
  return partes;
}
