import { mascaraDoc, soDigitos } from "./formato";
import type { Contrato, OutraParte, Pessoa, Qualificacao } from "./tipos";

/**
 * As pessoas do contrato e o que ele diz de cada uma. O inquilino e o fiador principais ficam nos campos de
 * sempre: cobrança, boleto, avisos, imposto e DIMOB são com eles. Quem aluga ou garante junto fica em
 * outrosInquilinos e outrosFiadores: assina, entrega documentos, tem certidões e responde pela dívida.
 */

export const ESTADOS_CIVIS = ["solteiro(a)", "casado(a)", "divorciado(a)", "viúvo(a)", "em união estável"];

/* ---------- qualificação ---------- */

type Qualificada = Pick<Pessoa, "doc"> & Qualificacao;
export const ehPJ = (p?: Pick<Pessoa, "doc">) => soDigitos(p?.doc ?? "").length === 14;

/** O que a qualificação pede, na ordem do contrato, e como cada item sai no texto */
const ITENS: { k: keyof Qualificacao; nome: string; texto: (v: string) => string }[] = [
  { k: "nacionalidade", nome: "nacionalidade", texto: (v) => v },
  { k: "estadoCivil", nome: "estado civil", texto: (v) => v },
  { k: "profissao", nome: "profissão", texto: (v) => v },
  { k: "rg", nome: "RG", texto: (v) => `RG nº ${v}` },
  { k: "endereco", nome: "endereço", texto: (v) => `residente em ${v}` },
];
const SEDE: typeof ITENS = [{ k: "endereco", nome: "endereço da sede", texto: (v) => `com sede em ${v}` }];
/** Empresa não tem RG nem estado civil: só a sede */
const itensDe = (p?: Pick<Pessoa, "doc">) => (ehPJ(p) ? SEDE : ITENS);
const ler = (p: Qualificada | undefined, k: keyof Qualificacao) => p?.[k]?.trim() ?? "";

export const faltaNaQualificacao = (p?: Qualificada) => itensDe(p).flatMap((x) => (ler(p, x.k) ? [] : [x.nome]));
/** "RG, profissão e endereço" */
export const emFrase = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} e ${l[l.length - 1]}` : (l[0] ?? ""));

const preenchida = (p?: Qualificada) => {
  const partes = itensDe(p).flatMap((x) => (ler(p, x.k) ? [x.texto(ler(p, x.k))] : []));
  return partes.length && ehPJ(p) ? ["pessoa jurídica de direito privado", ...partes] : partes;
};
/** O que vai para o contrato. Faltando qualquer item sai vazio: campo vazio não deixa liberar a minuta */
export const qualificacaoDe = (p?: Qualificada) => (faltaNaQualificacao(p).length ? "" : preenchida(p).join(", "));
/** Para a ficha do jurídico: o que há e o que ainda falta */
export function resumoQualificacao(p?: Qualificada): string {
  const falta = faltaNaQualificacao(p);
  return [preenchida(p).join(", "), falta.length ? `a informar: ${emFrase(falta)}` : ""].filter(Boolean).join("; ");
}

/** "Fulana, brasileira, casada, RG nº…, residente em…, CPF 000.000.000-00" */
export const pessoaPorExtenso = (p: Pick<Pessoa, "nome" | "doc"> & Qualificacao) =>
  [p.nome.trim(), qualificacaoDe(p), soDigitos(p.doc) && `${ehPJ(p) ? "CNPJ" : "CPF"} ${mascaraDoc(p.doc)}`].filter(Boolean).join(", ");
export const pessoasPorExtenso = (l: Pessoa[]) => l.map(pessoaPorExtenso).join("; ");

/** Os campos do modelo que saem de uma pessoa, um a um, para o modelo que não usa a qualificação pronta */
export const camposDaPessoa = (papel: "locador" | "locatario" | "fiador", p?: Pessoa): Record<string, string> => ({
  [`${papel}_nome`]: p?.nome ?? "",
  [`${papel}_doc`]: mascaraDoc(p?.doc ?? ""),
  [`${papel}_qualificacao`]: qualificacaoDe(p),
  [`${papel}_rg`]: ler(p, "rg"),
  [`${papel}_nacionalidade`]: ler(p, "nacionalidade"),
  [`${papel}_estado_civil`]: ler(p, "estadoCivil"),
  [`${papel}_profissao`]: ler(p, "profissao"),
  [`${papel}_endereco`]: ler(p, "endereco"),
});

/* ---------- quem mais está no contrato ---------- */

type ComInquilinos = { outrosInquilinos?: OutraParte[] };
export type ComFiadores = Pick<Contrato, "garantiaTipo"> & { fiador?: Pessoa; outrosFiadores?: OutraParte[] };

const comNome = <T extends Pessoa>(l: (T | undefined)[] = []) => l.filter((p): p is T => !!p?.nome?.trim());
/** O bloco que a pessoa abriu e não preencheu não conta */
export const outrosInquilinosDe = (k: ComInquilinos) => comNome(k.outrosInquilinos);
/** A garantia mudou para caução ou seguro: o fiador digitado antes some da tela e deixa de valer */
const garantiaDeFiador = (k: ComFiadores) => !k.garantiaTipo || k.garantiaTipo === "fiador";
export const outrosFiadoresDe = (k: ComFiadores) => (garantiaDeFiador(k) ? comNome(k.outrosFiadores) : []);
export const fiadoresDe = (k: ComFiadores): Pessoa[] => (garantiaDeFiador(k) ? comNome<Pessoa>([k.fiador, ...(k.outrosFiadores ?? [])]) : []);

/** O que impede de salvar: alguém incluído sem nome */
export const faltaNasOutrasPartes = (k: ComInquilinos & ComFiadores) => [
  ...((k.outrosInquilinos ?? []).some((p) => !p.nome.trim()) ? ["nome do outro inquilino"] : []),
  ...(garantiaDeFiador(k) && (k.outrosFiadores ?? []).some((p) => !p.nome.trim()) ? ["nome do outro fiador"] : []),
];
