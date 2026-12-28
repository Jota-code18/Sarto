import { cobrarCertidoes } from "./certidoes";
import { br, diasEntre, hoje, porExtenso } from "./datas";
import { arred, brl, mascaraDoc, valorExtenso } from "./formato";
import { textoCondicoes } from "./condicoes";
import { procuradorDe } from "./contatos";
import { textoCoproprietarios, textoOcupantes } from "./donos";
import { camposDaPessoa, fiadoresDe, outrosFiadoresDe, outrosInquilinosDe, pessoaPorExtenso, pessoasPorExtenso } from "./partes";
import { COLUNA_ASSINATURA, checklistDoCard, type EtapaContrato } from "./contratacao";
import type { Checklist, Contrato, Dossie, Minuta, Modelo, Participante, Regras, Venda } from "./tipos";

/**
 * Funil de contrato de venda (issue #79): da venda fechada ao cartório, no mesmo desenho do
 * funil de contrato de locação. A venda finaliza na assinatura; pagamento, comissão e cartório
 * continuam no card depois, em Imóveis vendidos.
 */
export const ETAPAS_VENDA: (EtapaContrato & { n: number; quem: string })[] = [
  {
    n: 1,
    id: "fechada",
    nome: "Venda fechada",
    quem: "Corretor",
    itens: [
      { id: "dados", nome: "Dados da negociação preenchidos" },
      { id: "resumo", nome: "Resumo da negociação enviado ao jurídico" },
    ],
  },
  {
    n: 2,
    id: "documentacao",
    nome: "Documentação solicitada",
    quem: "Igor",
    itens: [
      { id: "pedido_vendedor", nome: "Pedido de documentos enviado ao vendedor" },
      { id: "pedido_comprador", nome: "Pedido de documentos enviado ao comprador" },
    ],
  },
  {
    n: 3,
    id: "completa",
    nome: "Documentação completa",
    quem: "Igor",
    itens: [
      { id: "docs_vendedor", nome: "Documentos do vendedor", doc: true },
      { id: "docs_comprador", nome: "Documentos do comprador", doc: true },
      { id: "docs_imovel", nome: "Matrícula atualizada, IPTU e débitos do imóvel", doc: true },
      { id: "certidoes", nome: "Certidões em dia" },
    ],
  },
  { n: 4, id: "drive", nome: "Documentação no Drive para análise jurídica", quem: "Igor", itens: [{ id: "drive", nome: "Pasta do Drive ligada ao card" }] },
  { n: 5, id: "analise", nome: "Análise jurídica (24h)", quem: "Jurídico", prazo: "analise", itens: [{ id: "parecer", nome: "Documentação aceita pelo jurídico" }] },
  {
    n: 6,
    id: "minuta",
    nome: "Minuta em confecção jurídica (24h)",
    quem: "Jurídico",
    prazo: "analise",
    itens: [
      { id: "minuta", nome: "Minuta redigida" },
      { id: "revisada", nome: "Minuta revisada e liberada pelo jurídico" },
    ],
  },
  { n: 7, id: "conferencia", nome: "Contrato em conferência final", quem: "Igor", itens: [{ id: "conferido", nome: "Valores, prazos, partes e condições conferidos" }] },
  {
    n: 8,
    id: COLUNA_ASSINATURA,
    nome: "Contrato enviado para assinatura",
    quem: "Igor",
    itens: [
      { id: "clicksign", nome: "Contrato enviado pelo ClickSign" },
      { id: "assinado", nome: "Assinado por todos", doc: true },
    ],
  },
  {
    n: 9,
    id: "pagamento",
    nome: "Pagamento e comissão",
    quem: "Igor e Pedro",
    itens: [
      { id: "pix", nome: "Pix na conta da Sarto" },
      { id: "relatorio", nome: "Relatório de comissão" },
      { id: "ok", nome: "OK do Pedro" },
      { id: "lancada", nome: "Lançada pela Verônica" },
    ],
  },
  {
    n: 10,
    id: "cartorio",
    nome: "Banco e cartório",
    quem: "Operacional",
    itens: [
      { id: "credito", nome: "Crédito aprovado (se financiado)" },
      { id: "escritura", nome: "Escritura ou contrato do banco", doc: true },
      { id: "registro", nome: "Registro na matrícula", doc: true },
      { id: "chaves", nome: "Chaves entregues" },
    ],
  },
];
/** Até a assinatura tudo precisa estar pronto para finalizar a venda */
const ATE_ASSINATURA = ETAPAS_VENDA.filter((e) => e.n <= (ETAPAS_VENDA.find((x) => x.id === COLUNA_ASSINATURA)?.n ?? 0));

/** A venda está no funil de contrato (e não mais na pós-captação) */
export const emContrato = (v: Pick<Venda, "contrato" | "coluna">) => !!v.contrato || !v.coluna || /^\d+$/.test(v.coluna);

/** Para fechar a venda na pós-captação: o imóvel, o comprador, o valor e o corretor */
export function faltaParaFechar(v: Venda): string[] {
  const p: string[] = [];
  if (!v.comprador.nome.trim()) p.push("Comprador");
  if (!v.valor) p.push("Valor da venda");
  if (!v.corretorId) p.push("Corretor");
  return p;
}

type Grupo = (typeof ETAPAS_VENDA)[number];
/** Itens de um grupo do checklist; crédito aprovado só vale no financiado */
export const itensDoGrupo = (v: Pick<Venda, "forma">, e: Grupo) => e.itens.filter((i) => i.id !== "credito" || v.forma === "financiado");
export const itensDaVenda = (v: Pick<Venda, "forma">) => ETAPAS_VENDA.flatMap((e) => itensDoGrupo(v, e));

/** Primeiro grupo com item aberto. É o andamento da venda, não a coluna do quadro. */
export function etapaDaVenda(v: Pick<Venda, "forma">, check: Checklist): number {
  return ETAPAS_VENDA.find((e) => itensDoGrupo(v, e).some((i) => !check[i.id]))?.n ?? ETAPAS_VENDA.length;
}

/**
 * Tudo o que falta para finalizar a venda na assinatura: as partes, o checklist até a assinatura
 * (com Drive e parecer marcados pelo painel), o dossiê e a minuta liberada. Pagamento, comissão
 * e cartório continuam no card depois. Não trava a coluna do quadro, só o fim.
 */
export function pendenciasVenda(v: Venda, dossie: Dossie | undefined, minutaLiberada: boolean): string[] {
  const p: string[] = [];
  if (!v.corretorId) p.push("Corretor");
  if (!v.vendedor.nome.trim()) p.push("Vendedor (dono do imóvel)");
  if (!v.comprador.nome.trim()) p.push("Comprador");
  if (!v.valor) p.push("Valor da venda");
  const cert = cobrarCertidoes(dossie);
  const check = checklistDoCard(v);
  for (const i of ATE_ASSINATURA.flatMap((e) => itensDoGrupo(v, e))) {
    // o item de certidões é do painel: cada certidão com o PDF guardado e dentro da validade
    if (i.id === "certidoes") {
      if (dossie && !cert.pronto) p.push(`${i.nome}: ${cert.texto}`);
    } else if (!check[i.id]) p.push(i.nome);
  }
  if (!dossie) p.push("Dossiê de certidões não foi aberto");
  else if (dossie.risco === "a_analisar") p.push("A Gabi ainda não deu parecer no dossiê");
  else if (dossie.risco === "travado") p.push("Dossiê travado pela Gabi");
  if (!minutaLiberada) p.push("Nenhuma minuta liberada pela Gabi");
  return p;
}

/** Percentuais são sobre a comissão total. O corretor fica com o que sobra. */
export function dividirComissao(v: Pick<Venda, "valor" | "comissaoPct" | "participantes">, r: Regras, corretor: string) {
  const total = arred((v.valor * v.comissaoPct) / 100);
  const linhas: (Participante & { valor: number; fixo: boolean })[] = [
    { nome: "Igor", papel: "Gestão comercial", pct: r.splitGestor, fixo: true, valor: 0 },
    { nome: "Sarto", papel: "Imobiliária", pct: r.splitImobiliaria, fixo: true, valor: 0 },
    ...v.participantes.map((p) => ({ ...p, fixo: false, valor: 0 })),
  ];
  const usado = linhas.reduce((a, l) => a + l.pct, 0);
  for (const l of linhas) l.valor = arred((total * l.pct) / 100);
  const resto = arred(total - linhas.reduce((a, l) => a + l.valor, 0));
  linhas.push({ nome: corretor || "Corretor", papel: "Corretor da venda", pct: arred(100 - usado), fixo: true, valor: resto });
  return { total, linhas, valido: usado <= 100 };
}

export function prazoPix(v: Venda, r: Regras, agora = Date.now()) {
  if (!v.assinadoEm || v.pixEm) return null;
  const fim = new Date(v.assinadoEm).getTime() + r.prazoPixHoras * 36e5;
  const h = Math.round((fim - agora) / 36e5);
  return { vencido: h < 0, horas: h };
}

/** Horas corridas até o prazo; negativo é atraso */
export const horasAte = (iso: string, agora = Date.now()) => Math.round((new Date(iso).getTime() - agora) / 36e5);

export function resumoNegociacao(v: Venda, corretor: string) {
  const L: string[] = [];
  L.push("RESUMO DA NEGOCIAÇÃO", "");
  L.push(`Imóvel: ${v.imovel}${v.imovelCod ? ` (cód. ${v.imovelCod})` : ""}`);
  L.push(`Valor: ${brl(v.valor)} (${valorExtenso(v.valor)})`);
  L.push(`Forma: ${v.forma === "avista" ? "à vista" : v.forma === "financiado" ? `financiado em ${brl(v.financiado)}${v.banco ? ` pelo ${v.banco}` : ""}` : "com permuta"}`);
  if (v.sinal) L.push(`Sinal: ${brl(v.sinal)}`);
  L.push("", "VENDEDOR", v.vendedor.nome || "(não informado)", `CPF/CNPJ: ${mascaraDoc(v.vendedor.doc) || "—"}`, `Contato: ${v.vendedor.tel || "—"} ${v.vendedor.email}`);
  L.push("", "COMPRADOR", v.comprador.nome || "(não informado)", `CPF/CNPJ: ${mascaraDoc(v.comprador.doc) || "—"}`, `Contato: ${v.comprador.tel || "—"} ${v.comprador.email}`);
  L.push("", "CONDIÇÕES", v.condicoes || "(nenhuma condição especial)");
  L.push("", `Comissão: ${num(v.comissaoPct)}% = ${brl((v.valor * v.comissaoPct) / 100)}`);
  L.push(`Corretor: ${corretor || "—"}`, `Fechada em: ${br(v.criadaEm)}`);
  const falta: string[] = [];
  if (!v.vendedor.doc) falta.push("documento do vendedor");
  if (!v.comprador.doc) falta.push("documento do comprador");
  if (!v.imovelCod) falta.push("código do imóvel");
  if (v.forma === "financiado" && !v.banco) falta.push("banco do financiamento");
  if (falta.length) L.push("", `FALTA INFORMAR: ${falta.join(", ")}`);
  return L.join("\n");
}
const num = (v: number) => v.toLocaleString("pt-BR");

/* ---------- Minutas ---------- */

export const MARCA = "RASCUNHO, NÃO ENVIAR. SEM REVISÃO JURÍDICA.";

/** Campos {{assim}} que existem no texto, sem repetir */
export const camposDe = (corpo: string) => [...new Set([...corpo.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]))];

export function preencher(corpo: string, campos: Record<string, string>) {
  return corpo.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (tudo, k: string) => campos[k]?.trim() || tudo);
}

/** Liberada, a minuta sai no Word do modelo só enquanto o texto dele ainda for o que a Gabi revisou */
export const usaWordDoModelo = (m: Pick<Minuta, "campos" | "texto">, modelo: Modelo | undefined): modelo is Modelo & { docx: string } =>
  !!modelo?.docx && preencher(modelo.corpo, m.campos) === m.texto;

const igual = (a: object = {}, b: object = {}) => {
  const [x, y] = [a, b] as Record<string, unknown>[];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => x[k] === y[k]);
};
/** Título, notas e prazo podem mudar depois da revisão; isto não */
const REVISADO = ["texto", "modeloId", "vendaId", "contratoId", "reservaId", "despejoId", "despejoDoc"] as const;

/**
 * Só quem revisa libera uma minuta. Quem não revisa pode regravar a que já está liberada, desde que nada
 * do que foi revisado tenha mudado. O servidor confere antes de gravar.
 */
export function liberaSemRevisao(nova: Minuta, guardada: Minuta | undefined): boolean {
  if (nova.status !== "liberada") return false;
  if (guardada?.status !== "liberada") return true;
  return REVISADO.some((k) => nova[k] !== guardada[k]) || !igual(nova.campos, guardada.campos) || !igual(nova.base, guardada.base) || !igual(nova.revisao, guardada.revisao);
}

/* Texto que sai de uma ficha (reserva, caso de despejo): "base" guarda o que ela preencheu */

/** Os campos usados no texto que a origem mudou depois que ele foi gerado. As datas do dia não contam */
export function camposMudados(m: Pick<Minuta, "base">, agora: Record<string, string>, modelo: Modelo | undefined, datas: readonly string[]): string[] {
  const usados = modelo ? camposDe(modelo.corpo) : Object.keys(agora);
  return usados.filter((k) => k in agora && !datas.includes(k) && (m.base?.[k] ?? "") !== agora[k]);
}
/**
 * Leva para a minuta o que mudou na origem e deixa o resto como a pessoa escreveu. Volta para rascunho:
 * o que a Gabi revisou não vale para o texto novo.
 */
export function comCamposNovos(m: Minuta, base: Record<string, string>, datas: readonly string[]): Minuta {
  const campos = { ...m.campos };
  for (const [k, v] of Object.entries(base)) {
    const daOrigem = campos[k] === m.base?.[k];
    if (datas.includes(k) ? daOrigem : (m.base?.[k] ?? "") !== v || !campos[k]) campos[k] = v;
  }
  return { ...m, base, campos, texto: "", status: "rascunho", revisao: undefined };
}
/** Na liberação, as datas passam a ser as do dia: entre gerar e liberar podem passar dias. Data escrita à mão fica */
export function comDatas(m: Pick<Minuta, "base" | "campos">, datas: Record<string, string>): Pick<Minuta, "base" | "campos"> {
  const base = { ...m.base };
  const campos = { ...m.campos };
  for (const [k, v] of Object.entries(datas)) {
    if (campos[k] === base[k]) campos[k] = v;
    base[k] = v;
  }
  return { base, campos };
}

export const camposVazios = (corpo: string, campos: Record<string, string>) => camposDe(corpo).filter((k) => !campos[k]?.trim());

const NOME_CAMPO: Record<string, string> = {
  vendedor_nome: "Nome do vendedor",
  vendedor_doc: "CPF/CNPJ do vendedor",
  vendedor_qualificacao: "Qualificação do vendedor",
  comprador_nome: "Nome do comprador",
  comprador_doc: "CPF/CNPJ do comprador",
  comprador_qualificacao: "Qualificação do comprador",
  imovel_descricao: "Descrição do imóvel",
  imovel_matricula: "Matrícula",
  imovel_cartorio: "Cartório de registro",
  imovel_inscricao: "Inscrição municipal do imóvel",
  preco: "Preço",
  preco_extenso: "Preço por extenso",
  sinal: "Sinal",
  sinal_extenso: "Sinal por extenso",
  saldo: "Saldo",
  saldo_extenso: "Saldo por extenso",
  forma_pagamento: "Forma de pagamento",
  financiado: "Valor financiado",
  banco: "Banco",
  comissao: "Comissão",
  comissao_pct: "Percentual de comissão",
  condicoes: "Condições especiais",
  data_extenso: "Data por extenso",
  locador_nome: "Nome do locador",
  locador_doc: "CPF/CNPJ do locador",
  locador_qualificacao: "Qualificação do locador",
  coproprietarios: "Coproprietários",
  procurador: "Procurador do locador",
  ocupantes: "Ocupantes autorizados",
  locatario_nome: "Nome do locatário",
  locatario_doc: "CPF/CNPJ do locatário",
  locatario_qualificacao: "Qualificação do locatário",
  outros_locatarios: "Outros locatários",
  fiador_nome: "Nome do fiador",
  fiador_doc: "CPF/CNPJ do fiador",
  fiador_qualificacao: "Qualificação do fiador",
  fiadores: "Fiadores",
  finalidade: "Finalidade da locação",
  aluguel: "Aluguel",
  aluguel_extenso: "Aluguel por extenso",
  inicio: "Início",
  fim: "Fim",
  prazo_meses: "Prazo em meses",
  dia_vencimento: "Dia do vencimento",
  indice: "Índice de reajuste",
  garantia: "Garantia",
  multa_pct: "Multa por atraso (%)",
  juros_mes: "Juros ao mês (%)",
  taxa_adm: "Taxa de administração (%)",
  corretor_nome: "Nome do corretor",
  corretor_doc: "CPF do corretor",
  corretor_creci: "CRECI",
  prazo_autorizacao: "Prazo da autorização (dias)",
  exclusividade: "Exclusividade",
  imovel_endereco: "Endereço do imóvel",
  aviso_dias: "Dias de aviso prévio",
  proponente_nome: "Nome do proponente",
  proponente_doc: "CPF do proponente",
  proponente_rg: "RG do proponente",
  proponente_nacionalidade: "Nacionalidade do proponente",
  proponente_estado_civil: "Estado civil do proponente",
  proponente_profissao: "Profissão do proponente",
  proponente_endereco: "Endereço do proponente",
  proponente_email: "E-mail do proponente",
  proponente_telefone: "Telefone do proponente",
  proponente_qualificacao: "Qualificação do proponente",
  conta_devolucao: "Conta ou Pix para devolução",
  empreendimento: "Empreendimento",
  incorporadora: "Incorporadora",
  unidade: "Unidade",
  unidade_descricao: "Descrição da unidade",
  vaga: "Vaga",
  tabela_versao: "Versão da tabela",
  preco_composicao: "Composição do preço",
  preco_tabela: "Preço de tabela",
  desconto: "Desconto",
  reserva_valor: "Valor da reserva",
  reserva_extenso: "Valor da reserva por extenso",
  reserva_vencimento: "Vencimento da reserva",
  entrada: "Entrada",
  entrada_extenso: "Entrada por extenso",
  entrada_saldo: "Saldo da entrada",
  entrada_saldo_extenso: "Saldo da entrada por extenso",
  entrada_parcelas: "Parcelas da entrada",
  saldo_preco: "Saldo do preço",
  saldo_preco_extenso: "Saldo do preço por extenso",
  condicoes_pagamento: "Condições de pagamento",
  inquilino_identificacao: "Inquilino",
  contrato_inicio: "Início do contrato",
  divida_total: "Dívida",
  divida_total_extenso: "Dívida por extenso",
  divida_ate: "Dívida calculada até",
  divida_detalhe: "Detalhe da dívida",
  prazo_pagamento: "Prazo para pagar",
  acordo_credores: "Locadores, com CPF ou CNPJ",
  acordo_devedor: "Locatário, com CPF ou CNPJ",
  acordo_total: "Total do acordo",
  acordo_total_extenso: "Total do acordo por extenso",
  acordo_diferenca: "Diferença para a dívida",
  acordo_parcelas: "Parcelas do acordo",
  acordo_acao: "Situação da ação",
  acordo_fiador: "Fiador",
  acordo_assinaturas: "Linhas de assinatura",
};
/** "Estado civil" vira "estado civil" no meio da frase; siglas como RG ficam como estão */
export const nomesEmLista = (l: string[]) => l.map((x) => (/^.[\p{Ll}-]/u.test(x) ? x[0].toLowerCase() + x.slice(1) : x)).join(", ");
/** locador_rg, locatario_profissao, fiador_endereco: o item da qualificação e de quem ele é */
const ITEM_DA_PESSOA: Record<string, string> = { rg: "RG", nacionalidade: "Nacionalidade", estado_civil: "Estado civil", profissao: "Profissão", endereco: "Endereço" };
const PAPEL_DA_PESSOA: Record<string, string> = { locador: "locador", locatario: "locatário", fiador: "fiador" };
function nomeDoItem(k: string): string | undefined {
  const [papel, ...item] = k.split("_");
  const nome = ITEM_DA_PESSOA[item.join("_")];
  return nome && PAPEL_DA_PESSOA[papel] && `${nome} do ${PAPEL_DA_PESSOA[papel]}`;
}
export const nomeCampo = (k: string) => NOME_CAMPO[k] ?? nomeDoItem(k) ?? k.replace(/_/g, " ");

export function camposDaVenda(v: Venda): Record<string, string> {
  const saldo = Math.max(0, v.valor - v.sinal - (v.forma === "financiado" ? v.financiado : 0));
  return {
    vendedor_nome: v.vendedor.nome,
    vendedor_doc: mascaraDoc(v.vendedor.doc),
    comprador_nome: v.comprador.nome,
    comprador_doc: mascaraDoc(v.comprador.doc),
    imovel_descricao: v.imovel,
    preco: brl(v.valor),
    preco_extenso: valorExtenso(v.valor),
    sinal: v.sinal ? brl(v.sinal) : "",
    sinal_extenso: v.sinal ? valorExtenso(v.sinal) : "",
    saldo: brl(saldo),
    saldo_extenso: valorExtenso(saldo),
    financiado: v.financiado ? brl(v.financiado) : "",
    banco: v.banco,
    comissao: brl((v.valor * v.comissaoPct) / 100),
    comissao_pct: num(v.comissaoPct),
    condicoes: v.condicoes,
    data_extenso: porExtenso(hoje()),
  };
}

/**
 * `corpo` é o texto do modelo. As condições especiais (aluguel escalonado, carência) são da locação: só
 * entram no modelo que fala do aluguel, e não no de administração. Sem condição, o campo fica para preencher.
 */
export function camposDoContrato(c: Contrato, taxa: number, corpo = ""): Record<string, string> {
  const campos = camposDe(corpo);
  const daLocacao = campos.includes("aluguel");
  const donos = textoCoproprietarios(c);
  const ocupantes = textoOcupantes(c);
  const representa = procuradorDe(c.proprietario);
  const procurador = representa ? pessoaPorExtenso(representa) : "";
  const outrosLocatarios = pessoasPorExtenso(outrosInquilinosDe(c));
  const fiadores = pessoasPorExtenso(fiadoresDe(c));
  // o modelo que já traz o nome do fiador principal só precisa dos outros
  const fiadoresFora = campos.includes("fiador_nome") ? pessoasPorExtenso(outrosFiadoresDe(c)) : fiadores;
  const [matricula, cartorio] = [c.matricula?.trim() ?? "", c.cartorio?.trim() ?? ""];
  /** sem um campo próprio no modelo, o que está no cadastro entra nas condições especiais, para não sumir */
  const semCampo = (campo: string, valor: string, texto: string) => (valor && !campos.includes(campo) ? [`${texto}${valor}`] : []);
  const condicoes = [
    ...(daLocacao ? textoCondicoes(c) : []),
    ...semCampo("coproprietarios", donos, "Também são locadores, e assinam este contrato: "),
    ...semCampo("procurador", procurador, "O locador é representado neste contrato por procurador: "),
    ...(daLocacao
      ? [
          ...semCampo("outros_locatarios", outrosLocatarios, "Também são locatários, respondem solidariamente e assinam este contrato: "),
          ...semCampo("fiadores", fiadoresFora, "Fiadores, que respondem com o locatário e assinam este contrato: "),
          ...semCampo("ocupantes", ocupantes, "Ocupantes autorizados, além do locatário: "),
          ...semCampo("finalidade", c.finalidade ?? "", "Finalidade da locação: "),
        ]
      : []),
    ...semCampo("imovel_matricula", matricula && [matricula, cartorio].filter(Boolean).join(", "), "Matrícula do imóvel: "),
  ];
  return {
    coproprietarios: donos,
    procurador,
    ocupantes,
    outros_locatarios: outrosLocatarios,
    fiadores,
    ...camposDaPessoa("fiador", fiadoresDe(c)[0]),
    finalidade: c.finalidade ?? "",
    imovel_matricula: matricula,
    imovel_cartorio: cartorio,
    ...(condicoes.length ? { condicoes: `${condicoes.join(". ")}.` } : {}),
    ...camposDaPessoa("locador", c.proprietario),
    ...camposDaPessoa("locatario", c.inquilino),
    imovel_endereco: c.endereco,
    imovel_descricao: c.imovel,
    imovel_inscricao: c.codigos?.iptu ?? "",
    // sem valor ou sem data (imóvel ainda sem inquilino), o campo sai vazio e a minuta avisa que falta
    aluguel: c.aluguel ? brl(c.aluguel) : "",
    aluguel_extenso: c.aluguel ? valorExtenso(c.aluguel) : "",
    inicio: c.inicio ? br(c.inicio) : "",
    fim: c.fim ? br(c.fim) : "",
    prazo_meses: c.inicio && c.fim ? String(Math.round(diasEntre(c.inicio, c.fim) / 30.44)) : "",
    dia_vencimento: String(c.diaVencimento),
    indice: c.indice,
    garantia: c.garantia,
    multa_pct: num(c.multaPct),
    juros_mes: num(c.jurosMes),
    taxa_adm: num(taxa),
    data_extenso: porExtenso(hoje()),
  };
}
