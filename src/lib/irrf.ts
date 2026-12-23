import { type Dono, donosDe, PRINCIPAL } from "./donos";
import { arred, soDigitos } from "./formato";
import type { Contrato } from "./tipos";

/**
 * IR na fonte do aluguel: a empresa que aluga de pessoa física retém e recolhe. O painel sugere o valor pela
 * tabela mensal; quem confirma é o contador. Fontes: tabela de 2026 da Receita; base sem impostos, condomínio
 * e taxa de cobrança do aluguel (Lei 7.739/1989, art. 14); imóvel de mais de um dono, cada um pela sua parte
 * (RIR/2018, art. 13); até R$ 10 não se retém (Lei 9.430/1996, art. 67). A redução da Lei 15.270/2025 não
 * entra na conta: se valer para o caso, o contador informa o valor menor.
 */
// tabela de 2026
const FAIXAS = [
  { ate: 2428.8, pct: 0, deduz: 0 },
  { ate: 2826.65, pct: 7.5, deduz: 182.16 },
  { ate: 3751.05, pct: 15, deduz: 394.16 },
  { ate: 4664.68, pct: 22.5, deduz: 675.49 },
  { ate: Number.POSITIVE_INFINITY, pct: 27.5, deduz: 908.73 },
];
const MINIMO = 10;

/** IR do mês de uma pessoa física sobre a base dela */
export function irDaTabela(base: number): number {
  const f = FAIXAS.find((x) => base <= x.ate) ?? FAIXAS[FAIXAS.length - 1];
  const ir = arred((base * f.pct) / 100 - f.deduz);
  return ir > MINIMO ? ir : 0;
}

const ehEmpresa = (doc: string) => soDigitos(doc).length === 14;
/** A empresa retém quando aluga de pessoa física: basta um dos donos ser pessoa física */
export const podeReter = (k: Pick<Contrato, "inquilino" | "proprietario" | "coproprietarios">) => ehEmpresa(k.inquilino.doc) && donosFiscais(k).some((d) => !ehEmpresa(d.doc));

/** Quem declara o aluguel: os donos. Quem só recebe uma parte do repasse não é dono, e a parte dele é do principal. */
export function donosFiscais(k: Pick<Contrato, "proprietario" | "coproprietarios">): Dono[] {
  const soRecebem = new Set((k.coproprietarios ?? []).filter((c) => c.soRecebe).map((c) => c.id));
  const todos = donosDe(k);
  const extra = todos.filter((d) => soRecebem.has(d.id)).reduce((a, d) => a + d.parte, 0);
  const donos = todos.filter((d) => !soRecebem.has(d.id));
  if (!extra) return donos;
  const principal = donos.find((d) => d.id === PRINCIPAL);
  if (principal) return donos.map((d) => (d === principal ? { ...d, parte: arred(d.parte + extra) } : d));
  return [{ id: PRINCIPAL, nome: k.proprietario.nome, doc: k.proprietario.doc, pix: k.proprietario.pix ?? "", parte: extra }, ...donos];
}

/** Sugestão de IR retido no mês: o aluguel menos o que a lei tira da base, dividido pelos donos pessoa física */
export function irrfSugerido(k: Pick<Contrato, "inquilino" | "proprietario" | "coproprietarios">, rendimento: number, deducoes: number): number {
  if (!podeReter(k)) return 0;
  const base = Math.max(0, rendimento - deducoes);
  return arred(
    donosFiscais(k)
      .filter((d) => !ehEmpresa(d.doc))
      .reduce((a, d) => a + irDaTabela(arred((base * d.parte) / 100)), 0),
  );
}
