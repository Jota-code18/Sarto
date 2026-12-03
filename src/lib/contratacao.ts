import { semAcento } from "./formato";
import type { Checklist, ColunaQuadro, ContratacaoLocacao, Feito, Parecer } from "./tipos";

/**
 * Funil de contrato de locação (issue #78): da proposta fechada à entrega das chaves. Cada
 * coluna tem os itens dela dentro do card. O card anda livre, mas a finalização só aparece a
 * partir da coluna de assinatura, e as chaves só saem com contrato e vistoria assinados.
 */
export interface EtapaContrato {
  id: string;
  nome: string;
  /** prazo da coluna em horas, contado da entrada do card nela */
  prazo?: "analise";
  itens: { id: string; nome: string }[];
}

const ASSINANTES_VISTORIA = ["Sarto", "Igor", "Verônica", "Inquilino", "Vistoriador", "Proprietário"];
const idAssinante = (n: string) => `vist_${semAcento(n)}`;

export const ETAPAS_CONTRATO: EtapaContrato[] = [
  { id: "proposta", nome: "Proposta fechada", itens: [{ id: "proposta", nome: "Proposta aceita pelo proprietário" }] },
  { id: "documentacao", nome: "Solicitando documentação", itens: [{ id: "pedido", nome: "Pedido de documentos enviado ao inquilino" }] },
  {
    id: "completa",
    nome: "Documentação completa",
    itens: [
      { id: "docs_inquilino", nome: "Documentos do inquilino recebidos" },
      { id: "docs_garantia", nome: "Documentos da garantia recebidos" },
      { id: "docs_imovel", nome: "Documentos do proprietário e do imóvel" },
      { id: "certidoes", nome: "Certidões e consultas em dia" },
    ],
  },
  { id: "drive", nome: "Documentação no Drive para análise jurídica", itens: [{ id: "drive", nome: "Pasta do Drive ligada ao card" }] },
  { id: "analise", nome: "Análise jurídica (24h)", prazo: "analise", itens: [{ id: "parecer", nome: "Documentação aceita pelo jurídico" }] },
  { id: "confeccao", nome: "Contrato em confecção jurídica (24h)", prazo: "analise", itens: [{ id: "minuta", nome: "Contrato redigido pelo jurídico" }] },
  { id: "conferencia", nome: "Contrato em conferência final", itens: [{ id: "conferido", nome: "Valores, datas, partes e garantia conferidos" }] },
  {
    id: "assinatura",
    nome: "Contrato enviado para assinatura",
    itens: [
      { id: "enviado", nome: "Contrato enviado para assinatura" },
      { id: "assinado", nome: "Contrato assinado por todos" },
    ],
  },
  {
    id: "vistoria",
    nome: "Em processo de vistoria",
    itens: [
      { id: "vistoria_agendada", nome: "Vistoria agendada" },
      { id: "vistoria_feita", nome: "Vistoria feita e laudo pronto" },
    ],
  },
  {
    id: "vistoria_assinatura",
    nome: "Vistoria enviada para assinatura",
    itens: ASSINANTES_VISTORIA.map((n) => ({ id: idAssinante(n), nome: `Vistoria assinada: ${n}` })),
  },
  { id: "garantia", nome: "Garantia formalizada", itens: [{ id: "garantia", nome: "Garantia formalizada" }] },
  { id: "chaves", nome: "Termo de entrega de chaves", itens: [{ id: "chaves", nome: "Termo de entrega de chaves assinado na entrega" }] },
];

/** Até aqui tudo precisa estar pronto para virar contrato; o resto vai para o checklist do contrato */
export const COLUNA_ASSINATURA = "assinatura";
const ATE_ASSINATURA = ETAPAS_CONTRATO.slice(0, ETAPAS_CONTRATO.findIndex((e) => e.id === COLUNA_ASSINATURA) + 1);
const ITENS_VISTORIA = ETAPAS_CONTRATO.filter((e) => e.id === "vistoria" || e.id === "vistoria_assinatura").flatMap((e) => e.itens.map((i) => i.id));

export const parecerAtual = (c: Pick<ContratacaoLocacao, "pareceres">): Parecer | undefined => c.pareceres?.[c.pareceres.length - 1];

/** Link vindo de fora só vira href se for https */
export const driveValido = (t: string) => /^https:\/\/[^\s]+$/i.test((t ?? "").trim());

/** O checklist com o que o painel marca sozinho: Drive ligado e parecer aceito */
export function checklistDoCard(c: ContratacaoLocacao): Checklist {
  const n: Checklist = { ...c.checklist };
  delete n.drive;
  delete n.parecer;
  const p = parecerAtual(c);
  if (driveValido(c.drive) && c.driveEm) n.drive = c.driveEm;
  if (p?.aceita) n.parecer = { por: p.por, em: p.em };
  return n;
}

const vistoriaAssinada = (check: Checklist) => ITENS_VISTORIA.every((i) => !!check[i]);
/** Chaves só com contrato assinado e vistoria assinada por todos */
export const chavesLiberadas = (check: Checklist) => !!check.assinado && vistoriaAssinada(check);

/** O que falta para virar contrato: as partes, o valor e tudo até a assinatura */
export function faltaParaContrato(c: ContratacaoLocacao, check: Checklist = checklistDoCard(c)): string[] {
  const f: string[] = [];
  if (!c.inquilino.nome.trim()) f.push("Nome do inquilino");
  if (!c.proprietario.nome.trim()) f.push("Nome do proprietário");
  if (!(c.aluguel > 0)) f.push("Valor do aluguel");
  for (const e of ATE_ASSINATURA) for (const i of e.itens) if (!check[i.id]) f.push(i.nome);
  return f;
}

/** O botão de virar contrato aparece da coluna de assinatura em diante */
export function podeFinalizar(colunas: ColunaQuadro[], atual: string | undefined, falta: string[]) {
  const i = colunas.findIndex((c) => c.id === atual);
  const marco = colunas.findIndex((c) => c.id === COLUNA_ASSINATURA);
  const mostra = i >= 0 && (marco >= 0 ? i >= marco : i === colunas.length - 1);
  return { mostra, pode: mostra && falta.length === 0 };
}

/** Horas que o card passou do prazo da coluna; null se a coluna não tem prazo ou está no prazo */
export function atraso(c: Pick<ContratacaoLocacao, "coluna" | "entrouEm">, prazoHoras: number, agora = Date.now()): number | null {
  if (ETAPAS_CONTRATO.find((e) => e.id === c.coluna)?.prazo !== "analise") return null;
  const h = Math.floor((agora - new Date(c.entrouEm).getTime()) / 36e5) - prazoHoras;
  return Number.isFinite(h) && h >= 0 ? h : null;
}

/** Parecer do jurídico: recusar exige dizer o que precisa ser feito */
export function darParecer(c: ContratacaoLocacao, aceita: boolean, obs: string, quem: Feito): ContratacaoLocacao | null {
  const texto = obs.trim();
  if (!aceita && !texto) return null;
  return { ...c, pareceres: [...(c.pareceres ?? []), { ...quem, aceita, obs: texto }] };
}

/**
 * Checklist do contrato a partir do card: documentação já veio completa; vistoria, garantia e
 * chaves entram marcadas só se foram feitas no funil. O que faltar fica para o contrato.
 */
export function checklistDoContrato(c: ContratacaoLocacao, quem: Feito): Checklist {
  const check = checklistDoCard(c);
  const n: Checklist = { documentos: check.docs_inquilino ?? quem };
  if (vistoriaAssinada(check)) n.vistoria = check.vistoria_feita ?? quem;
  if (check.garantia) n.garantia = check.garantia;
  if (check.chaves && chavesLiberadas(check)) n.chaves = check.chaves;
  return n;
}
