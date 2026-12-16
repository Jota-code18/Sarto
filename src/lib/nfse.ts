import type { ContaPagar, NotaFiscal, PessoaSarto, Regras } from "./tipos";

/**
 * NFS-e pelo padrão nacional (Sefin Nacional), obrigatório para o Simples em Anápolis. Aqui ficam só
 * as regras: o que entra na nota, o XML da DPS e a leitura da resposta. Assinar e enviar com o
 * certificado é do servidor (`nfseNacional.ts`).
 */
const ANAPOLIS = "5201108";
const NS = "http://www.sped.fazenda.gov.br/nfse";
const DS = "http://www.w3.org/2000/09/xmldsig#";
const C14N = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
const SERIE = "1";

export type Ambiente = "producao" | "teste";
export type RegimeNfse = "me_epp" | "mei" | "nao_optante";
export const REGIMES: { id: RegimeNfse; nome: string }[] = [
  { id: "me_epp", nome: "Simples Nacional, ME ou EPP" },
  { id: "mei", nome: "MEI" },
  { id: "nao_optante", nome: "Fora do Simples" },
];

/** Tudo o que a DPS precisa, já conferido */
export interface DadosNota {
  ambiente: Ambiente;
  cnpj: string;
  inscricaoMunicipal: string;
  regime: RegimeNfse;
  numero: number;
  /** data e hora de emissão, com o fuso de Brasília */
  emissao: string;
  competencia: string;
  tomador: { doc: string; nome: string; email: string };
  codigo: string;
  descricao: string;
  valor: number;
  /** o tomador retém o ISS: a nota leva a alíquota e sai com o valor líquido */
  issRetido: boolean;
  aliquota?: number;
}

const soNumeros = (s: string) => s.replace(/\D/g, "");

/** Identificador da DPS: município (7), tipo de inscrição (1), CNPJ ou CPF (14), série (5) e número (15) */
export function idDps(cnpj: string, numero: number, serie = SERIE): string {
  const doc = soNumeros(cnpj);
  return `DPS${ANAPOLIS}${doc.length === 11 ? 1 : 2}${doc.padStart(14, "0")}${serie.padStart(5, "0")}${String(numero).padStart(15, "0")}`;
}

/** Texto do XML escapado como o C14N escreve: assim o que se assina é o que se envia */
const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r/g, "&#xD;")
    // caractere de controle e espaço duplo não passam no leiaute: tudo vira um espaço só
    .replace(/[^\P{Cc}]|\s+/gu, " ")
    .replace(/ {2,}/g, " ")
    .trim();
const tag = (nome: string, valor: string) => `<${nome}>${esc(valor)}</${nome}>`;

/** Código de tributação nacional: 6 dígitos (item, subitem e desdobro), com ou sem pontos */
const codigoValido = (c: string) => /^\d{6}$/.test(soNumeros(c));

function regTrib(r: RegimeNfse): string {
  if (r === "me_epp") return "<regTrib><opSimpNac>3</opSimpNac><regApTribSN>1</regApTribSN><regEspTrib>0</regEspTrib></regTrib>";
  if (r === "mei") return "<regTrib><opSimpNac>2</opSimpNac><regEspTrib>0</regEspTrib></regTrib>";
  return "<regTrib><opSimpNac>1</opSimpNac><regEspTrib>0</regEspTrib></regTrib>";
}

/**
 * O infDPS na forma canônica (C14N): é sobre ele que se calcula o resumo da assinatura. Dentro da
 * DPS o elemento herda o namespace; sozinho, o C14N o escreve no próprio elemento.
 */
export function infDps(d: DadosNota): { id: string; canonico: string; corpo: string } {
  const id = idDps(d.cnpj, d.numero);
  const toma = soNumeros(d.tomador.doc);
  const corpo = [
    tag("tpAmb", d.ambiente === "producao" ? "1" : "2"),
    tag("dhEmi", d.emissao),
    tag("verAplic", "PainelSarto1"),
    tag("serie", SERIE),
    tag("nDPS", String(d.numero)),
    tag("dCompet", d.competencia),
    tag("tpEmit", "1"),
    tag("cLocEmi", ANAPOLIS),
    `<prest>${tag("CNPJ", soNumeros(d.cnpj))}${d.inscricaoMunicipal.trim() ? tag("IM", soNumeros(d.inscricaoMunicipal)) : ""}${regTrib(d.regime)}</prest>`,
    `<toma>${tag(toma.length === 11 ? "CPF" : "CNPJ", toma)}${tag("xNome", d.tomador.nome.slice(0, 300))}${
      d.tomador.email.includes("@") ? tag("email", d.tomador.email.trim().slice(0, 80)) : ""
    }</toma>`,
    `<serv><locPrest>${tag("cLocPrestacao", ANAPOLIS)}</locPrest><cServ>${tag("cTribNac", soNumeros(d.codigo))}${tag("xDescServ", d.descricao.slice(0, 2000))}</cServ></serv>`,
    `<valores><vServPrest>${tag("vServ", d.valor.toFixed(2))}</vServPrest><trib><tribMun><tribISSQN>1</tribISSQN>${d.issRetido && d.aliquota ? `${tag("pAliq", d.aliquota.toFixed(2))}<tpRetISSQN>2</tpRetISSQN>` : "<tpRetISSQN>1</tpRetISSQN>"}</tribMun><totTrib><indTotTrib>0</indTotTrib></totTrib></trib></valores>`,
  ].join("");
  return { id, corpo, canonico: `<infDPS xmlns="${NS}" Id="${id}">${corpo}</infDPS>` };
}

/** O SignedInfo canônico, que é o que a chave privada assina */
export function signedInfo(id: string, resumo: string): string {
  return (
    `<SignedInfo xmlns="${DS}"><CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod>` +
    `<SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"></SignatureMethod><Reference URI="#${id}"><Transforms>` +
    `<Transform Algorithm="${DS}enveloped-signature"></Transform><Transform Algorithm="${C14N}"></Transform></Transforms>` +
    `<DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></DigestMethod><DigestValue>${resumo}</DigestValue></Reference></SignedInfo>`
  );
}

/** A DPS inteira, com a assinatura depois do infDPS */
export function dpsAssinada(inf: { id: string; corpo: string }, signedInfoCanonico: string, assinatura: string, certificadoB64: string): string {
  const si = signedInfoCanonico.replace(` xmlns="${DS}"`, "");
  return (
    `<?xml version="1.0" encoding="UTF-8"?><DPS xmlns="${NS}" versao="1.00"><infDPS Id="${inf.id}">${inf.corpo}</infDPS>` +
    `<Signature xmlns="${DS}">${si}<SignatureValue>${assinatura}</SignatureValue>` +
    `<KeyInfo><X509Data><X509Certificate>${certificadoB64}</X509Certificate></X509Data></KeyInfo></Signature></DPS>`
  );
}

/** O que falta nas Configurações para emitir */
export function faltaConfigurar(r: Regras): string[] {
  const falta: string[] = [];
  if (!r.nfseRegime) falta.push("o regime tributário");
  if (!codigoValido(r.nfseCodigoLocacao ?? "") && !codigoValido(r.nfseCodigoVenda ?? "")) falta.push("o código do serviço");
  return falta;
}

const SECAO_CODIGO = { locacao: "nfseCodigoLocacao", vendas: "nfseCodigoVenda" } as const;

/** Sem escolha na tela, empresa retém o ISS e pessoa física não */
export const retemPorPadrao = (doc: string) => soNumeros(doc).length === 14;

/**
 * Confere a receita e monta o que vai na nota: quem paga, o serviço e o valor, que é o da conta
 * gravada no banco (o navegador não manda valor). A alíquota do ISS retido vem das Configurações.
 */
export function notaDaConta(
  conta: ContaPagar,
  pessoa: PessoaSarto | undefined,
  r: Regras,
  issRetido?: boolean,
): { erro: string } | Pick<DadosNota, "tomador" | "codigo" | "descricao" | "valor" | "competencia" | "issRetido" | "aliquota"> {
  if (conta.tipo !== "receber") return { erro: "Nota só sai de uma receita." };
  if (!(conta.valor > 0)) return { erro: "A receita está sem valor." };
  const falta = faltaConfigurar(r);
  if (falta.length) return { erro: `Falta em Configurações, Nota fiscal: ${falta.join(" e ")}.` };
  const secao = conta.secao === "locacao" || conta.secao === "vendas" ? conta.secao : null;
  if (!secao) return { erro: "Nota só para receita de Locação ou de Vendas." };
  const codigo = r[SECAO_CODIGO[secao]] ?? "";
  if (!codigoValido(codigo)) return { erro: `Falta em Configurações, Nota fiscal: o código do serviço de ${secao === "locacao" ? "Locação" : "Vendas"}.` };
  const nome = (pessoa?.nome || conta.fornecedor).trim();
  const doc = soNumeros(pessoa?.doc || conta.doc || "");
  if (!nome) return { erro: "Diga quem paga esta receita." };
  if (doc.length !== 11 && doc.length !== 14) return { erro: "Falta o CPF ou CNPJ de quem paga." };
  const retido = issRetido ?? retemPorPadrao(doc);
  const aliquota = Number(r.nfseAliquota) || 0;
  if (retido && !(aliquota > 0 && aliquota <= 5)) return { erro: "Falta em Configurações, Nota fiscal: a alíquota do ISS, para o tomador reter." };
  const descricao = [conta.categoria, conta.descricao].filter((x) => x?.trim()).join(" · ") || "Serviço";
  const competencia = /^\d{4}-\d{2}$/.test(conta.competencia ?? "") ? `${conta.competencia}-01` : (conta.pagoEm ?? conta.vencimento);
  return {
    tomador: { doc, nome, email: pessoa?.email ?? "" },
    codigo,
    descricao,
    valor: Math.round(conta.valor * 100) / 100,
    competencia,
    issRetido: retido,
    ...(retido ? { aliquota } : {}),
  };
}

/** O próximo número da DPS no ambiente: o maior usado mais um */
export function proximoNumero(notas: Pick<NotaFiscal, "numero" | "ambiente">[], ambiente: Ambiente): number {
  return Math.max(0, ...notas.filter((n) => n.ambiente === ambiente).map((n) => n.numero)) + 1;
}

/** Resposta da Sefin Nacional: a chave da nota ou as mensagens de recusa, sem repassar nada a mais */
export function lerResposta(j: unknown): { chave: string; xmlB64?: string } | { erros: string[] } {
  const o = (j ?? {}) as Record<string, unknown>;
  if (typeof o.chaveAcesso === "string" && /^\d{50}$/.test(o.chaveAcesso)) {
    return { chave: o.chaveAcesso, ...(typeof o.nfseXmlGZipB64 === "string" ? { xmlB64: o.nfseXmlGZipB64 } : {}) };
  }
  const lista = Array.isArray(o.erros) ? o.erros : Array.isArray(o.Erros) ? o.Erros : [];
  const erros = lista
    .map((e) => {
      const x = (e ?? {}) as Record<string, unknown>;
      const cod = x.Codigo ?? x.codigo;
      const txt = x.Descricao ?? x.descricao;
      const extra = x.Complemento ?? x.complemento;
      return [cod, txt, extra].filter((v) => typeof v === "string" && v.trim()).join(" · ");
    })
    .filter(Boolean)
    .map((s) => s.slice(0, 300));
  return { erros: erros.length ? erros.slice(0, 5) : ["A Sefin Nacional recusou a nota sem dizer o motivo."] };
}
