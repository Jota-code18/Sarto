import type { Assinante } from "./assinaturas";
import { br, type Dia, maisDias, porExtenso } from "./datas";
import { comDesconto, pctTexto } from "./descontos";
import { arred, brl, mascaraDoc, mascaraTel, num, soDigitos, valorExtenso } from "./formato";
import { camposDe, preencher } from "./juridico";
import { situacaoReserva, valorDeTabela, valorFinal, valoresDaTabela } from "./reservas";
import type { Anexo, Assinatura, DescontoReserva, Empreendimento, Minuta, Modelo, PapelAssinante, ReservaLancamento, Signatario } from "./tipos";

/**
 * Contrato de reserva de um lançamento: os campos do modelo saem da ficha da reserva e da tabela, a Gabi
 * revisa em Minutas, e o contrato liberado vai para assinatura. O que não dá para preencher com certeza
 * fica vazio, e campo vazio não deixa liberar.
 */

/* ---------- pagamento ---------- */

const cent = (v: number) => Math.round(v * 100);
const reais = (c: number) => brl(c / 100);

/**
 * Parcelas iguais; a sobra do arredondamento vai para a última. Valores em centavos; `passo` 100 mantém
 * a tabela que só tem valor inteiro sem centavos.
 */
function parcelas(total: number, vezes: number, passo: number, [uma, varias]: [string, string]): string {
  if (vezes === 1) return `1 ${uma} de ${reais(total)}`;
  const base = Math.floor(total / (vezes * passo)) * passo;
  const ultima = total - base * (vezes - 1);
  if (base === ultima) return `${vezes} ${varias} de ${reais(base)}`;
  return `${vezes} ${varias}, sendo ${vezes === 2 ? "a primeira" : `as ${vezes - 1} primeiras`} de ${reais(base)} e a última de ${reais(ultima)}`;
}
const MENSAIS: [string, string] = ["parcela mensal", "parcelas mensais"];

const coluna = (r: Pick<ReservaLancamento, "colunas" | "valores">, qual: (nome: string) => boolean) => {
  const i = r.colunas.findIndex((c) => qual(c.trim()));
  return i < 0 ? 0 : (r.valores[i] ?? 0);
};
type Valores = Pick<ReservaLancamento, "colunas" | "valores" | "opcao" | "desconto">;
/** A entrada da opção escolhida: a coluna que vale para todas ou, quando cada opção tem a sua, a dela. Condição com desconto não tem a entrada da tabela */
export const entradaDa = (r: Valores) =>
  r.desconto ? 0 : coluna(r, (c) => /^entrada\b/i.test(c)) || (r.opcao ? coluna(r, (c) => c.toLowerCase().startsWith(`${r.opcao} · entrada`.toLowerCase())) : 0);

interface Grupo {
  tipo: "mensal" | "balao" | "entrega";
  vezes: number;
  /** em centavos */
  valor: number;
  de: number;
  /** o resto do nome da coluna, como "(Price, 1% a.m.)" */
  resto: string;
}
/** "48x", "8 balões", "49 a 70" ou "entrega 40%": o que a coluna da opção representa */
function grupoDa(nome: string, valor: number): Grupo | null {
  if (/^(entrega|saldo)\b/i.test(nome)) return { tipo: "entrega", vezes: 1, valor, de: 1, resto: "" };
  const x = /^(\d{1,3})\s*x\b(.*)$/i.exec(nome);
  if (x) return { tipo: "mensal", vezes: Number(x[1]), valor, de: 1, resto: x[2].trim() };
  const b = /^(\d{1,3})\s*bal/i.exec(nome);
  if (b) return { tipo: "balao", vezes: Number(b[1]), valor, de: 1, resto: "" };
  const f = /^(\d{1,3})\s*a\s*(\d{1,3})$/i.exec(nome);
  if (f && Number(f[2]) >= Number(f[1])) return { tipo: "mensal", vezes: Number(f[2]) - Number(f[1]) + 1, valor, de: Number(f[1]), resto: "" };
  return null;
}

/** O preço inteiro na condição com desconto, em texto de contrato */
function condicoesDoDesconto(r: Valores, d: DescontoReserva): string {
  const total = cent(valorFinal(r));
  if (!total) return "";
  const abatido = `, já com o desconto de ${pctTexto(d.pct)} sobre o preço de tabela de ${brl(valorDeTabela(r))}`;
  if (d.tipo === "vista") return `pagamento integral, à vista, de ${reais(total)}${abatido}`;
  if (d.tipo === "parcelas") return `${parcelas(total, d.vezes || 1, 1, MENSAIS)}${d.semCorrecao ? ", sem correção do INCC" : ""}${abatido}`;
  const agora = Math.round((total * (d.parte ?? 0)) / 100);
  return `${reais(agora)} à vista (${pctTexto(d.parte ?? 0)} do preço); e saldo de ${reais(total - agora)} na entrega das chaves${abatido}`;
}

/**
 * Como o saldo do preço é pago na opção escolhida, em texto de contrato. As parcelas da tabela vêm
 * arredondadas: quando a conta fecha com o preço, a diferença vai para a última mensal. Parcelas que já
 * passam do preço têm juros ou correção na tabela e saem como estão. Se a conta não fecha, devolve vazio:
 * quem gera o contrato escreve as condições. Na condição com desconto, o texto é o do preço inteiro.
 */
export function condicoesDaReserva(r: Valores): string {
  if (r.desconto) return condicoesDoDesconto(r, r.desconto);
  const total = cent(valorFinal(r));
  const entrada = cent(entradaDa(r));
  if (!r.opcao || !total || !entrada) return "";
  const nomes = r.colunas.map((c) => c.trim());
  const daOpcao = nomes.flatMap((c, i) => {
    const nome = c.startsWith(`${r.opcao} · `) ? c.slice(r.opcao.length + 3) : "";
    return nome && !/^entrada\b/i.test(nome) ? [grupoDa(nome, cent(r.valores[i] ?? 0))] : [];
  });
  const grupos = daOpcao.filter((g): g is Grupo => !!g && g.vezes > 0 && g.valor > 0);
  const mensais = grupos.filter((g) => g.tipo === "mensal");
  if (!mensais.length || grupos.length !== daOpcao.length) return "";
  const soma = entrada + grupos.reduce((s, g) => s + g.vezes * g.valor, 0);
  // cada parcela da tabela pode estar arredondada em até R$ 1
  const folga = (grupos.reduce((s, g) => s + g.vezes, 0) + 2) * 100;
  const comum = cent(coluna(r, (c) => /^saldo\b/i.test(c)));
  const saldo = [comum, 0].find((s) => Math.abs(total - soma - s) <= folga);
  if (saldo === undefined && soma < total) return "";
  const ajuste = saldo === undefined ? 0 : total - soma - saldo;
  const passo = r.valores.every((v) => cent(v) % 100 === 0) ? 100 : 1;
  const meses = mensais.reduce((s, g) => s + g.vezes, 0);
  const textos = grupos.map((g) => {
    if (g.tipo === "entrega") return `saldo de ${reais(g.valor)} na entrega das chaves`;
    if (g.tipo === "balao") {
      const cada = meses / g.vezes;
      return `${parcelas(g.vezes * g.valor, g.vezes, 1, ["balão", "balões"])}${g.vezes > 1 && Number.isInteger(cada) ? `, um a cada ${cada} meses` : ""}`;
    }
    const quais = mensais.length > 1 ? `, da ${g.de}ª à ${g.de + g.vezes - 1}ª` : "";
    return `${parcelas(g.vezes * g.valor + (g === mensais[mensais.length - 1] ? ajuste : 0), g.vezes, passo, MENSAIS)}${quais}${g.resto ? ` ${g.resto}` : ""}`;
  });
  if (saldo) textos.push(`saldo de ${reais(saldo)} na entrega das chaves`);
  return textos.length > 1 ? `${textos.slice(0, -1).join("; ")}; e ${textos[textos.length - 1]}` : textos[0];
}

/** Com vaga, quanto é da unidade e quanto é da vaga; vazio se a tabela já mudou e não dá para separar */
function composicao(r: ReservaLancamento, e: Empreendimento): string {
  if (!r.vaga) return "sem vaga de garagem";
  const hoje = valoresDaTabela(e, r.unidade, r.vaga);
  const semVaga = valoresDaTabela(e, r.unidade, "");
  const total = valorFinal(r);
  if (!hoje || !semVaga || hoje.versao !== r.versao || valorFinal(hoje) !== valorDeTabela(r)) return "";
  const unidade = comDesconto(valorFinal(semVaga), r.desconto?.pct);
  const vaga = arred(total - unidade);
  return unidade > 0 && vaga > 0 ? `sendo ${brl(unidade)} (${valorExtenso(unidade)}) da unidade e ${brl(vaga)} (${valorExtenso(vaga)}) da vaga de garagem` : "";
}

/* ---------- campos do modelo ---------- */

function qualificacao(r: ReservaLancamento): string {
  const partes = [r.cliente, r.nacionalidade, r.estadoCivil, r.profissao, r.rg, r.endereco, r.email, r.telefone].map((x) => x?.trim());
  if (partes.some((x) => !x)) return "";
  const [nome, nacionalidade, civil, profissao, rg, endereco, email, tel] = partes as string[];
  return `${nome}, ${nacionalidade}, ${civil}, ${profissao}, RG nº ${rg}, CPF nº ${mascaraDoc(r.cpf)}, residente em ${endereco}, e-mail ${email}, telefone ${mascaraTel(tel)}`;
}
const comExtenso = (campo: string, v: number, extenso = `${campo}_extenso`): Record<string, string> => ({
  [campo]: v > 0 ? brl(v) : "",
  [extenso]: v > 0 ? valorExtenso(v) : "",
});

/** Os campos que o modelo do contrato pode usar, com o que a ficha, a tabela e o cadastro do lançamento já dizem */
export function camposDaReserva(r: ReservaLancamento, e: Empreendimento, hoje: Dia): Record<string, string> {
  const u = e.tabela?.unidades.find((x) => x.n === r.unidade);
  const preco = valorFinal(r);
  const entrada = entradaDa(r);
  const reserva = e.contrato?.valorReserva ?? 0;
  const saldoEntrada = entrada && reserva && entrada > reserva ? arred(entrada - reserva) : 0;
  const vezes = Math.max(1, Math.floor(r.entradaVezes ?? 1));
  const lugar = u
    ? [
        `unidade nº ${u.n}`,
        u.pavimento ? `${u.pavimento}º pavimento` : "térreo",
        u.tipologia && `tipologia ${u.tipologia}`,
        u.vista && `posição ${u.vista}`,
        u.area && `com área privativa de ${num(u.area, 2)} m²`,
      ]
        .filter(Boolean)
        .join(", ")
    : "";
  return {
    empreendimento: e.nome,
    incorporadora: e.incorporadora,
    proponente_nome: r.cliente,
    proponente_doc: mascaraDoc(r.cpf),
    proponente_rg: r.rg?.trim() ?? "",
    proponente_nacionalidade: r.nacionalidade?.trim() ?? "",
    proponente_estado_civil: r.estadoCivil?.trim() ?? "",
    proponente_profissao: r.profissao?.trim() ?? "",
    proponente_endereco: r.endereco?.trim() ?? "",
    proponente_email: r.email,
    proponente_telefone: r.telefone ? mascaraTel(r.telefone) : "",
    proponente_qualificacao: qualificacao(r),
    conta_devolucao: r.conta?.trim() ?? "",
    unidade: r.unidade,
    unidade_descricao: lugar && `${lugar}${r.vaga ? ` e vaga de garagem nº ${r.vaga}` : ", sem vaga de garagem"}`,
    vaga: r.vaga || "sem vaga",
    tabela_versao: r.versao,
    ...comExtenso("preco", preco),
    preco_composicao: composicao(r, e),
    preco_tabela: preco ? brl(valorDeTabela(r)) : "",
    desconto: r.desconto ? pctTexto(r.desconto.pct) : "sem desconto",
    ...comExtenso("reserva_valor", reserva, "reserva_extenso"),
    ...comExtenso("entrada", entrada),
    ...comExtenso("entrada_saldo", saldoEntrada),
    entrada_parcelas: saldoEntrada ? (vezes === 1 ? "parcela única" : parcelas(cent(saldoEntrada), vezes, 1, ["parcela", "parcelas"])) : "",
    ...comExtenso("saldo_preco", entrada ? arred(preco - entrada) : 0),
    condicoes_pagamento: condicoesDaReserva(r),
    ...datasDe(hoje),
  };
}
/** Datas do contrato: mudam sozinhas e não contam como mudança na ficha. A reserva vence no dia seguinte */
const datasDe = (hoje: Dia): Record<string, string> => ({ reserva_vencimento: br(maisDias(hoje, 1)), data_extenso: porExtenso(hoje) });
const DATAS = Object.keys(datasDe("2026-01-01"));

/** O que falta para o contrato sair completo: do cliente e do cadastro do lançamento */
export function faltaNoContrato(r: ReservaLancamento, e: Empreendimento): { cliente: string[]; lancamento: string[] } {
  const vazio = (pares: [string, unknown][]) => pares.filter(([, v]) => !(typeof v === "string" ? v.trim() : v)).map(([nome]) => nome);
  return {
    cliente: vazio([
      ["RG", r.rg],
      ["Nacionalidade", r.nacionalidade],
      ["Estado civil", r.estadoCivil],
      ["Profissão", r.profissao],
      ["Endereço", r.endereco],
      ["Telefone", r.telefone],
      ["E-mail", r.email],
      ["Conta ou Pix para devolução", r.conta],
      ["Opção escolhida", r.opcao],
    ]),
    lancamento: vazio([
      ["Valor da reserva", e.contrato?.valorReserva],
      ["Quem assina pela incorporadora", e.contrato?.incorporadora?.nome],
      ["Quem assina pela Sarto", e.contrato?.sarto?.nome],
    ]),
  };
}

/* ---------- a minuta da reserva ---------- */

/** Modelo de contrato de reserva é o que usa os campos do proponente */
export const ehDeReserva = (m: Pick<Modelo, "corpo">) => camposDe(m.corpo).some((k) => k.startsWith("proponente_"));

export const minutaDaReserva = (r: Pick<ReservaLancamento, "id">, minutas: readonly Minuta[]): Minuta | undefined =>
  minutas.filter((m) => m.reservaId === r.id).sort((a, b) => b.criadaEm.localeCompare(a.criadaEm) || b.id.localeCompare(a.id))[0];
export const enviosDaReserva = (r: Pick<ReservaLancamento, "id">, envios: readonly Assinatura[]): Assinatura[] =>
  envios.filter((a) => a.reservaId === r.id).sort((a, b) => b.enviado.em.localeCompare(a.enviado.em));

export function novaMinutaDaReserva(r: ReservaLancamento, e: Empreendimento, modelo: Modelo, x: { id: string; agora: string; hoje: Dia; prazo: string }): Minuta {
  const campos = camposDaReserva(r, e, x.hoje);
  return {
    id: x.id,
    titulo: `Contrato de reserva: unidade ${r.unidade}, ${e.nome}`,
    modeloId: modelo.id,
    reservaId: r.id,
    base: campos,
    campos,
    texto: "",
    status: "rascunho",
    criadaEm: x.agora,
    prazo: x.prazo,
    notas: "",
  };
}

/** Os campos usados no contrato que a ficha, a tabela ou o cadastro mudaram depois que ele foi gerado */
export function mudouDepois(m: Minuta, r: ReservaLancamento, e: Empreendimento, modelo: Modelo | undefined, hoje: Dia): string[] {
  const agora = camposDaReserva(r, e, hoje);
  const usados = modelo ? camposDe(modelo.corpo) : Object.keys(agora);
  return usados.filter((k) => k in agora && !DATAS.includes(k) && (m.base?.[k] ?? "") !== agora[k]);
}

/**
 * Leva para a minuta o que mudou na ficha e deixa o resto como a pessoa escreveu. Volta para rascunho:
 * o que a Gabi revisou não vale para o texto novo.
 */
export function atualizarMinuta(m: Minuta, r: ReservaLancamento, e: Empreendimento, hoje: Dia): Minuta {
  const base = camposDaReserva(r, e, hoje);
  const campos = { ...m.campos };
  for (const [k, v] of Object.entries(base)) {
    const daFicha = campos[k] === m.base?.[k];
    if (DATAS.includes(k) ? daFicha : (m.base?.[k] ?? "") !== v || !campos[k]) campos[k] = v;
  }
  return { ...m, titulo: `Contrato de reserva: unidade ${r.unidade}, ${e.nome}`, base, campos, texto: "", status: "rascunho", revisao: undefined };
}

/** Na liberação, as datas passam a ser as do dia: entre gerar e liberar podem passar dias. Data escrita à mão fica */
export function datasDaLiberacao(m: Minuta, hoje: Dia): Pick<Minuta, "base" | "campos"> {
  const base = { ...m.base };
  const campos = { ...m.campos };
  for (const [k, v] of Object.entries(datasDe(hoje))) {
    if (campos[k] === base[k]) campos[k] = v;
    base[k] = v;
  }
  return { base, campos };
}
/** O contrato diz um vencimento que já passou. Texto escrito à mão não dá para conferir: vale o que a Gabi revisou */
export function vencimentoPassou(m: Minuta, modelo: Modelo | undefined, hoje: Dia): boolean {
  const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(m.campos.reserva_vencimento ?? "");
  return !!d && !!modelo && camposDe(modelo.corpo).includes("reserva_vencimento") && m.texto === preencher(modelo.corpo, m.campos) && `${d[3]}-${d[2]}-${d[1]}` < hoje;
}

/* ---------- assinatura ---------- */

/** Quem assina o contrato de reserva: o cliente, a incorporadora e a Sarto, em ciência */
export function assinantesDaReserva(r: ReservaLancamento, e: Empreendimento): Assinante[] {
  const de = (p: Partial<Signatario> | undefined, papel: PapelAssinante): Assinante => {
    const email = p?.email?.trim() ?? "";
    return {
      nome: p?.nome?.trim() ?? "",
      email,
      tel: p?.tel ?? "",
      cpf: soDigitos(p?.cpf ?? "").length === 11 ? (p?.cpf ?? "") : "",
      papel,
      canal: email || !p?.tel ? "email" : "whatsapp",
    };
  };
  return [
    de({ nome: r.cliente, email: r.email, tel: r.telefone, cpf: r.cpf }, "proponente"),
    de(e.contrato?.incorporadora, "incorporadora"),
    ...(e.contrato?.sarto?.nome ? [de(e.contrato.sarto, "sarto")] : []),
  ];
}

export type SituacaoContrato = "sem" | "anexado" | Minuta["status"] | Assinatura["status"];
export const SITUACAO_CONTRATO: Record<SituacaoContrato, string> = {
  sem: "Sem contrato",
  anexado: "Anexado",
  rascunho: "Rascunho",
  em_revisao: "Com a Gabi",
  ajustar: "Devolvido para ajuste",
  liberada: "Liberado",
  enviado: "Em assinatura",
  assinado: "Assinado",
  cancelado: "Cancelado ou recusado",
};
/**
 * O envio vale mais que a minuta. Cancelado, volta a valer a minuta que foi refeita depois do cancelamento.
 * O contrato anexado, assinado fora do painel, vale mais que a minuta e que o envio cancelado.
 */
export function situacaoContrato(minuta: Minuta | undefined, envios: readonly Assinatura[], anexado?: Anexo): SituacaoContrato {
  const [ultimo] = envios;
  if (anexado && (!ultimo || ultimo.status === "cancelado")) return "anexado";
  if (!ultimo) return minuta?.status ?? "sem";
  const refeita = !!minuta && (minuta.status !== "liberada" || (minuta.revisao?.em ?? "") > (ultimo.concluido?.em ?? ""));
  return ultimo.status === "cancelado" && refeita ? minuta.status : ultimo.status;
}

/** O que impede de mandar o contrato para assinatura. A tela mostra e o servidor confere de novo */
export function impedeAssinatura(x: {
  reserva: ReservaLancamento;
  empreendimento: Empreendimento;
  minuta: Minuta | undefined;
  modelo: Modelo | undefined;
  envios: readonly Assinatura[];
  agora: string;
  hoje: Dia;
}): string | null {
  const s = situacaoReserva(x.reserva, x.agora);
  if (s !== "confirmada" && s !== "paga") return "O contrato só vai para assinatura com a reserva confirmada pela incorporadora.";
  if (x.envios.some((a) => a.status === "assinado")) return "Este contrato já foi assinado.";
  if (x.envios.some((a) => a.status === "enviado")) return "Este contrato já está no ClickSign, à espera das assinaturas.";
  if (x.reserva.docs?.contrato) return "Esta reserva já tem um contrato anexado. Tire o anexo para mandar outro para assinatura.";
  if (x.minuta?.status !== "liberada") return "O contrato vai para assinatura depois que a Gabi liberar.";
  if (mudouDepois(x.minuta, x.reserva, x.empreendimento, x.modelo, x.hoje).length) return "A ficha mudou depois do contrato. Atualize o contrato e mande para a Gabi de novo.";
  if (vencimentoPassou(x.minuta, x.modelo, x.hoje)) return "O vencimento da reserva escrito no contrato já passou. Atualize o contrato e mande para a Gabi de novo.";
  return null;
}

export interface PendenciaContrato {
  id: string;
  reserva: string;
  texto: string;
  detalhe: string;
  grave: boolean;
}
/** O contrato que espera uma ação do comercial: gerar, ajustar, mandar para assinatura ou refazer */
export function pendenciasDosContratos(
  es: readonly Empreendimento[],
  reservas: readonly ReservaLancamento[],
  minutas: readonly Minuta[],
  envios: readonly Assinatura[],
  agora: string,
): PendenciaContrato[] {
  return es.flatMap((e) =>
    // sem o modelo escolhido, o contrato deste lançamento ainda é feito fora do painel
    e.contrato?.modeloId
      ? reservas.flatMap((r) => {
          if (r.empreendimento !== e.id || !["confirmada", "paga"].includes(situacaoReserva(r, agora))) return [];
          const base = { id: `ctr${r.id}`, reserva: r.id, detalhe: `${e.nome}: ${r.cliente}`, grave: false };
          const s = situacaoContrato(minutaDaReserva(r, minutas), enviosDaReserva(r, envios), r.docs?.contrato);
          if (s === "sem") return [{ ...base, texto: `Gerar o contrato da unidade ${r.unidade}` }];
          if (s === "ajustar") return [{ ...base, texto: `Ajustar o contrato da unidade ${r.unidade}, devolvido pela Gabi`, grave: true }];
          if (s === "liberada") return [{ ...base, texto: `Mandar o contrato da unidade ${r.unidade} para assinatura` }];
          if (s === "cancelado") return [{ ...base, texto: `Contrato da unidade ${r.unidade} cancelado ou recusado no ClickSign`, grave: true }];
          return [];
        })
      : [],
  );
}
