import { type Dia, diasEntre, maisDias } from "./datas";
import { novoId, semAcento } from "./formato";
import { depois, ehFrequencia } from "./recorrencia";
import type { CentroCusto, ContaPagar, Contrato, DescontarDe, Feito, Lancamento, Repete, Secao, TipoPessoa, Venda } from "./tipos";

/**
 * Financeiro (issues #63 e #75): um só, com três seções (geral da Sarto, locação e vendas),
 * contas a pagar e a receber, saldo por conta bancária, fluxo de caixa e DRE.
 */
export const SECOES: { id: Secao; nome: string }[] = [
  { id: "geral", nome: "Geral da Sarto" },
  { id: "locacao", nome: "Locação" },
  { id: "vendas", nome: "Vendas" },
];

/** Tipos de venda efetuada: cada um vira uma categoria de receita da seção de vendas */
export const TIPOS_VENDA = ["Imóvel usado", "Lançamento", "Lote", "Comercial", "Rural", "Com permuta", "Em parceria"];
export const categoriaDaVenda = (tipo?: string) => `Comissão de venda: ${(tipo || "Imóvel usado").toLowerCase()}`;

interface Categoria {
  nome: string;
  grupo: string;
  /** dinheiro que só passa pela Sarto: entra no caixa, fica fora do resultado e da DRE */
  transitoria?: boolean;
}
const grupo = (nome: string, itens: string[], transitoria?: boolean): Categoria[] => itens.map((i) => ({ nome: i, grupo: nome, ...(transitoria ? { transitoria } : {}) }));
const TRANSITORIAS = [
  "Aluguel (transitório)",
  "Condomínio",
  "IPTU",
  "Água",
  "Luz",
  "Seguro incêndio",
  "Seguro fiança",
  "Fundo de reserva ou obra",
  "Taxa de lixo",
  "Reembolso de terceiros",
  "Outras transitórias",
];

/** Plano de contas, revisado a partir do ERP do JetImob. A categoria continua livre. */
const PLANO: Record<"pagar" | "receber", Record<Secao, Categoria[]>> = {
  receber: {
    geral: [...grupo("Receitas não operacionais", ["Aporte de sócio", "Rendimento de aplicação", "Reembolso", "Outras receitas"])],
    locacao: [
      ...grupo("Receitas de aluguel", [
        "Taxa de administração",
        "Intermediação",
        "1º aluguel e intermediação",
        "Multa e juros (parte da Sarto)",
        "Taxa de vistoria",
        "Tarifa de assinatura eletrônica",
        "Taxa de transferência bancária",
        "Outras receitas de aluguel",
      ]),
      ...grupo("Entradas transitórias", ["Repasse a proprietário", ...TRANSITORIAS], true),
    ],
    vendas: [
      ...grupo("Receitas de venda", [...TIPOS_VENDA.map(categoriaDaVenda), "Intermediação de venda", "Avaliação de imóvel", "Outras receitas de venda"]),
      ...grupo("Entradas transitórias", ["Sinal a repassar", "Comissão de parceiro a repassar"], true),
    ],
  },
  pagar: {
    geral: [
      ...grupo("Despesas fixas", ["Contas fixas", "Aluguel", "Água", "Energia", "Internet e telefone", "Ferramentas", "Contabilidade"]),
      ...grupo("Despesas com pessoal", ["RH e folha", "Pró-labore", "Benefícios", "Comissões"]),
      ...grupo("Despesas administrativas", ["Suprimentos", "Manutenção", "Prestadores de serviço", "Impostos", "Tarifas bancárias", "Marketing"]),
    ],
    locacao: [
      ...grupo("Custos operacionais de aluguel", ["Comissão de locação", "Vistoria", "Tarifas Asaas", "Manutenção", "Prestadores de serviço", "Assinatura eletrônica"]),
      ...grupo("Despesas com pessoal", ["RH e folha"]),
      ...grupo("Saídas transitórias", ["Repasse a proprietário", ...TRANSITORIAS], true),
    ],
    vendas: [
      ...grupo("Custos operacionais de venda", ["Repasse de comissão", "Comissão de parceiro", "Marketing de venda", "Certidões e cartório", "Avaliação", "Despesas de venda"]),
      ...grupo("Saídas transitórias", ["Sinal repassado"], true),
    ],
  },
};

const PLANO_TODO = (["pagar", "receber"] as const).flatMap((t) => (Object.keys(PLANO[t]) as Secao[]).flatMap((s) => PLANO[t][s]));
/** Categorias antigas da locação que eram só passagem de dinheiro */
const PASSAGEM_ANTIGA = new Set(["Aluguel", "Locação", "Aluguel recebido"]);
/** Transitória depende da seção: água da locação é do inquilino, água do geral é do escritório */
export const ehTransitoria = (categoria: string, tipo: "pagar" | "receber", secao: Secao) =>
  !!PLANO[tipo][secao].find((c) => c.nome === categoria)?.transitoria || (secao === "locacao" && PASSAGEM_ANTIGA.has(categoria));
/** O grupo do plano de contas; categoria livre cai em "Outras" */
export function grupoDe(categoria: string, tipo: "pagar" | "receber", secao: Secao) {
  return (
    (PLANO[tipo][secao].find((c) => c.nome === categoria) ?? PLANO_TODO.find((c) => c.nome === categoria))?.grupo ?? (tipo === "pagar" ? "Outras despesas" : "Outras receitas")
  );
}

export const CONTAS_BANCARIAS = ["Inter", "Sicoob", "Asaas", "Caixa do escritório"];
/** Onde cada seção costuma movimentar */
export const CONTA_PADRAO: Record<Secao, string> = { geral: "Inter", locacao: "Asaas", vendas: "Sicoob" };
/** Como saiu ou entrou o dinheiro, como no Aloed */
export const FORMAS = ["PIX", "Boleto", "Transferência", "Débito automático", "Dinheiro", "Cheque", "Cartão de débito", "Cartão de crédito"];
/** De que jeito o dinheiro chega, nas contas a receber */
export const FORMAS_RECEBER = ["Comissão de venda", "Entrada de venda", "Parcelamento em cheque", "Parcela", "Sinal", "Aluguel", "Outra"];
/** Os centros de custo de sempre, enquanto a Sarto não cadastra os dela */
export const CENTROS_PADRAO: CentroCusto[] = [
  { id: "administrativo", nome: "Administrativo", secao: "geral" },
  { id: "comercial", nome: "Comercial", secao: "vendas" },
  { id: "locacao", nome: "Locação", secao: "locacao" },
];
/** A seção, como o centro de custo a chama: a geral é a do administrativo */
export const SECAO_DO_CENTRO: Record<Secao, string> = { geral: "Administrativo", locacao: "Locação", vendas: "Vendas" };
const CENTRO_PADRAO: Record<Secao, string> = { geral: "Administrativo", locacao: "Locação", vendas: "Comercial" };
export const centroDe = (x: { centroCusto?: string; secao?: Secao }) => x.centroCusto || CENTRO_PADRAO[x.secao ?? "geral"];
/** Os cadastrados ou, sem cadastro, os de sempre, em ordem alfabética */
export const centrosDe = (salvos: CentroCusto[]) => (salvos.length ? salvos : CENTROS_PADRAO).toSorted((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
/** O primeiro centro de uma seção: o padrão de quem lança dentro dela */
export const centroDaSecao = (secao: Secao, centros: CentroCusto[]) => centros.find((c) => c.secao === secao)?.nome ?? CENTRO_PADRAO[secao];

/**
 * O centro de custo decide a seção: quem lança escolhe o centro e a conta (ou o lançamento) vai
 * para a seção dele. Centro que não está no cadastro mantém a seção que já tinha.
 */
export function comCentro<T extends { centroCusto?: string; secao?: Secao }>(x: T, centros: CentroCusto[]): T {
  const nome = centroDe(x);
  const secao = centros.find((c) => c.nome === nome)?.secao;
  return { ...x, centroCusto: nome, ...(secao ? { secao } : {}) };
}

/** Mudou a seção de um centro: o que é dele muda de seção junto. Devolve só o que mudou. */
export function moverCentro<T extends { centroCusto?: string; secao?: Secao }>(xs: T[], nome: string, secao: Secao): T[] {
  return xs.filter((x) => centroDe(x) === nome && secaoDe(x) !== secao).map((x) => ({ ...x, centroCusto: nome, secao }));
}

export const repeteDe = (c: Pick<ContaPagar, "repete" | "recorrente">): Repete => c.repete ?? (c.recorrente ? "mensal" : "unica");
/** Mês a que a conta pertence: o informado ou o do vencimento */
export const competenciaDe = (c: Pick<ContaPagar, "competencia" | "vencimento">) => c.competencia || c.vencimento.slice(0, 7);

/** Paga (ou recebida) depois do vencimento: o mês da conta e o do pagamento ficam registrados */
export const pagaComAtraso = (c: Pick<ContaPagar, "pagoEm" | "vencimento">) => !!c.pagoEm && c.pagoEm > c.vencimento;

/** Resultado do mês por competência: tudo que pertence ao mês, pago ou não (o caixa conta pelo dia do pagamento) */
export function resultadoDoMes(contas: ContaPagar[], mes: string) {
  const doMes = contas.filter((c) => competenciaDe(c) === mes && !ehTransitoria(c.categoria, tipoDe(c), secaoDe(c)));
  const soma = (xs: ContaPagar[]) => xs.reduce((a, c) => a + (c.baixa?.total ?? Math.abs(c.valor)), 0);
  const receitas = soma(doMes.filter((c) => tipoDe(c) === "receber"));
  const despesas = soma(doMes.filter((c) => tipoDe(c) === "pagar"));
  const emAberto = doMes.filter((c) => !c.pagoEm).length;
  return { receitas, despesas, resultado: receitas - despesas, emAberto, contas: doMes };
}

/** Como a conta aparece no caixa: quem recebe e o que é */
const descricaoDaConta = (c: Pick<ContaPagar, "fornecedor" | "descricao" | "categoria">) => [c.fornecedor?.trim(), c.descricao?.trim()].filter(Boolean).join(": ") || c.categoria;
/** Nem toda conta tem fornecedor: imposto, tarifa e salário se chamam pela descrição ou categoria */
export const nomeConta = (c: Pick<ContaPagar, "fornecedor" | "descricao" | "categoria">) => c.fornecedor?.trim() || c.descricao?.trim() || c.categoria?.trim() || "Sem nome";

export type Situacao = "paga" | "espera" | "atrasada" | "pendente";
/** Paga (ou recebida), esperando aprovação, atrasada ou pendente */
export function situacaoConta(c: ContaPagar, ref: Dia): Situacao {
  if (c.pagoEm) return "paga";
  if (!podeQuitar(c)) return "espera";
  return c.vencimento < ref ? "atrasada" : "pendente";
}

/**
 * Os cartões do topo. A receber e a pagar somam só as contas do mês escolhido (pelo mês de
 * referência): as vezes futuras de uma conta fixa ficam nos meses delas. O vencido vale para
 * qualquer mês, para nada atrasado sumir. Próximos 7 dias e hoje contam do dia de hoje.
 */
export function resumoContas(contas: ContaPagar[], ref: Dia, mes = ref.slice(0, 7)) {
  const abertas = contas.filter((c) => !c.pagoEm);
  const soma = (xs: ContaPagar[]) => xs.reduce((a, c) => a + c.valor, 0);
  const de = (t: "pagar" | "receber") => abertas.filter((c) => tipoDe(c) === t);
  const doMes = (t: "pagar" | "receber") => de(t).filter((c) => competenciaDe(c) === mes);
  const vencidas = (xs: ContaPagar[]) => xs.filter((c) => c.vencimento < ref);
  const ate7 = maisDias(ref, 7);
  const semana = (t: "pagar" | "receber") => de(t).filter((c) => c.vencimento >= ref && c.vencimento <= ate7);
  const dia = (t: "pagar" | "receber") => de(t).filter((c) => c.vencimento === ref);
  return {
    receber: { total: soma(doMes("receber")), vencido: soma(vencidas(de("receber"))), nVencido: vencidas(de("receber")).length },
    pagar: { total: soma(doMes("pagar")), vencido: soma(vencidas(de("pagar"))), nVencido: vencidas(de("pagar")).length },
    semana: { entra: soma(semana("receber")), sai: soma(semana("pagar")), ate: ate7 },
    hoje: { receber: soma(dia("receber")), pagar: soma(dia("pagar")) },
  };
}

export const tipoDe = (c: Pick<ContaPagar, "tipo">) => c.tipo ?? "pagar";
export const secaoDe = (x: { secao?: Secao }) => x.secao ?? "geral";

export function categoriasSugeridas(tipo: "pagar" | "receber", secao: Secao, usadas: string[] = []) {
  return [...new Set([...PLANO[tipo][secao].map((c) => c.nome), ...usadas.filter(Boolean)])];
}

const centavos = (v: number) => Math.round(v * 100);
const reais = (c: number) => c / 100;

/** Valor da baixa: o da conta mais juros e multa, menos o desconto, nunca negativo */
export function totalDaBaixa(valor: number, juros = 0, multa = 0, desconto = 0) {
  const pos = (n: number) => Math.max(0, Number.isFinite(n) ? n : 0);
  return reais(Math.max(0, centavos(Math.abs(valor)) + centavos(pos(juros)) + centavos(pos(multa)) - centavos(pos(desconto))));
}

/** Próximo vencimento de uma conta que repete; única e parcelada não geram a seguinte */
export function proximoVencimento(venc: Dia, repete: Repete): Dia | null {
  return ehFrequencia(repete) ? depois(venc, repete) : null;
}

/** Conta a pagar só é paga depois do sim de Pedro, Cris ou Verônica; a receber não precisa */
export const podeQuitar = (c: Pick<ContaPagar, "tipo" | "aprovada">) => tipoDe(c) === "receber" || !!c.aprovada;

export interface Baixa {
  juros?: number;
  multa?: number;
  desconto?: number;
  /** conta bancária de onde saiu ou para onde entrou */
  conta?: string;
  forma?: string;
  /** o valor de verdade de uma conta estimada (água, energia), que chegou na hora de pagar */
  valor?: number;
}

/**
 * Marcar paga (ou recebida): a conta fecha e entra um lançamento com o total. Conta de série já tem
 * as próximas criadas; a recorrente antiga, sem série, ganha a seguinte aqui.
 */
export function quitar(conta0: ContaPagar, dia: Dia, quem?: Feito, b: Baixa = {}): { conta: ContaPagar; lancamento: Lancamento; proxima?: ContaPagar } {
  const real = b.valor !== undefined && Number.isFinite(b.valor) && b.valor > 0 ? b.valor : undefined;
  const { estimado: _e, ...semEstimado } = conta0;
  const c: ContaPagar = real !== undefined ? { ...semEstimado, valor: real } : conta0.estimado ? semEstimado : conta0;
  const sinal = tipoDe(c) === "pagar" ? -1 : 1;
  const total = totalDaBaixa(c.valor, b.juros, b.multa, b.desconto);
  const acrescimo = !!(b.juros || b.multa || b.desconto);
  const contaBancaria = b.conta || c.contaBancaria;
  const conta: ContaPagar = {
    ...c,
    pagoEm: dia,
    ...(quem ? { quitadaPor: quem } : {}),
    ...(contaBancaria ? { contaBancaria } : {}),
    ...(b.forma ? { forma: b.forma } : {}),
    ...(acrescimo ? { baixa: { juros: Math.max(0, b.juros ?? 0), multa: Math.max(0, b.multa ?? 0), desconto: Math.max(0, b.desconto ?? 0), total } } : {}),
  };
  const lancamento: Lancamento = {
    id: novoId(),
    data: dia,
    descricao: descricaoDaConta(c),
    valor: sinal * total,
    categoria: c.categoria,
    origem: "manual",
    secao: secaoDe(c),
    contaId: c.id,
    centroCusto: centroDe(c),
    ...(contaBancaria ? { conta: contaBancaria } : {}),
  };
  const venc = c.serie || c.parcela ? null : proximoVencimento(c.vencimento, repeteDe(c));
  if (!venc) return { conta, lancamento };
  const proxima: ContaPagar = {
    ...c,
    id: novoId(),
    vencimento: venc,
    competencia: c.competencia ? (proximoVencimento(`${c.competencia}-01`, repeteDe(c)) ?? venc).slice(0, 7) : undefined,
    pagoEm: undefined,
    aprovada: undefined,
    quitadaPor: undefined,
    anexos: undefined,
    conferidaCom: undefined,
    baixa: undefined,
  };
  return { conta, lancamento, proxima };
}

export interface Par {
  conta: ContaPagar;
  extrato: Lancamento;
  /** o lançamento feito ao marcar paga, que o extrato substitui */
  manual?: Lancamento;
}

// palavras do texto do banco que não dizem quem pagou ou recebeu
const RUIDO = new Set(["pix", "enviado", "recebido", "pagamento", "efetuado", "transferencia", "ted", "doc", "ltda", "eireli", "para", "ref", "das", "dos"]);
/** Nomes do texto, sem acento e sem letra dobrada (Murilo e MURILLO são a mesma pessoa) */
const nomes = (t: string) =>
  new Set(
    semAcento(t)
      .split(/[^a-z]+/)
      .map((w) => w.replace(/(.)\1+/g, "$1"))
      .filter((w) => w.length >= 3 && !RUIDO.has(w)),
  );
/** Quantos nomes da conta (quem recebe, descrição) aparecem na linha do banco */
function parecenca(c: Pick<ContaPagar, "fornecedor" | "descricao">, l: Pick<Lancamento, "descricao" | "banco">) {
  const daConta = nomes(`${c.fornecedor ?? ""} ${c.descricao ?? ""}`);
  return [...nomes(l.banco ?? l.descricao)].filter((w) => daConta.has(w)).length;
}

/**
 * Conferência com o extrato: cada conta paga (ou recebida) e ainda não conferida procura no
 * extrato uma linha com o mesmo valor, na mesma direção, até 5 dias de distância. Quando o valor
 * se repete, ganha a linha do banco com o nome de quem recebeu; depois, a data mais perto.
 * A tela não importa mais OFX: isto fica para quando o banco for ligado por API e as linhas chegarem sozinhas.
 */
/** Sem seção, confere a Sarto inteira (a visão Geral) */
export function conferirExtrato(contas: ContaPagar[], lancamentos: Lancamento[], secao?: Secao) {
  const naSecao = (x: { secao?: Secao }) => !secao || secaoDe(x) === secao;
  const extrato = lancamentos.filter((l) => l.origem === "extrato" && naSecao(l));
  const livres = extrato.filter((l) => !l.contaId);
  const abertas = contas.filter((c) => c.pagoEm && !c.conferidaCom && naSecao(c)).sort((a, b) => (a.pagoEm ?? "").localeCompare(b.pagoEm ?? ""));
  // todos os casamentos possíveis, do mais provável ao menos provável; cada conta e cada linha entram uma vez
  const candidatos = abertas.flatMap((c, ordem) => {
    const alvo = (tipoDe(c) === "pagar" ? -1 : 1) * centavos(c.baixa?.total ?? Math.abs(c.valor));
    return livres
      .filter((l) => centavos(l.valor) === alvo && Math.abs(diasEntre(c.pagoEm as Dia, l.data)) <= 5)
      .map((l) => ({ c, l, ordem, nome: parecenca(c, l), dias: Math.abs(diasEntre(c.pagoEm as Dia, l.data)) }));
  });
  candidatos.sort((a, b) => b.nome - a.nome || a.dias - b.dias || a.ordem - b.ordem);
  const usados = new Set<string>();
  const achados = new Map<string, Lancamento>();
  for (const x of candidatos) {
    if (usados.has(x.l.id) || achados.has(x.c.id)) continue;
    usados.add(x.l.id);
    achados.set(x.c.id, x.l);
  }
  const pares: Par[] = [];
  const semExtrato: ContaPagar[] = [];
  for (const c of abertas) {
    const achado = achados.get(c.id);
    if (!achado) semExtrato.push(c);
    else pares.push({ conta: c, extrato: achado, manual: lancamentos.find((l) => l.contaId === c.id && l.origem === "manual") });
  }
  return {
    pares,
    semExtrato,
    /** linhas do extrato sem conta: revisar a categoria ou criar a conta */
    soNoExtrato: livres.filter((l) => !usados.has(l.id)),
    conferidas: contas.filter((c) => c.conferidaCom && naSecao(c)),
  };
}

/**
 * Aplica um par: o extrato fica com os dados da conta (a descrição que a Sarto escreveu; o texto do
 * banco segue em `banco`) e o lançamento manual sai, para não contar duas vezes
 */
export function aplicarPar(p: Par): { conta: ContaPagar; extrato: Lancamento; remover?: string } {
  return {
    conta: { ...p.conta, conferidaCom: p.extrato.id },
    extrato: {
      ...p.extrato,
      descricao: descricaoDaConta(p.conta),
      banco: p.extrato.banco ?? p.extrato.descricao,
      contaId: p.conta.id,
      categoria: p.conta.categoria,
      secao: secaoDe(p.conta),
      centroCusto: centroDe(p.conta),
      ...(p.conta.contaBancaria && !p.extrato.conta ? { conta: p.conta.contaBancaria } : {}),
    },
    remover: p.manual?.id,
  };
}

/**
 * Excluir é excluir: a conta sai e leva o lançamento que o painel fez para ela. A linha do extrato
 * é dinheiro que passou no banco: fica, solta da conta e com o texto do banco, em "No extrato sem conta".
 */
export function excluirConta(c: Pick<ContaPagar, "id">, lancamentos: Lancamento[]): { remover: string[]; soltar: Lancamento[] } {
  const dela = lancamentos.filter((l) => l.contaId === c.id);
  return {
    remover: dela.filter((l) => l.origem !== "extrato").map((l) => l.id),
    soltar: dela.filter((l) => l.origem === "extrato").map(({ contaId, ...l }) => ({ ...l, descricao: l.banco ?? l.descricao })),
  };
}

/** Lançamento excluído: a conta que tinha sido conferida com ele volta para a conferência */
export function excluirLancamento(l: Pick<Lancamento, "id">, contas: ContaPagar[]): ContaPagar[] {
  return contas.filter((c) => c.conferidaCom === l.id).map(({ conferidaCom, ...c }) => c);
}

/** Total pago a cada fornecedor do cadastro, pelo id ou, nas contas antigas, pelo nome */
export function pagoPorPessoa(contas: ContaPagar[], pessoa: { id: string; nome: string }, desde: Dia) {
  return contas
    .filter(
      (c) =>
        tipoDe(c) === "pagar" &&
        c.pagoEm &&
        c.pagoEm >= desde &&
        (c.pessoaId === pessoa.id || (!c.pessoaId && c.fornecedor.trim().toLowerCase() === pessoa.nome.trim().toLowerCase())),
    )
    .reduce((a, c) => a + (c.baixa?.total ?? Math.abs(c.valor)), 0);
}

/**
 * Corrige a data em que a conta foi paga: o lançamento do caixa vai junto, porque o dinheiro
 * saiu (ou entrou) nesse dia. Vencimento e mês de referência não mudam. Conta conferida no
 * extrato não muda: vale a data do banco.
 */
export function corrigirPagamento(c: ContaPagar, lancamentos: Lancamento[], dia: Dia): { conta: ContaPagar; lancamento?: Lancamento } | null {
  if (!c.pagoEm || c.conferidaCom || !/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia === c.pagoEm) return null;
  const l = lancamentos.find((x) => x.contaId === c.id && x.origem === "manual");
  return { conta: { ...c, pagoEm: dia }, ...(l ? { lancamento: { ...l, data: dia } } : {}) };
}

/**
 * Conta já paga, editada depois: o lançamento do caixa acompanha. O lançamento feito pelo painel
 * recebe valor, descrição, categoria, seção, centro e conta bancária; a linha do extrato só a
 * classificação, porque valor e data são os do banco. Devolve só o que mudou.
 */
export function acompanharLancamento(c: ContaPagar, lancamentos: Lancamento[]): { conta: ContaPagar; lancamento?: Lancamento } {
  if (!c.pagoEm) return { conta: c };
  const baixa = c.baixa ? { ...c.baixa, total: totalDaBaixa(c.valor, c.baixa.juros, c.baixa.multa, c.baixa.desconto) } : undefined;
  const conta: ContaPagar = baixa ? { ...c, baixa } : c;
  const l = lancamentos.find((x) => x.contaId === c.id && x.origem !== "extrato") ?? lancamentos.find((x) => x.contaId === c.id);
  if (!l) return { conta };
  const classe = { categoria: c.categoria, secao: secaoDe(c), centroCusto: centroDe(c) };
  const n: Lancamento =
    l.origem === "extrato"
      ? { ...l, ...classe, descricao: descricaoDaConta(c), banco: l.banco ?? l.descricao }
      : {
          ...l,
          ...classe,
          valor: (tipoDe(c) === "pagar" ? -1 : 1) * (baixa?.total ?? Math.abs(c.valor)),
          descricao: descricaoDaConta(c),
          ...(c.contaBancaria ? { conta: c.contaBancaria } : {}),
        };
  const mudou = (Object.keys(n) as (keyof Lancamento)[]).some((k) => n[k] !== l[k]);
  return { conta, ...(mudou ? { lancamento: n } : {}) };
}

export const DESCONTAR_DE: { id: DescontarDe; nome: string }[] = [
  { id: "proprietario", nome: "Proprietário" },
  { id: "inquilino", nome: "Inquilino" },
  { id: "comprador", nome: "Comprador" },
];

/** Despesas pagas pela Sarto por outra pessoa e ainda não descontadas dela, da mais antiga */
export function aDescontar(contas: ContaPagar[]): ContaPagar[] {
  return contas.filter((c) => tipoDe(c) === "pagar" && c.descontar && !c.descontar.feito).sort((a, b) => (a.pagoEm ?? a.vencimento).localeCompare(b.pagoEm ?? b.vencimento));
}

/** De quem descontar, pelo contrato ou pela venda ligados: dono e inquilino do contrato; comprador e vendedor da venda */
export function nomeParaDescontar(de: DescontarDe, contrato?: Pick<Contrato, "proprietario" | "inquilino">, venda?: Pick<Venda, "comprador" | "vendedor">): string {
  if (de === "inquilino") return contrato?.inquilino?.nome ?? "";
  if (de === "comprador") return venda?.comprador?.nome ?? "";
  return contrato?.proprietario?.nome || venda?.vendedor?.nome || "";
}

/** Quem recebe ou paga a conta: um corretor ou uma pessoa do cadastro, com o tipo dela */
export type QuemE = "corretor" | TipoPessoa;
export const QUEM_E: { id: QuemE; nome: string }[] = [
  { id: "fornecedor", nome: "Fornecedor" },
  { id: "corretor", nome: "Corretor" },
  { id: "interno", nome: "Equipe interna" },
  { id: "proprietario", nome: "Proprietário" },
  { id: "inquilino", nome: "Inquilino" },
  { id: "comprador", nome: "Comprador" },
  { id: "cliente", nome: "Cliente" },
];

/**
 * Palpite de quem é, pela categoria: comissão vai para corretor, reembolso e salário para a
 * equipe, repasse para o proprietário. Receita não tem palpite: quem paga a Sarto varia.
 */
export function quemPelaCategoria(categoria: string, tipo: "pagar" | "receber"): QuemE | undefined {
  if (tipo === "receber") return undefined;
  const c = semAcento(categoria).toLowerCase();
  if (/comiss|adiantamento/.test(c)) return "corretor";
  if (/reembolso|salario|pro-labore|pro labore|folha|beneficio|ferias|(^| )rh( |$)/.test(c)) return "interno";
  if (/repasse|proprietario/.test(c)) return "proprietario";
  return "fornecedor";
}

/** Adiantamentos pagos ao corretor que ainda não foram descontados, do mais antigo ao mais novo */
export function adiantamentosEmAberto(contas: ContaPagar[], corretorId: string | undefined): ContaPagar[] {
  if (!corretorId) return [];
  return contas
    .filter((c) => c.adiantamento && c.corretorId === corretorId && c.pagoEm && !c.descontadoEm && tipoDe(c) === "pagar")
    .sort((a, b) => (a.pagoEm ?? "").localeCompare(b.pagoEm ?? ""));
}

/**
 * Desconta adiantamentos no pagamento ao corretor: entram inteiros, do mais antigo, até o valor
 * da conta. Devolve o desconto e os adiantamentos marcados com a conta em que foram descontados.
 */
export function descontarAdiantamentos(conta: ContaPagar, adiantamentos: ContaPagar[]): { desconto: number; marcados: ContaPagar[] } {
  let resta = centavos(Math.abs(conta.valor));
  const marcados: ContaPagar[] = [];
  for (const a of adiantamentos) {
    if (a.id === conta.id || conta.adiantamento) continue;
    const v = centavos(a.baixa?.total ?? Math.abs(a.valor));
    if (v <= 0 || v > resta) continue;
    resta -= v;
    marcados.push({ ...a, descontadoEm: conta.id });
  }
  return { desconto: reais(centavos(Math.abs(conta.valor)) - resta), marcados };
}

export interface Vinculo {
  id: string;
  receberAberto: number;
  pagarAberto: number;
  recebido: number;
  pago: number;
  /** adiantamentos pagos e ainda não descontados */
  adiantado: number;
  /** despesas pagas por outra pessoa, ainda não descontadas dela */
  aDescontar: number;
  contas: number;
}

/** Quanto entrou, saiu e está em aberto por corretor, venda ou contrato */
export function resumoPorVinculo(contas: ContaPagar[], chave: "corretorId" | "vendaId" | "contratoId"): Vinculo[] {
  const m = new Map<string, Vinculo>();
  for (const c of contas) {
    const id = c[chave];
    if (!id) continue;
    const v = m.get(id) ?? { id, receberAberto: 0, pagarAberto: 0, recebido: 0, pago: 0, adiantado: 0, aDescontar: 0, contas: 0 };
    const valor = centavos(c.pagoEm ? (c.baixa?.total ?? Math.abs(c.valor)) : Math.abs(c.valor));
    const receber = tipoDe(c) === "receber";
    if (!c.pagoEm) {
      if (receber) v.receberAberto += valor;
      else v.pagarAberto += valor;
    } else if (receber) v.recebido += valor;
    else v.pago += valor;
    if (c.adiantamento && c.pagoEm && !c.descontadoEm) v.adiantado += valor;
    if (c.descontar && !c.descontar.feito && !receber) v.aDescontar += valor;
    v.contas++;
    m.set(id, v);
  }
  return [...m.values()]
    .map((v) => ({
      ...v,
      receberAberto: reais(v.receberAberto),
      pagarAberto: reais(v.pagarAberto),
      recebido: reais(v.recebido),
      pago: reais(v.pago),
      adiantado: reais(v.adiantado),
      aDescontar: reais(v.aDescontar),
    }))
    .sort((a, b) => b.receberAberto + b.pagarAberto - (a.receberAberto + a.pagarAberto));
}
