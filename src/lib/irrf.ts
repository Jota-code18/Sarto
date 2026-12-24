import { destinoDe } from "./contasPagamento";
import { type Dono, donosDe, PRINCIPAL } from "./donos";
import { arred, soDigitos } from "./formato";
import type { Contrato } from "./tipos";

/**
 * IR na fonte do aluguel: a empresa que aluga de pessoa física retém e recolhe, mesmo no Simples. Regra
 * confirmada pelo contador da Sarto em 23/12/2026:
 * - a base sai sem a taxa de administração, o condomínio e o IPTU que o dono paga (IN RFB 1.500/2014, art. 31)
 *   ou com o desconto simplificado no lugar deles, o que der menos imposto; os dois juntos, não;
 * - do imposto da tabela sai a redução da Lei 15.270/2025, até zerar;
 * - imóvel de mais de um dono: cada um pela sua parte (RIR/2018, art. 13);
 * - até R$ 10 não se retém (Lei 9.430/1996, art. 67).
 * A redução olha o aluguel cheio da parte do dono, sem as deduções. Os valores são os de 2026: quando a Receita
 * mudar a tabela, mudam aqui.
 */
const FAIXAS = [
  { ate: 2428.8, pct: 0, deduz: 0 },
  { ate: 2826.65, pct: 7.5, deduz: 182.16 },
  { ate: 3751.05, pct: 15, deduz: 394.16 },
  { ate: 4664.68, pct: 22.5, deduz: 675.49 },
  { ate: Number.POSITIVE_INFINITY, pct: 27.5, deduz: 908.73 },
];
const SIMPLIFICADO = 607.2;
const MINIMO = 10;

/** Imposto da tabela sobre a base do mês, antes da redução */
export function irDaTabela(base: number): number {
  const f = FAIXAS.find((x) => base <= x.ate) ?? FAIXAS[FAIXAS.length - 1];
  return arred((base * f.pct) / 100 - f.deduz);
}

/** Redução da Lei 15.270/2025: inteira até R$ 5.000 no mês, menor a cada real até R$ 7.350 e nada acima disso */
export function reducaoDoMes(rendimento: number): number {
  if (rendimento <= 5000) return 312.89;
  return rendimento <= 7350 ? arred(978.62 - 0.133145 * rendimento) : 0;
}

/** IR a reter no mês de uma pessoa física, com a dedução que dá menos imposto */
export function irDoMes(rendimento: number, deducoes: number): number {
  const base = Math.max(0, arred(rendimento - Math.max(deducoes, SIMPLIFICADO)));
  const ir = arred(irDaTabela(base) - reducaoDoMes(rendimento));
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
  return [{ id: PRINCIPAL, nome: k.proprietario.nome, doc: k.proprietario.doc, ...destinoDe(k.proprietario), parte: extra }, ...donos];
}

/** IR retido no mês: o aluguel e as deduções divididos pelos donos, e a conta de cada dono pessoa física */
export function irrfSugerido(k: Pick<Contrato, "inquilino" | "proprietario" | "coproprietarios">, rendimento: number, deducoes: number): number {
  if (!podeReter(k)) return 0;
  const parte = (v: number, d: Dono) => arred((v * d.parte) / 100);
  return arred(
    donosFiscais(k)
      .filter((d) => !ehEmpresa(d.doc))
      .reduce((a, d) => a + irDoMes(parte(rendimento, d), parte(deducoes, d)), 0),
  );
}
