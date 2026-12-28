import { arquivosDe } from "./anexos";
import { certidoesPadrao, montarDossie, parteDoNegocio } from "./certidoes";
import { type Dia, hoje } from "./datas";
import type { Partes } from "./documentos";
import { semAcento, soDigitos } from "./formato";
import { semInquilino } from "./locacao";
import { fiadoresDe, outrosInquilinosDe } from "./partes";
import type { Arquivo, Certidao, Documento, Dossie, Parte } from "./tipos";

/**
 * As certidões da locação moram no dossiê do contrato (ou do card do funil), não entre os documentos.
 * Aqui o painel reconhece a certidão pelo nome do arquivo e a guarda no dossiê, na parte dela. O
 * arquivo não muda de lugar nem é copiado: o dossiê passa a apontar para ele.
 */
export interface QuemTemCertidao {
  papel: string;
  nome: string;
  doc?: string;
  /** há mais de uma pessoa neste papel: a certidão só vai para a parte com o nome dela */
  varios?: boolean;
}

/** De quem pode ser uma certidão deste contrato, na ordem em que se costuma pedir */
export function quemTemCertidao(p: Partes): QuemTemCertidao[] {
  const pessoa = (papel: string, x?: { nome: string; doc?: string }) => (x?.nome?.trim() ? [{ papel, nome: x.nome, doc: x.doc ?? "" }] : []);
  const quem: QuemTemCertidao[] = [
    ...[p.inquilino, ...outrosInquilinosDe(p)].flatMap((x) => pessoa("Inquilino", x)),
    ...fiadoresDe(p).flatMap((x) => pessoa("Fiador", x)),
    ...pessoa("Proprietário", p.proprietario),
    ...(p.coproprietarios ?? []).flatMap((x) => pessoa("Coproprietário", x)),
    ...pessoa("Imóvel", { nome: p.imovel }),
  ];
  return quem.map((q) => (quem.filter((o) => o.papel === q.papel).length > 1 ? { ...q, varios: true } : q));
}

/** Com quem o dossiê novo começa: todos os inquilinos e fiadores ou, sem inquilino, os donos do imóvel. Os outros a equipe inclui se precisar */
export const partesDoDossie = (p: Partes, id: () => string): Parte[] =>
  quemTemCertidao(p)
    .filter((q) => (semInquilino(p) ? ["Proprietário", "Coproprietário"] : ["Inquilino", "Fiador"]).includes(q.papel))
    .map((q) => parteDoNegocio(q.papel, q, id()));

/** Têm "certidão" no nome, mas são documento da pessoa ou do imóvel: ficam em Documentos */
const NAO_E_DO_DOSSIE = /casamento|nascimento|obito|uniao estavel|estado civil|inventario|matricula|onus|construcao/;

/** O tipo da certidão pelo nome que deram ao arquivo; null quando não é certidão do dossiê */
export function certidaoPeloNome(nome: string, tipo: Parte["tipo"]): string | null {
  const n = semAcento(nome);
  if (!/certid|nada consta|debito inscrito/.test(n) || NAO_E_DO_DOSSIE.test(n)) return null;
  if (tipo === "IMOVEL") return /condomin/.test(n) ? "condominio" : /negativ|positiv|debito|tributo|iptu/.test(n) ? "municipal" : "outra";
  const pj = tipo === "PJ";
  // a da Justiça Federal pode ser cível e criminal: a palavra "criminal" sozinha é do TJGO
  if (/regional federal|justica federal|trf|crimi.*federal|federal.*crimi/.test(n)) return "jf_trf1";
  if (/crimi/.test(n)) return "tjgo_criminal";
  if (/acoes trabalhist|trt/.test(n)) return "trt18";
  if (/trabalhist|cndt/.test(n)) return "cndt";
  if (/civel|\bcivil\b/.test(n)) return pj ? "tjgo_civel_pj" : "tjgo_civel";
  if (/federa(l|is)|da uniao/.test(n)) return pj ? "cnd_federal_pj" : "cnd_federal";
  if (/inscrit|divida ativa|estadua(l|is)|sefaz/.test(n)) return "sefaz_go";
  if (/municipa(l|is)|iptu/.test(n)) return "municipal";
  if (/protest/.test(n)) return "protestos";
  if (/indisponib|cnib/.test(n)) return "cnib";
  return "outra";
}

const PAPEL: Record<string, string> = {
  inquilino: "Inquilino",
  outro_inquilino: "Inquilino",
  fiador: "Fiador",
  outro_fiador: "Fiador",
  proprietario: "Proprietário",
  coproprietario: "Coproprietário",
  imovel: "Imóvel",
};

/** De quem é o documento: o papel guardado nele ou, no que foi anexado sem dizer, o que o nome conta */
export function donoDoDocumento(d: Pick<Documento, "nome" | "papel">, quem: QuemTemCertidao[]): QuemTemCertidao {
  const n = semAcento(d.nome);
  const papel = PAPEL[d.papel ?? ""] ?? (/fiador/.test(n) ? "Fiador" : /proprietari|locador/.test(n) ? "Proprietário" : /imovel/.test(n) ? "Imóvel" : "Inquilino");
  // fiador que não está no cadastro do contrato entra sem nome, para alguém completar no dossiê
  return quem.find((q) => q.papel === papel && n.includes(semAcento(q.nome).trim())) ?? quem.find((q) => q.papel === papel) ?? { papel, nome: "" };
}

/** Sem CPF nem CNPJ no cadastro, o nome do arquivo às vezes diz que é empresa */
const tipoDaParte = (de: QuemTemCertidao, nome = ""): Parte["tipo"] =>
  de.papel === "Imóvel" ? "IMOVEL" : soDigitos(de.doc ?? "").length > 11 || (!soDigitos(de.doc ?? "") && /cnpj/i.test(nome)) ? "PJ" : "PF";

export interface Solta {
  doc: Documento;
  de: QuemTemCertidao;
}

/** As certidões deste contrato (ou card) que ainda estão entre os documentos */
export function certidoesSoltas(docs: Documento[], p: Partes): Solta[] {
  const quem = quemTemCertidao(p);
  return docs
    .filter((d) => d.tipo === "outro" && ((!!p.contratoId && d.contratoId === p.contratoId) || (!!p.contratacaoId && d.contratacaoId === p.contratacaoId)))
    .flatMap((doc) => {
      const de = donoDoDocumento(doc, quem);
      return certidaoPeloNome(doc.nome, tipoDaParte(de, doc.nome)) ? [{ doc, de }] : [];
    });
}

/** O dossiê deste contrato ou card: o mais novo, se houver mais de um */
export const dossieDe = (dossies: Dossie[], origemId: string) =>
  dossies.filter((d) => d.origem === "locacao" && d.origemId === origemId).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))[0] as Dossie | undefined;

const mesmoNome = (a: string, b: string) => semAcento(a).trim() === semAcento(b).trim();
/** A parte do dossiê desta pessoa. Com mais de uma no mesmo papel, só o nome diz qual é. */
const parteDe = (d: Dossie, de: QuemTemCertidao) => {
  const iguais = d.partes.filter((p) => p.papel === de.papel);
  return iguais.find((p) => mesmoNome(p.nome, de.nome)) ?? (de.papel === "Coproprietário" || de.varios ? undefined : iguais[0]);
};

/**
 * O dossiê ainda em rascunho segue as pessoas do contrato: quem entrou traz as certidões de uso comum,
 * quem saiu leva as suas, e quem só teve o nome ou o CPF corrigido mantém o que já foi escolhido. De
 * pessoa para empresa a lista é outra, então a escolha dela recomeça.
 */
export function acompanharPessoas(d: Dossie, pessoas: Parte[], id: () => string): Dossie {
  const livres = [...d.partes];
  const tirar = (serve: (x: Parte) => boolean) => {
    const i = livres.findIndex(serve);
    return i < 0 ? undefined : livres.splice(i, 1)[0];
  };
  const peloNome = pessoas.map((p) => tirar((x) => x.papel === p.papel && mesmoNome(x.nome, p.nome)));
  let recomeca = false;
  const pares = pessoas.map((p, i) => {
    const antes = peloNome[i] ?? tirar((x) => x.papel === p.papel);
    if (antes && antes.tipo === p.tipo) return { parte: { ...antes, nome: p.nome, doc: p.doc }, certidoes: d.certidoes.filter((c) => c.parteId === antes.id) };
    recomeca = true;
    return { parte: p, certidoes: certidoesPadrao(p.tipo).map((tipo): Certidao => ({ id: id(), parteId: p.id, tipo, status: "pendente" })) };
  });
  return { ...d, partes: pares.map((x) => x.parte), certidoes: pares.flatMap((x) => x.certidoes), ...(recomeca ? { selecao: {} } : {}) };
}

/**
 * Guarda o arquivo na certidão que estava a emitir ou, se ela já tem arquivo, numa nova. Entra sem
 * conferência: data, resultado e nome ainda precisam ser lidos por alguém. O nome dado ao arquivo
 * fica na observação.
 */
export function guardarCertidao(d: Dossie, nome: string, arquivos: Arquivo[], de: QuemTemCertidao, id: () => string): Dossie {
  const achada = parteDe(d, de);
  const nova: Parte = { ...parteDoNegocio(de.papel, de, id()), tipo: tipoDaParte(de, nome) };
  const parte = achada ?? nova;
  const tipo = certidaoPeloNome(nome, parte.tipo) ?? "outra";
  let certidoes = d.certidoes;
  for (const a of arquivos) {
    const cheia = { status: "emitida" as const, arquivo: a.chave, arquivoNome: a.nome, obs: nome.trim() };
    const aEmitir = certidoes.find((c) => c.parteId === parte.id && c.tipo === tipo && !c.arquivo && c.status !== "dispensada");
    certidoes = aEmitir
      ? certidoes.map((c) => (c.id === aEmitir.id ? { ...c, ...cheia, obs: [c.obs, cheia.obs].filter(Boolean).join(". ") } : c))
      : [...certidoes, { id: id(), parteId: parte.id, tipo, ...cheia } satisfies Certidao];
  }
  return { ...d, partes: achada ? d.partes : [...d.partes, nova], certidoes };
}

/**
 * O dossiê que recebe as certidões deste contrato ou card: o que já existe ou um novo, sem nada a
 * emitir (contrato assinado não volta a cobrar o que ninguém pediu).
 */
export function dossieQueRecebe(dossies: Dossie[], p: Partes, id: () => string, dia: Dia = hoje()): Dossie | undefined {
  const origemId = p.contratoId ?? p.contratacaoId;
  if (!origemId) return undefined;
  return dossieDe(dossies, origemId) ?? montarDossie({ titulo: tituloDoDossie(p), origem: "locacao", origemId, partes: [] }, id, dia);
}
export const tituloDoDossie = (p: Pick<Partes, "codigo" | "inquilino" | "imovel">) => `Locação${p.codigo ? ` ${p.codigo}` : ""}: ${p.inquilino.nome || p.imovel}`;

/** Leva as certidões soltas ao dossiê e diz quais documentos saem da lista. Nenhum arquivo é apagado. */
export function levarAoDossie(soltas: Solta[], dossie: Dossie, id: () => string): { dossie: Dossie; sairam: Documento[] } {
  let d = dossie;
  // a primeira que chegou ocupa a certidão que estava a emitir
  const ordem = [...soltas].sort((a, b) => a.doc.criadoEm.localeCompare(b.doc.criadoEm));
  for (const { doc, de } of ordem) d = guardarCertidao(d, [doc.nome, doc.arquivo.obs, doc.obs].filter(Boolean).join(". "), arquivosDe(doc.arquivo), de, id);
  return { dossie: d, sairam: ordem.map((x) => x.doc) };
}
