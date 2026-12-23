import { pixDe } from "./contatos";
import { arred, mascaraDoc, soDigitos } from "./formato";
import type { Coproprietario, Ocupante, ParteRepasse, Proprietario, Repasse } from "./tipos";

/**
 * Os donos do imóvel e a parte de cada um no repasse. O coproprietário diz quantos por cento são dele; o
 * proprietário principal fica com o resto. Sem parte preenchida, o coproprietário só assina: o repasse
 * inteiro vai para o principal.
 */
export interface Dono {
  /** "principal" ou o id do coproprietário */
  id: string;
  nome: string;
  doc: string;
  /** Pix do repasse; o coproprietário sem chave recebe pela do principal */
  pix: string;
  /** % do aluguel */
  parte: number;
}
export const PRINCIPAL = "principal";

type ComDonos = { proprietario: Proprietario; coproprietarios?: Coproprietario[] };

/** Quem tem nome na lista: o bloco vazio que a pessoa abriu e não preencheu não conta */
const comNome = (k: Pick<ComDonos, "coproprietarios">) => (k.coproprietarios ?? []).filter((c) => c.nome.trim());
/** Os coproprietários de verdade, que assinam: quem só recebe uma parte do repasse fica de fora */
export const coproprietariosDe = (k: Pick<ComDonos, "coproprietarios">) => comNome(k).filter((c) => !c.soRecebe);
export const ocupantesDe = (k: { ocupantes?: Ocupante[] }) => (k.ocupantes ?? []).filter((o) => o.nome.trim());

const somaDasPartes = (cs: Coproprietario[]) => arred(cs.reduce((a, c) => a + (c.parte ?? 0), 0));
/** O que sobra para o proprietário principal, em % */
export const parteDoPrincipal = (cs: Coproprietario[] = []) => arred(Math.max(0, 100 - somaDasPartes(cs)));

/** Quem recebe o repasse e a parte de cada um, o principal primeiro */
export function donosDe(k: ComDonos): Dono[] {
  const cs = comNome(k).filter((c) => (c.parte ?? 0) > 0);
  const pix = pixDe(k.proprietario)[0] ?? "";
  const todos: Dono[] = [
    { id: PRINCIPAL, nome: k.proprietario.nome, doc: k.proprietario.doc, pix, parte: parteDoPrincipal(cs) },
    ...cs.map((c) => ({ id: c.id, nome: c.nome, doc: c.doc, pix: c.pix?.trim() || pix, parte: c.parte as number })),
  ];
  return todos.filter((d) => d.parte > 0);
}

/** Para onde vai o dinheiro do repasse: quem, qual chave e quanto */
const destino = (k: ComDonos) =>
  donosDe(k)
    .map((d) => `${d.id}|${d.pix.toLowerCase()}|${d.parte}`)
    .sort()
    .join("\n");
/**
 * O destino do repasse mudou? É o que um golpe tenta: trocar a chave, a parte ou pôr alguém na divisão. Preencher
 * a primeira chave de um contrato que não tinha nenhuma não conta.
 */
export const mudouDestino = (antes: ComDonos | undefined, depois: ComDonos) => !!antes && donosDe(antes).some((d) => d.pix) && destino(antes) !== destino(depois);

/**
 * Divide um valor pelas partes sem perder nem criar centavo: cada um recebe a parte arredondada e o que
 * sobra do arredondamento fica com o primeiro.
 */
export function dividir(valor: number, partes: number[]): number[] {
  const total = partes.reduce((a, b) => a + b, 0);
  if (!partes.length || total <= 0) return partes.map(() => 0);
  const cada = partes.map((p) => arred((valor * p) / total));
  const sobra = arred(valor - cada.reduce((a, b) => a + b, 0));
  return cada.map((v, i) => (i === 0 ? arred(v + sobra) : v));
}

/** Quem recebe este repasse. Pago: o que ficou registrado na hora. A pagar: as chaves e as partes que valem agora. */
export function partesDoRepasse(r: Pick<Repasse, "status" | "liquido" | "partes">, k: ComDonos): ParteRepasse[] {
  if (r.status === "pago" && r.partes?.length) return r.partes;
  const donos = donosDe(k);
  const valores = dividir(
    r.liquido,
    donos.map((d) => d.parte),
  );
  return donos.map((d, i) => ({ id: d.id, nome: d.nome, pix: d.pix, valor: valores[i] }));
}
/** O destino mudou depois da aprovação: quem aprovou não viu a chave de agora */
export const mudouDepoisDeAprovar = (r: Pick<Repasse, "status" | "aprovado">, k?: { pixMudou?: { em: string } }) =>
  r.status === "aprovado" && !!k?.pixMudou && k.pixMudou.em > (r.aprovado?.em ?? "");

/** O que impede de salvar: nome vazio e partes que passam de 100% */
export function faltaNosDonos(cs: Coproprietario[] = []): string[] {
  const f: string[] = [];
  if (cs.some((c) => !c.nome.trim())) f.push("nome do coproprietário");
  if (cs.some((c) => c.soRecebe && c.nome.trim() && !((c.parte ?? 0) > 0))) f.push("a parte de quem só recebe");
  if (somaDasPartes(cs) > 100) f.push("as partes dos coproprietários passam de 100%");
  return f;
}
export const faltaNosOcupantes = (os: Ocupante[] = []) => (os.some((o) => !o.nome.trim()) ? ["nome do ocupante"] : []);

const comDoc = (nome: string, doc: string) => `${nome.trim()}${soDigitos(doc) ? `, ${soDigitos(doc).length === 14 ? "CNPJ" : "CPF"} ${mascaraDoc(doc)}` : ""}`;
/** Para o contrato e a ficha do jurídico: "Fulana, CPF 000 (50%); Sicrano, CPF 000" */
export const textoCoproprietarios = (k: Pick<ComDonos, "coproprietarios">) =>
  coproprietariosDe(k)
    .map((c) => `${comDoc(c.nome, c.doc)}${c.parte ? ` (${c.parte.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%)` : ""}`)
    .join("; ");
export const textoOcupantes = (k: { ocupantes?: Ocupante[] }) =>
  ocupantesDe(k)
    .map((o) => `${comDoc(o.nome, o.doc)}${o.vinculo?.trim() ? ` (${o.vinculo.trim()})` : ""}`)
    .join("; ");
