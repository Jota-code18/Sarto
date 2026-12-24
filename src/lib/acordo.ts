import { type Assinante, assinantesDoCard, NOMES_PAPEL } from "./assinaturas";
import { SITUACAO_CONTRATO, type SituacaoContrato, situacaoContrato } from "./contratoReserva";
import { br, brCompLongo, type Dia, hoje, hojeNoBrasil, lerData, maisMeses, porExtenso } from "./datas";
import { type Debito, debitoDoContrato, prazoDias } from "./despejo";
import { coproprietariosDe } from "./donos";
import { fiadoresDe, outrosInquilinosDe } from "./partes";
import { arred, brl, mascaraDoc, num, soDigitos, valorExtenso } from "./formato";
import { camposDe, camposMudados, comCamposNovos, comDatas } from "./juridico";
import { tipoGarantia } from "./locacao";
import type { AcordoDespejo, Assinatura, Cobranca, ContaInquilino, Contrato, Dados, Despejo, Minuta, Modelo, ParcelaAcordo, TextoDespejo } from "./tipos";

/**
 * Os dois textos de um caso de despejo, a notificação e o acordo de pagamento: os campos saem do contrato e da
 * dívida, a Gabi revisa em Minutas, e só o acordo liberado vai para o ClickSign. O que não dá para preencher com
 * certeza fica vazio, e campo vazio não deixa liberar. Boleto das parcelas e lançamento no financeiro ainda não
 * existem: a baixa é feita à mão.
 */

const NOMES_TEXTO: Record<TextoDespejo, string> = { notificacao: "Notificação", acordo: "Acordo de pagamento" };

/** O que os textos precisam ler, na tela e no servidor */
export interface Fontes {
  d: Despejo;
  k: Contrato;
  cobrancas: Cobranca[];
  contas: ContaInquilino[];
}

// ---- parcelas ----

const ENTRADA = "entrada";
export const totalAcordo = (a: Pick<AcordoDespejo, "parcelas">) => arred(a.parcelas.reduce((s, p) => s + p.valor, 0));

export const novoAcordo = (divida: number, dia: Dia = hoje()): AcordoDespejo => ({
  calculadoEm: dia,
  extras: 0,
  plano: { valor: divida, entrada: 0, entradaEm: dia, vezes: 3, primeiraEm: maisMeses(dia, 1) },
  parcelas: [],
});

/** O que impede de montar as parcelas; vazio quando dá */
export function faltaNoPlano({ valor, entrada, entradaEm, vezes, primeiraEm }: AcordoDespejo["plano"]): string {
  if (!(valor > 0)) return "Preencha o total do acordo.";
  if (entrada < 0 || entrada > valor) return "A entrada não pode passar do total.";
  if (entrada > 0 && !entradaEm) return "Preencha a data da entrada.";
  if (entrada === valor) return "";
  if (!Number.isInteger(vezes) || vezes < 1 || vezes > 60) return "O número de parcelas vai de 1 a 60.";
  if (!primeiraEm) return "Preencha a data da primeira parcela.";
  return entrada > 0 && primeiraEm < entradaEm ? "A primeira parcela vence depois da entrada." : "";
}

/** A entrada e as parcelas mensais iguais; os centavos que sobram vão para a última */
export function montarParcelas(p: AcordoDespejo["plano"], novoId: () => string): ParcelaAcordo[] {
  if (faltaNoPlano(p)) return [];
  const entrada = p.entrada > 0 ? [{ id: ENTRADA, em: p.entradaEm, valor: p.entrada }] : [];
  const resto = Math.round((p.valor - p.entrada) * 100);
  if (!resto) return entrada;
  const cada = Math.floor(resto / p.vezes);
  return [
    ...entrada,
    ...Array.from({ length: p.vezes }, (_, i) => ({
      id: novoId(),
      em: maisMeses(p.primeiraEm, i),
      valor: (i === p.vezes - 1 ? resto - cada * (p.vezes - 1) : cada) / 100,
    })),
  ];
}
export const nomeParcela = (a: Pick<AcordoDespejo, "parcelas">, i: number) => {
  const temEntrada = a.parcelas[0]?.id === ENTRADA;
  return temEntrada && i === 0 ? "Entrada" : `${temEntrada ? i : i + 1}ª parcela`;
};

/** O que foi combinado, sem as baixas: é com isto que o proprietário concorda */
const combinado = (a: AcordoDespejo) => JSON.stringify([a.calculadoEm, a.extras, a.parcelas.map((p) => [p.em, p.valor])]);
/** Mudou o combinado, o ok do proprietário cai */
export function mudarAcordo(antes: AcordoDespejo, n: AcordoDespejo): AcordoDespejo {
  if (!n.dono || combinado(antes) === combinado(n)) return n;
  const { dono: _, ...resto } = n;
  return resto;
}

/** Quem não mexeu no total quer a dívida inteira: ele acompanha a data do cálculo e os honorários */
export function mudarPlano(antes: AcordoDespejo, n: AcordoDespejo, divida: (ref: Dia) => number): AcordoDespejo {
  const cheio = (a: AcordoDespejo) => arred(divida(a.calculadoEm) + a.extras);
  return n.plano.valor === antes.plano.valor && antes.plano.valor === cheio(antes) ? { ...n, plano: { ...n.plano, valor: cheio(n) } } : n;
}

export const parcelasAtrasadas = (d: Pick<Despejo, "acordo" | "acordoEm" | "fim">, ref: Dia = hoje()) =>
  d.fim || !d.acordoEm ? [] : (d.acordo?.parcelas ?? []).filter((p) => !p.pago && p.em < ref);
export const acordoPago = (d: Pick<Despejo, "acordo" | "acordoEm">) => !!d.acordoEm && !!d.acordo?.parcelas.length && d.acordo.parcelas.every((p) => p.pago);

// ---- campos dos modelos ----

const endereco = (k: Contrato) => {
  const rua = !k.endereco?.trim() || k.endereco.startsWith(k.imovel) ? k.endereco?.trim() || k.imovel : `${k.imovel}, ${k.endereco}`;
  return [rua, k.bairro, [k.cidade, k.uf].filter(Boolean).join("/")].filter((x) => x && !(x !== rua && rua.includes(x))).join(", ");
};
const comDoc = (p: { nome: string; doc: string }) =>
  [p.nome.trim(), soDigitos(p.doc) && `${soDigitos(p.doc).length === 14 ? "CNPJ" : "CPF"} ${mascaraDoc(p.doc)}`].filter(Boolean).join(", ");
/** Num título, quem deve e quem recebe precisam do documento: sem ele, o campo fica vazio e a Gabi não libera */
const comDocCerto = (p: { nome: string; doc: string }) => (p.nome.trim() && soDigitos(p.doc) ? comDoc(p) : "");

function detalhe(v: Debito, comContas: boolean): string {
  return [
    ...v.linhas.map(
      (l) =>
        `- Aluguel e encargos de ${brCompLongo(l.comp)}, vencidos em ${br(l.vencimento)}: ${brl(l.valor)}, mais multa de ${brl(l.multa)} e juros de ${brl(l.juros)}. Total: ${brl(l.total)}.`,
    ),
    ...(comContas
      ? v.contas.flatMap((c) => (c.valor ? [`- ${c.nome} de ${brCompLongo(c.comp)}${c.vencimento ? `, vencimento em ${br(c.vencimento)}` : ""}: ${brl(c.valor)}.`] : []))
      : []),
  ].join("\n");
}
const daDivida = (x: Fontes, ref: Dia): Record<string, string> => {
  const v = debitoDoContrato(x.k, x.cobrancas, x.contas, x.d.comContas, ref);
  return {
    imovel_endereco: endereco(x.k),
    contrato_inicio: x.k.inicio ? br(x.k.inicio) : "",
    multa_pct: num(x.k.multaPct),
    juros_mes: num(x.k.jurosMes),
    divida_total: v.total > 0 ? brl(v.total) : "",
    divida_total_extenso: v.total > 0 ? valorExtenso(v.total) : "",
    divida_ate: br(ref),
    divida_detalhe: detalhe(v, !!x.d.comContas),
  };
};
const datasDe = (dia: Dia): Record<string, string> => ({ data_extenso: porExtenso(dia) });
const DATAS = Object.keys(datasDe("2026-01-01"));

/** Quem deve: o inquilino e quem aluga junto */
const devedores = (k: Contrato) => [k.inquilino, ...outrosInquilinosDe(k)];
export const camposDaNotificacao = (x: Fontes, dia: Dia = hoje()): Record<string, string> => ({
  locador_nome: x.k.proprietario.nome,
  inquilino_identificacao: x.k.inquilino.nome.trim() ? devedores(x.k).map(comDoc).join("; e ") : "",
  ...daDivida(x, dia),
  prazo_pagamento: `${prazoDias(x.d)} dias corridos`,
  ...datasDe(dia),
});

const temFiador = (k: Contrato) => fiadoresDe(k).length > 0 || tipoGarantia(k) === "fiador";
/** Quem assina o acordo: proprietário (ou procurador), coproprietários, inquilinos e fiadores */
export const assinantesDoAcordo = (k: Contrato): Assinante[] => assinantesDoCard({ ...k, ficha: k });
function textoFiadores(k: Contrato): string {
  const fs = fiadoresDe(k);
  if (!fs.length) return temFiador(k) ? "" : "O contrato não tem fiador.";
  if (fs.length === 1) return `${comDoc(fs[0])}, fiador do contrato, assina este acordo, concorda com o parcelamento e continua responsável pela dívida e pelo contrato.`;
  return `${fs.map(comDoc).join("; e ")}, fiadores do contrato, assinam este acordo, concordam com o parcelamento e continuam responsáveis pela dívida e pelo contrato.`;
}

/** O total combinado diante da dívida, como vai escrito no acordo */
export function diferenca(total: number, divida: number, extras: number): string {
  const sobra = arred(total - divida - extras);
  const partes = [
    ...(extras > 0 ? [`com ${brl(extras)} de honorários e custas`] : []),
    ...(sobra < 0 ? [`com desconto de ${brl(-sobra)}`] : sobra > 0 ? [`com acréscimo de ${brl(sobra)} pelo parcelamento`] : []),
  ];
  return partes.join(" e ") || "sem desconto e sem acréscimo";
}
const linhaDeAssinatura = (p: Assinante) => `_______________________________\n${p.nome}\n${NOMES_PAPEL[p.papel]}`;

export function camposDoAcordo(x: Fontes, dia: Dia = hoje()): Record<string, string> {
  const { d, k } = x;
  const a = d.acordo;
  const total = a ? totalAcordo(a) : 0;
  const ate = a?.calculadoEm || dia;
  const divida = debitoDoContrato(k, x.cobrancas, x.contas, d.comContas, ate).total;
  const credores = [k.proprietario, ...coproprietariosDe(k)].map(comDocCerto);
  const devem = devedores(k).map(comDocCerto);
  return {
    locador_nome: k.proprietario.nome,
    acordo_credores: credores.every(Boolean) ? credores.join("; e ") : "",
    acordo_devedor: devem.every(Boolean) ? devem.join("; e ") : "",
    ...daDivida(x, ate),
    acordo_total: total > 0 ? brl(total) : "",
    acordo_total_extenso: total > 0 ? valorExtenso(total) : "",
    acordo_diferenca: total > 0 && divida > 0 ? diferenca(total, divida, a?.extras ?? 0) : "",
    acordo_parcelas: a?.parcelas.map((p, i) => `- ${nomeParcela(a, i)}: ${brl(p.valor)}, até ${br(p.em)}.`).join("\n") ?? "",
    acordo_acao: d.ajuizadaEm
      ? `As partes pedirão juntas a suspensão do processo${d.processo ? ` nº ${d.processo}` : ""} enquanto as parcelas estiverem em dia e, com tudo pago, o encerramento dele.`
      : "Na data deste acordo não há ação proposta. Enquanto as parcelas estiverem em dia, não será proposta ação por esta dívida.",
    acordo_fiador: textoFiadores(k),
    acordo_assinaturas: assinantesDoAcordo(k).map(linhaDeAssinatura).join("\n\n"),
    ...datasDe(dia),
  };
}

// ---- modelo e minuta ----

/** O campo que só aquele modelo tem: assim o Word da Gabi entra no lugar do provisório sem ninguém ligar um ao outro */
const MARCA_DO_MODELO: Record<TextoDespejo, string> = { notificacao: "prazo_pagamento", acordo: "acordo_parcelas" };
/** O modelo do texto: o validado pela Gabi mais novo; sem nenhum validado, o primeiro que servir */
export function modeloDoTexto(doc: TextoDespejo, modelos: readonly Modelo[]): Modelo | undefined {
  const servem = modelos.filter((m) => camposDe(m.corpo).includes(MARCA_DO_MODELO[doc]));
  return servem.filter((m) => m.validado).sort((a, b) => (b.validado?.em ?? "").localeCompare(a.validado?.em ?? ""))[0] ?? servem[0];
}
export const minutaDoCaso = (d: Pick<Despejo, "id">, doc: TextoDespejo, minutas: readonly Minuta[]): Minuta | undefined =>
  minutas.filter((m) => m.despejoId === d.id && m.despejoDoc === doc).sort((a, b) => b.criadaEm.localeCompare(a.criadaEm) || b.id.localeCompare(a.id))[0];
export const enviosDoCaso = (d: Pick<Despejo, "id">, envios: readonly Assinatura[]): Assinatura[] =>
  envios.filter((a) => a.despejoId === d.id).sort((a, b) => b.enviado.em.localeCompare(a.enviado.em));

const campos = (doc: TextoDespejo, x: Fontes, dia: Dia) => (doc === "acordo" ? camposDoAcordo(x, dia) : camposDaNotificacao(x, dia));
export function novoTexto(doc: TextoDespejo, x: Fontes, modelo: Modelo, y: { id: string; agora: string; hoje: Dia; prazo: string }): Minuta {
  const base = campos(doc, x, y.hoje);
  return {
    id: y.id,
    titulo: `${NOMES_TEXTO[doc]}: ${x.k.imovel}`,
    modeloId: modelo.id,
    despejoId: x.d.id,
    despejoDoc: doc,
    base,
    campos: base,
    texto: "",
    status: "rascunho",
    criadaEm: y.agora,
    prazo: y.prazo,
    notas: "",
  };
}
/**
 * O que mudou no caso depois do texto. A dívida da notificação cresce todo dia por causa dos juros: ela é refeita na
 * data escrita no texto, então só conta o que mudou de verdade, como uma fatura paga.
 */
export function textoMudou(m: Minuta, x: Fontes, modelo: Modelo | undefined, dia: Dia = hoje()): string[] {
  const doc = m.despejoDoc ?? "notificacao";
  return camposMudados(m, campos(doc, x, (doc === "notificacao" && lerData(m.base?.divida_ate ?? "")) || dia), modelo, DATAS);
}
export const atualizarTexto = (m: Minuta, x: Fontes, dia: Dia = hoje()): Minuta => ({
  ...comCamposNovos(m, campos(m.despejoDoc ?? "notificacao", x, dia), DATAS),
  titulo: `${NOMES_TEXTO[m.despejoDoc ?? "notificacao"]}: ${x.k.imovel}`,
});
export const datasDoTexto = (m: Minuta, dia: Dia) => comDatas(m, datasDe(dia));

/** O que falta no cadastro para o texto sair completo */
export function faltaNoTexto(doc: TextoDespejo, k: Contrato): string[] {
  const falta: [string, unknown][] = [
    ["nome do proprietário", k.proprietario.nome.trim()],
    ["nome do inquilino", k.inquilino.nome.trim()],
    ["endereço do imóvel", k.endereco?.trim() || k.imovel?.trim()],
    ...(doc === "acordo"
      ? ([
          ["CPF ou CNPJ do proprietário", soDigitos(k.proprietario.doc)],
          ["CPF ou CNPJ do inquilino", soDigitos(k.inquilino.doc)],
          ["CPF ou CNPJ dos coproprietários", coproprietariosDe(k).every((c) => soDigitos(c.doc))],
          ["CPF ou CNPJ dos outros inquilinos", outrosInquilinosDe(k).every((p) => soDigitos(p.doc))],
          ["nome do fiador", !temFiador(k) || fiadoresDe(k).length],
        ] as [string, unknown][])
      : []),
  ];
  return falta.filter(([, v]) => !v).map(([nome]) => nome);
}

// ---- assinatura do acordo ----

export const SITUACAO_TEXTO: Record<SituacaoContrato, string> = { ...SITUACAO_CONTRATO, sem: "Sem texto" };
export const situacaoAcordo = situacaoContrato;

/** O que impede de mandar o acordo para assinatura. A tela mostra e o servidor confere de novo */
export function impedeAcordo(x: Fontes & { minuta: Minuta | undefined; modelo: Modelo | undefined; envios: readonly Assinatura[]; hoje: Dia }): string | null {
  const a = x.d.acordo;
  if (x.d.fim) return "O caso está encerrado.";
  if (x.envios.some((e) => e.status === "assinado")) return "Este acordo já foi assinado.";
  if (x.envios.some((e) => e.status === "enviado")) return "Este acordo já está no ClickSign, à espera das assinaturas.";
  if (a?.assinado) return "Este caso já tem um acordo assinado anexado. Tire o anexo para mandar outro para assinatura.";
  if (!a?.parcelas.length || a.parcelas.some((p) => !p.em || !(p.valor > 0))) return "Monte as parcelas, todas com data e valor.";
  if (a.parcelas.some((p) => p.em < x.hoje)) return "Há parcela com data que já passou. Acerte as datas, atualize o texto e mande para a Gabi de novo.";
  if (!a.dono) return "Falta o ok do proprietário.";
  if (x.minuta?.status !== "liberada") return "O acordo vai para assinatura depois que a Gabi liberar.";
  if (textoMudou(x.minuta, x, x.modelo, x.hoje).length) return "O caso mudou depois do texto. Atualize o texto e mande para a Gabi de novo.";
  return null;
}
/** Todos os inquilinos e fiadores assinam. O fiador que não assina a moratória pode ficar livre da dívida (art. 838, I, do Código Civil) */
export function faltaAssinante(k: Contrato, assinantes: readonly Pick<Assinante, "papel">[]): string | null {
  const tem = (...papeis: Assinante["papel"][]) => assinantes.some((a) => papeis.includes(a.papel));
  const quantos = (papel: Assinante["papel"]) => assinantes.filter((a) => a.papel === papel).length;
  const inquilinos = devedores(k).length;
  if (!tem("inquilino")) return "Falta o inquilino entre os assinantes.";
  if (quantos("inquilino") < inquilinos) return `Falta inquilino entre os assinantes: o contrato tem ${inquilinos}, e todos precisam assinar.`;
  if (!tem("proprietario", "procurador")) return "Falta o proprietário, ou o procurador dele, entre os assinantes.";
  if (temFiador(k) && !tem("fiador")) return "Falta o fiador: sem a assinatura dele no acordo, ele pode deixar de responder pela dívida.";
  const fiadores = fiadoresDe(k).length;
  if (quantos("fiador") < fiadores) return `Falta fiador entre os assinantes: o contrato tem ${fiadores}, e quem não assina pode deixar de responder pela dívida.`;
  return null;
}
/** Assinado no ClickSign, o caso ganha a data do acordo. Data digitada à mão fica */
export function comAcordoAssinado(d: Despejo, envios: readonly Assinatura[]): Despejo {
  if (d.acordoEm) return d;
  const em = enviosDoCaso(d, envios).find((a) => a.status === "assinado")?.concluido?.em;
  return em ? { ...d, acordoEm: hojeNoBrasil(new Date(em)) } : d;
}

// ---- pendências ----

export interface PendenciaDespejo {
  id: string;
  caso: string;
  texto: string;
  detalhe: string;
  grave: boolean;
}
/** O que o caso espera de alguém: ajustar, mandar ou assinar um texto, e parcela de acordo atrasada */
export function pendenciasDosCasos(d: Pick<Dados, "contratos" | "minutas"> & Partial<Pick<Dados, "despejos" | "assinaturas">>, ref: Dia = hoje()): PendenciaDespejo[] {
  return (d.despejos ?? []).flatMap((x): PendenciaDespejo[] => {
    const k = d.contratos.find((c) => c.id === x.contratoId);
    if (x.fim || !k) return [];
    const quem = k.inquilino.nome || "o inquilino";
    const p = (id: string, texto: string, grave = false): PendenciaDespejo => ({ id: `dsp${x.id}${id}`, caso: x.id, texto, detalhe: k.imovel, grave });
    const nota = minutaDoCaso(x, "notificacao", d.minutas);
    const acordo = situacaoAcordo(minutaDoCaso(x, "acordo", d.minutas), enviosDoCaso(x, d.assinaturas ?? []), x.acordo?.assinado);
    const [atrasada] = parcelasAtrasadas(x, ref);
    return [
      ...(atrasada && x.acordo
        ? [p("parcela", `${nomeParcela(x.acordo, x.acordo.parcelas.indexOf(atrasada))} do acordo de ${quem} atrasada desde ${br(atrasada.em)}: ${brl(atrasada.valor)}`, true)]
        : []),
      ...(!x.notificadoEm && nota?.status === "ajustar" ? [p("nota", `Ajustar a notificação de ${quem}, devolvida pela Gabi`, true)] : []),
      ...(!x.notificadoEm && nota?.status === "liberada" && !x.envios?.length ? [p("nota", `Mandar a notificação de ${quem} e registrar o envio`)] : []),
      ...(x.acordoEm
        ? []
        : acordo === "ajustar"
          ? [p("acordo", `Ajustar o acordo de ${quem}, devolvido pela Gabi`, true)]
          : acordo === "liberada"
            ? [p("acordo", `Mandar o acordo de ${quem} para assinatura`)]
            : acordo === "cancelado"
              ? [p("acordo", `Acordo de ${quem} cancelado ou recusado no ClickSign`, true)]
              : []),
    ];
  });
}
