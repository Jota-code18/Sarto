import { arquivosDe } from "./anexos";
import { formatarLinha } from "./boleto";
import { br, brComp, competencia, type Dia, diasEntre, hoje, maisComp } from "./datas";
import { dividir } from "./donos";
import { arred, brl } from "./formato";
import { emFrase, fiadoresDe } from "./partes";
import type { Cobranca, ContaDetalhe, ContaInquilino, ContaPagar, ContaTipo, Contrato, ModoEncargos, ParteRepasse, Regras, Repasse, TipoGarantia } from "./tipos";

/**
 * Encargos do imóvel: IPTU, condomínio, água e energia, mês a mês. Conta que o inquilino não paga vira
 * dívida do imóvel (IPTU e condomínio) ou corte; por isso cada uma tem valor, vencimento e comprovante.
 */
export const CONTAS: { id: ContaTipo; nome: string }[] = [
  { id: "iptu", nome: "IPTU" },
  { id: "condominio", nome: "Condomínio" },
  { id: "agua", nome: "Água" },
  { id: "energia", nome: "Energia" },
];
export const nomeConta = (t: ContaTipo) => CONTAS.find((c) => c.id === t)?.nome ?? t;
/** no meio da frase: "conta de água", mas a sigla continua maiúscula */
export const nomeNaFrase = (t: ContaTipo) => (t === "iptu" ? "IPTU" : nomeConta(t).toLowerCase());

/** Um registro por contrato e mês: gravar de novo pelo mesmo id não duplica */
const idDaConta = (contratoId: string, comp: string) => `${contratoId}-${comp}`;
export const contaDoMes = (contratoId: string, comp: string, contas: ContaInquilino[]): ContaInquilino =>
  contas.find((x) => x.contratoId === contratoId && x.comp === comp) ?? { id: idDaConta(contratoId, comp), contratoId, comp, itens: {} };

type ComEncargos = Pick<Contrato, "encargos" | "encargosNoBoleto">;
/** Contrato antigo só tinha "no boleto: sim ou não" */
export const modoEncargos = (k: ComEncargos): ModoEncargos => k.encargos ?? (k.encargosNoBoleto ? "no_boleto" : "separados");

/** O imóvel tem esta conta? O que foi marcado no contrato vale mais; casa sem valor de condomínio não tem condomínio */
export function temConta(k: Contrato, tipo: ContaTipo) {
  const dito = k.contas?.[tipo];
  if (dito !== undefined) return dito;
  return tipo !== "condominio" || k.condominio > 0 || !!k.codigos?.administradora;
}

export type QuemPaga = "sarto" | "inquilino" | "proprietario";
export const NOME_DE_QUEM_PAGA: Record<QuemPaga, string> = { sarto: "a Sarto", inquilino: "o inquilino", proprietario: "o proprietário" };
/** O imóvel está vago: ainda sem inquilino, ou num mês antes de o contrato começar */
const vago = (k: Pick<Contrato, "modalidade" | "inicio">, comp?: string) => k.modalidade === "sem_inquilino" || (!!comp && !!k.inicio && comp < competencia(k.inicio));
/** Condomínio e IPTU somados ao boleto ou inclusos no aluguel quem paga é a Sarto; o resto é do inquilino. Imóvel vago: tudo é do proprietário. */
export const quemPaga = (k: ComEncargos & Pick<Contrato, "modalidade" | "inicio">, tipo: ContaTipo, comp?: string): QuemPaga =>
  vago(k, comp) ? "proprietario" : (tipo === "iptu" || tipo === "condominio") && modoEncargos(k) !== "separados" ? "sarto" : "inquilino";

export type SituacaoEncargo = "paga" | "atrasada" | "a_vencer" | "pedida" | "sem" | "nao_tem";
export interface Encargo {
  k: Contrato;
  tipo: ContaTipo;
  comp: string;
  sit: SituacaoEncargo;
  quem: QuemPaga;
  det: ContaDetalhe;
  /** dias depois do vencimento, quando em atraso com data */
  dias: number;
  /** IPTU pago em cota única neste mês do mesmo ano */
  cotaUnica?: string;
}

/** Situação de uma conta pelo que foi registrado: o vencimento que passa sem pagamento vira atraso sozinho */
function situacaoDaConta(ci: Pick<ContaInquilino, "itens" | "detalhes">, tipo: ContaTipo, ref: Dia = hoje()): Exclude<SituacaoEncargo, "nao_tem"> {
  const it = ci.itens[tipo];
  const d = ci.detalhes?.[tipo];
  if (it === "ok" || d?.pagoEm) return "paga";
  if (it === "atrasada" || (d?.vencimento && d.vencimento < ref)) return "atrasada";
  if (d?.vencimento || d?.valor || d?.linha || arquivosDe(d?.boleto).length) return "a_vencer";
  return it === "pendente" ? "pedida" : "sem";
}

export function encargo(k: Contrato, tipo: ContaTipo, comp: string, contas: ContaInquilino[], ref: Dia = hoje()): Encargo {
  const ci = contaDoMes(k.id, comp, contas);
  const det = ci.detalhes?.[tipo] ?? {};
  const base = { k, tipo, comp, quem: quemPaga(k, tipo, comp), det, dias: 0 };
  const sit = situacaoDaConta(ci, tipo, ref);
  if (sit === "sem" || sit === "pedida") {
    const unica = tipo === "iptu" && contas.find((x) => x.contratoId === k.id && x.comp.slice(0, 4) === comp.slice(0, 4) && x.detalhes?.iptu?.anual && x.detalhes.iptu.pagoEm);
    if (unica) return { ...base, sit: "paga", cotaUnica: unica.comp };
    if (!temConta(k, tipo)) return { ...base, sit: "nao_tem" };
  }
  return { ...base, sit, dias: sit === "atrasada" && det.vencimento ? diasEntre(det.vencimento, ref) : 0 };
}

export const encargosDoMes = (k: Contrato, comp: string, contas: ContaInquilino[], ref: Dia = hoje()) => CONTAS.map((c) => encargo(k, c.id, comp, contas, ref));

/** Contas em atraso de todos os meses, da mais antiga */
export function emAtraso(contratos: Contrato[], contas: ContaInquilino[], ref: Dia = hoje()): Encargo[] {
  const porId = new Map(contratos.map((k) => [k.id, k]));
  return contas
    .flatMap((ci) => {
      const k = porId.get(ci.contratoId);
      return k ? encargosDoMes(k, ci.comp, contas, ref).filter((e) => e.sit === "atrasada") : [];
    })
    .sort((a, b) => (a.det.vencimento ?? `${a.comp}-99`).localeCompare(b.det.vencimento ?? `${b.comp}-99`));
}

/** Das contas registradas em cada mês, quantas atrasaram (pagas depois do vencimento ou ainda em aberto) */
export function historicoDeAtraso(contratos: Contrato[], contas: ContaInquilino[], comp: string, meses: number, ref: Dia = hoje()) {
  return Array.from({ length: meses }, (_, i) => maisComp(comp, i - meses + 1)).map((c) => {
    const es = contratos.flatMap((k) => encargosDoMes(k, c, contas, ref)).filter((e) => (e.sit === "paga" && !e.cotaUnica) || e.sit === "atrasada" || e.sit === "a_vencer");
    const atrasou = es.filter((e) => e.sit === "atrasada" || (e.det.pagoEm && e.det.vencimento && e.det.pagoEm > e.det.vencimento)).length;
    return { comp: c, total: es.length, atrasou, pct: es.length ? Math.round((atrasou / es.length) * 100) : 0 };
  });
}

const limpo = (d: ContaDetalhe): ContaDetalhe =>
  Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined && v !== "" && v !== 0 && v !== false && v !== null)) as ContaDetalhe;

/** Grava uma conta no mês, com a marca antiga (paga, pedida) sempre de acordo com o que foi preenchido */
export function comDetalhe(ci: ContaInquilino, tipo: ContaTipo, d: ContaDetalhe): ContaInquilino {
  const det = limpo(d);
  const itens = { ...ci.itens };
  if (det.pagoEm) itens[tipo] = "ok";
  else if (itens[tipo] !== "pendente") delete itens[tipo];
  const detalhes = { ...ci.detalhes, [tipo]: det };
  if (!Object.keys(det).length) delete detalhes[tipo];
  return { ...ci, itens, detalhes };
}

/** Quem manda os comprovantes do mês: o inquilino ou, no imóvel vago, o proprietário */
export const quemManda = (k: Contrato, comp?: string) => (vago(k, comp) ? k.proprietario : k.inquilino);

/** Marca o mês como pedido a quem paga: só o que é dele e ainda não apareceu */
export function comPedido(k: Contrato, comp: string, contas: ContaInquilino[], dia: Dia): ContaInquilino {
  const ci = contaDoMes(k.id, comp, contas);
  const itens = { ...ci.itens };
  for (const e of encargosDoMes(k, comp, contas, dia)) if (e.sit === "sem" && e.quem !== "sarto") itens[e.tipo] = "pendente";
  return { ...ci, itens, pedidoEm: dia };
}

const lista = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}` : (xs[0] ?? ""));
/** O que falta o inquilino (ou o proprietário, sem inquilino) mandar no mês; vazio quando não falta nada */
export const aPedir = (es: Encargo[]) => es.filter((e) => e.quem !== "sarto" && e.sit !== "paga" && e.sit !== "nao_tem");

export function textoPedido(k: Contrato, es: Encargo[]) {
  const nome = quemManda(k, es[0]?.comp).nome.split(" ")[0];
  const comp = es[0] ? brComp(es[0].comp) : "";
  const atrasadas = es.filter((e) => e.sit === "atrasada");
  const aviso = atrasadas.length
    ? ` ${atrasadas.length > 1 ? "Estão em atraso" : "Está em atraso"}: ${lista(atrasadas.map((e) => `${nomeNaFrase(e.tipo)}${e.det.valor ? ` de ${brl(e.det.valor)}` : ""}${e.det.vencimento ? `, vencida em ${br(e.det.vencimento)}` : ""}`))}.`
    : "";
  return `Olá, ${nome}. Aqui é da locação da Sarto, sobre o imóvel ${k.imovel}.${aviso} Pode me enviar os comprovantes de ${comp}: ${lista(es.map((e) => nomeNaFrase(e.tipo)))}? Pode ser foto ou PDF.`;
}

// ---- dinheiro: o valor real no boleto e no repasse ----

/** Condomínio do mês: o da conta registrada ou, sem ela, o valor do contrato */
export function condominioDoMes(k: Pick<Contrato, "condominio">, ci?: Pick<ContaInquilino, "detalhes">) {
  const d = ci?.detalhes?.condominio;
  const total = arred(d?.valor ?? k.condominio);
  const doDono = Math.min(total, Math.max(0, arred(d?.doDono ?? 0)));
  return { total, doDono, doInquilino: arred(total - doDono), real: d?.valor !== undefined };
}

type ComValores = ComEncargos & Pick<Contrato, "condominio" | "iptuMensal">;
/** O que soma ao aluguel no boleto do inquilino: o condomínio real, sem a parte do proprietário, e o IPTU combinado */
export const encargosNoBoletoDoMes = (k: ComValores, ci?: ContaInquilino) => (modoEncargos(k) === "no_boleto" ? arred(condominioDoMes(k, ci).doInquilino + k.iptuMensal) : 0);
/** O que sai do repasse quando o aluguel já inclui os encargos: a Sarto paga a conta inteira pelo proprietário */
export const encargosInclusosDoMes = (k: ComValores, ci?: ContaInquilino) => (modoEncargos(k) === "inclusos" ? arred(condominioDoMes(k, ci).total + k.iptuMensal) : 0);

/** Com o condomínio no boleto, a parte do proprietário a Sarto paga e desconta do repasse dele */
export function descontoDoDono(k: ComValores, ci?: ContaInquilino): { valor: number; motivo: string } {
  const valor = modoEncargos(k) === "no_boleto" ? condominioDoMes(k, ci).doDono : 0;
  return { valor, motivo: valor ? "Condomínio: parte do proprietário (obra, fundo de reserva)" : "" };
}

/** Cobrança do mês já gerada, ainda não paga e com encargos diferentes da conta real */
export function cobrancaDesatualizada(k: Contrato, ci: ContaInquilino, cobrancas: Cobranca[]): { cobranca: Cobranca; encargos: number } | null {
  if (modoEncargos(k) !== "no_boleto") return null;
  const cobranca = cobrancas.find((c) => c.contratoId === k.id && c.comp === ci.comp && !c.pagoEm && !c.cancelada);
  const encargos = encargosNoBoletoDoMes(k, ci);
  return cobranca && arred(cobranca.encargos) !== encargos ? { cobranca, encargos } : null;
}

const redividir = (ps: ParteRepasse[], liquido: number): ParteRepasse[] => {
  const valores = dividir(
    Math.max(0, liquido),
    ps.map((p) => p.valor),
  );
  return ps.map((p, i) => ({ ...p, valor: valores[i] }));
};

/**
 * Repasse já calculado com o valor antigo. Enquanto espera aprovação, dá para corrigir; depois de
 * aprovado ou pago ele não muda: a diferença se acerta no próximo.
 */
export function repasseDesatualizado(
  k: ComValores & Pick<Contrato, "id">,
  ci: ContaInquilino,
  repasses: Repasse[],
): { repasse: Repasse; muda?: Partial<Repasse>; diferenca: number } | null {
  const r = repasses.find((x) => x.contratoId === k.id && x.comp === ci.comp);
  if (!r) return null;
  const inclusos = Math.min(r.bruto, encargosInclusosDoMes(k, ci));
  const dono = descontoDoDono(k, ci);
  const novoDesconto = dono.valor > 0 && !r.descontoMotivo.includes(dono.motivo) ? dono.valor : 0;
  const diferenca = arred(inclusos - (r.encargos ?? 0) + novoDesconto);
  if (!diferenca) return null;
  if (r.status !== "calculado") return { repasse: r, diferenca };
  return {
    repasse: r,
    diferenca,
    muda: {
      liquido: arred(r.liquido - diferenca),
      // dividido entre donos: cada parte acompanha, na mesma proporção
      ...(r.partes ? { partes: redividir(r.partes, arred(r.liquido - diferenca)) } : {}),
      ...(inclusos ? { encargos: inclusos } : {}),
      ...(novoDesconto ? { descontos: arred(r.descontos + novoDesconto), descontoMotivo: [r.descontoMotivo, dono.motivo].filter(Boolean).join(" · ") } : {}),
    },
  };
}

// ---- contas a pagar: o que a Sarto paga pelo imóvel ----

export const idNoFinanceiro = (contratoId: string, comp: string, tipo: ContaTipo) => `enc-${contratoId}-${comp}-${tipo}`;

/** A conta do imóvel como conta a pagar do financeiro; reenviar troca os dados, não cria outra */
export function paraContasPagar(e: Encargo): ContaPagar | null {
  if (e.quem !== "sarto" || !e.det.valor || !e.det.vencimento) return null;
  return {
    id: idNoFinanceiro(e.k.id, e.comp, e.tipo),
    fornecedor: e.tipo === "iptu" ? "Prefeitura" : e.k.codigos?.administradora || "Condomínio",
    categoria: nomeConta(e.tipo),
    descricao: `${nomeConta(e.tipo)} de ${brComp(e.comp)}, ${e.k.imovel}`,
    valor: arred(e.det.valor),
    vencimento: e.det.vencimento,
    recorrente: false,
    tipo: "pagar",
    secao: "locacao",
    contratoId: e.k.id,
    competencia: e.comp,
    forma: "Boleto",
    ...(e.det.linha ? { obs: `Linha digitável: ${formatarLinha(e.det.linha)}` } : {}),
  };
}

/**
 * O que gravar no financeiro: conta nova ou a que já está lá com o valor e o vencimento de agora.
 * Mudou o valor, a aprovação cai e é pedida de novo; conta paga não muda.
 */
export function atualizarNoFinanceiro(nova: ContaPagar, la?: ContaPagar): ContaPagar | null {
  if (!la) return nova;
  if (la.pagoEm || (la.valor === nova.valor && la.vencimento === nova.vencimento && la.obs === nova.obs)) return null;
  const { aprovada, ...resto } = la;
  return { ...resto, ...(aprovada && la.valor === nova.valor ? { aprovada } : {}), valor: nova.valor, vencimento: nova.vencimento, ...(nova.obs ? { obs: nova.obs } : {}) };
}

/** Contas do imóvel que mudaram quando o financeiro pagou (ou desfez o pagamento): devolve só os meses a gravar */
export function encargosDoFinanceiro(pagas: Pick<ContaPagar, "id" | "contratoId" | "competencia" | "pagoEm">[], contas: ContaInquilino[]): ContaInquilino[] {
  const mudou = new Map<string, ContaInquilino>();
  for (const c of pagas) {
    if (!c.id.startsWith("enc-") || !c.contratoId || !c.competencia) continue;
    const tipo = CONTAS.find((t) => c.id === idNoFinanceiro(c.contratoId as string, c.competencia as string, t.id))?.id;
    const ci = mudou.get(idDaConta(c.contratoId, c.competencia)) ?? contas.find((x) => x.contratoId === c.contratoId && x.comp === c.competencia);
    if (!tipo || !ci || ci.detalhes?.[tipo]?.pagoEm === c.pagoEm) continue;
    mudou.set(idDaConta(c.contratoId, c.competencia), comDetalhe(ci, tipo, { ...ci.detalhes?.[tipo], pagoEm: c.pagoEm }));
  }
  return [...mudou.values()];
}

// ---- garantia ----

const QUEM_ACIONAR: Partial<Record<TipoGarantia, string>> = { seguro_fianca: "a seguradora", fianca_empresa: "a empresa da fiança", titulo: "a empresa do título" };

/** Conta em atraso: qual garantia cobre e quando acioná-la. O prazo é o de Configurações; o da apólice vale mais. */
export function avisoDaGarantia(k: Contrato, tipo: TipoGarantia | undefined, dias: number, r: Regras): { acionar: boolean; texto: string } {
  const falta = r.garantiaAvisoDias - dias;
  const acionar = falta <= 0;
  if (!tipo || tipo === "sem") return { acionar: false, texto: tipo ? "Contrato sem garantia: a cobrança é direta com o inquilino." : "O contrato não diz qual é a garantia." };
  const fiadores = fiadoresDe(k).map((f) => f.nome);
  const apolice = k.garantiaApolice ? `, apólice ${k.garantiaApolice}` : "";
  const quem =
    tipo === "fiador"
      ? `${fiadores.length > 1 ? "os fiadores" : "o fiador"}${fiadores.length ? ` (${emFrase(fiadores)})` : ""}`
      : tipo === "caucao"
        ? "a caução"
        : tipo === "outra"
          ? "a garantia"
          : `${QUEM_ACIONAR[tipo]}${k.garantiaEmpresa ? ` (${k.garantiaEmpresa}${apolice})` : apolice}`;
  const verbo = tipo === "fiador" ? "avisar" : tipo === "caucao" ? "usar" : "acionar";
  if (acionar) return { acionar, texto: `Hora de ${verbo} ${quem}: ${dias} dias de atraso.` };
  return { acionar, texto: `${verbo[0].toUpperCase()}${verbo.slice(1)} ${quem} em ${falta} ${falta === 1 ? "dia" : "dias"}, se continuar em aberto.` };
}

// ---- sites oficiais ----

const SEGUNDA_VIA: Partial<Record<ContaTipo, { nome: string; url: string }>> = {
  agua: { nome: "Saneago", url: "https://agencia-virtual.saneago.com.br/segundaViaSimplificada" },
  energia: { nome: "Equatorial", url: "https://goias.equatorialenergia.com.br/" },
  iptu: { nome: "Prefeitura de Anápolis", url: "https://360.anapolis.go.gov.br/dashboard/portal-cidadao/espacotributario" },
};
const https = (u?: string) => {
  try {
    return u && new URL(u).protocol === "https:" ? u : undefined;
  } catch {
    return undefined;
  }
};
/** Onde tirar a 2ª via: site oficial, ou o da administradora do condomínio, só se for https */
export function segundaVia(k: Contrato, tipo: ContaTipo): { nome: string; url?: string } | undefined {
  if (tipo === "condominio")
    return k.codigos?.administradora || k.codigos?.administradoraSite
      ? { nome: k.codigos.administradora || "Administradora", url: https(k.codigos.administradoraSite) }
      : undefined;
  if (tipo === "iptu" && k.cidade && !/an[áa]polis/i.test(k.cidade)) return { nome: `Prefeitura de ${k.cidade}` };
  return SEGUNDA_VIA[tipo];
}
/** Como a empresa chama o código do imóvel */
export const CODIGO: Record<Exclude<ContaTipo, "condominio">, { nome: string; onde: string }> = {
  agua: { nome: "Nº da conta na Saneago", onde: "no alto da fatura de água" },
  energia: { nome: "Unidade consumidora na Equatorial", onde: "no alto da fatura de energia" },
  iptu: { nome: "Inscrição municipal", onde: "no carnê do IPTU" },
};

/** Planilha do que a Sarto tem para pagar, com a linha digitável de cada conta */
export function linhasParaPagar(es: Encargo[]): (string | number)[][] {
  return [
    ["Imóvel", "Conta", "Mês", "Vencimento", "Valor", "Linha digitável"],
    ...es
      .filter((e) => e.quem === "sarto" && e.det.valor && (e.sit === "a_vencer" || e.sit === "atrasada"))
      .sort((a, b) => (a.det.vencimento ?? "9").localeCompare(b.det.vencimento ?? "9"))
      .map((e) => [e.k.imovel, nomeConta(e.tipo), brComp(e.comp), br(e.det.vencimento), e.det.valor ?? 0, e.det.linha ? formatarLinha(e.det.linha) : ""]),
  ];
}
