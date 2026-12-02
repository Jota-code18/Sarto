import { type Dia, diaNoMes, diasEntre, maisComp, maisDias } from "./datas";
import { novoId } from "./formato";
import type { ContaPagar, Feito, Lancamento, Secao } from "./tipos";

/**
 * Financeiro (issue #63): um só, com duas seções (geral da Sarto e locação), contas a pagar e a
 * receber e a conferência com o extrato. Só registra o que foi pago: nada de calcular encargos.
 */
export const SECOES: { id: Secao; nome: string }[] = [
  { id: "geral", nome: "Geral da Sarto" },
  { id: "locacao", nome: "Locação" },
];

/** Sugestões: a categoria é livre, estas só aparecem primeiro */
const SUGESTOES: Record<"pagar" | "receber", Record<Secao, string[]>> = {
  pagar: {
    geral: ["Contas fixas", "Suprimentos", "RH e folha", "Prestadores de serviço", "Manutenção", "Aluguel", "Água", "Energia", "Ferramentas", "Impostos", "Marketing", "Comissões"],
    locacao: ["RH e folha", "Tarifas Asaas", "Vistoria", "Comissão de locação", "Manutenção", "Prestadores de serviço", "Repasse a proprietário"],
  },
  receber: {
    geral: ["Comissão de venda", "Intermediação", "Outras receitas"],
    locacao: ["Taxa de administração", "1º aluguel e intermediação", "Multa e juros (parte da Sarto)", "Outras receitas"],
  },
};
export const CONTAS_BANCARIAS = ["Banco da Sarto", "Asaas", "Caixa do escritório"];
/** Como saiu ou entrou o dinheiro, como no Aloed */
export const FORMAS = ["PIX", "Boleto", "Transferência", "Débito automático", "Dinheiro", "Cartão de débito", "Cartão de crédito"];

/** Nem toda conta tem fornecedor: imposto, tarifa e salário se chamam pela descrição ou categoria */
export const nomeConta = (c: Pick<ContaPagar, "fornecedor" | "descricao" | "categoria">) => c.fornecedor?.trim() || c.descricao?.trim() || c.categoria?.trim() || "Sem nome";

export type Situacao = "paga" | "espera" | "atrasada" | "pendente";
/** Paga (ou recebida), esperando aprovação, atrasada ou pendente */
export function situacaoConta(c: ContaPagar, ref: Dia): Situacao {
  if (c.pagoEm) return "paga";
  if (!podeQuitar(c)) return "espera";
  return c.vencimento < ref ? "atrasada" : "pendente";
}

/** Os cartões do topo: a receber e a pagar com o vencido, os próximos 7 dias e o de hoje */
export function resumoContas(contas: ContaPagar[], ref: Dia) {
  const abertas = contas.filter((c) => !c.pagoEm);
  const soma = (xs: ContaPagar[]) => xs.reduce((a, c) => a + c.valor, 0);
  const de = (t: "pagar" | "receber") => abertas.filter((c) => tipoDe(c) === t);
  const vencidas = (xs: ContaPagar[]) => xs.filter((c) => c.vencimento < ref);
  const ate7 = maisDias(ref, 7);
  const semana = (t: "pagar" | "receber") => de(t).filter((c) => c.vencimento >= ref && c.vencimento <= ate7);
  const dia = (t: "pagar" | "receber") => de(t).filter((c) => c.vencimento === ref);
  return {
    receber: { total: soma(de("receber")), vencido: soma(vencidas(de("receber"))), nVencido: vencidas(de("receber")).length },
    pagar: { total: soma(de("pagar")), vencido: soma(vencidas(de("pagar"))), nVencido: vencidas(de("pagar")).length },
    semana: { entra: soma(semana("receber")), sai: soma(semana("pagar")), ate: ate7 },
    hoje: { receber: soma(dia("receber")), pagar: soma(dia("pagar")) },
  };
}

export const tipoDe = (c: Pick<ContaPagar, "tipo">) => c.tipo ?? "pagar";
export const secaoDe = (x: { secao?: Secao }) => x.secao ?? "geral";

export function categoriasSugeridas(tipo: "pagar" | "receber", secao: Secao, usadas: string[] = []) {
  return [...new Set([...SUGESTOES[tipo][secao], ...usadas.filter(Boolean)])];
}

/** Conta a pagar só é paga depois do sim de Pedro, Cris ou Verônica; a receber não precisa */
export const podeQuitar = (c: Pick<ContaPagar, "tipo" | "aprovada">) => tipoDe(c) === "receber" || !!c.aprovada;

/** Marcar paga (ou recebida): a conta fecha, entra um lançamento e, se repete, nasce a do mês seguinte */
export function quitar(c: ContaPagar, dia: Dia, quem?: Feito): { conta: ContaPagar; lancamento: Lancamento; proxima?: ContaPagar } {
  const sinal = tipoDe(c) === "pagar" ? -1 : 1;
  const conta: ContaPagar = { ...c, pagoEm: dia, ...(quem ? { quitadaPor: quem } : {}) };
  const lancamento: Lancamento = {
    id: novoId(),
    data: dia,
    descricao: [c.fornecedor?.trim(), c.descricao?.trim()].filter(Boolean).join(": ") || c.categoria,
    valor: sinal * Math.abs(c.valor),
    categoria: c.categoria,
    origem: "manual",
    secao: secaoDe(c),
    contaId: c.id,
  };
  if (!c.recorrente) return { conta, lancamento };
  const dia0 = Number(c.vencimento.slice(8));
  const proxima: ContaPagar = {
    ...c,
    id: novoId(),
    vencimento: diaNoMes(maisComp(c.vencimento.slice(0, 7), 1), dia0),
    pagoEm: undefined,
    aprovada: undefined,
    quitadaPor: undefined,
    anexos: undefined,
    conferidaCom: undefined,
  };
  return { conta, lancamento, proxima };
}

export interface Par {
  conta: ContaPagar;
  extrato: Lancamento;
  /** o lançamento feito ao marcar paga, que o extrato substitui */
  manual?: Lancamento;
}

const centavos = (v: number) => Math.round(v * 100);

/**
 * Conferência com o extrato: cada conta paga (ou recebida) e ainda não conferida procura no
 * extrato uma linha com o mesmo valor, na mesma direção, até 5 dias de distância.
 */
export function conferirExtrato(contas: ContaPagar[], lancamentos: Lancamento[], secao: Secao) {
  const extrato = lancamentos.filter((l) => l.origem === "extrato" && secaoDe(l) === secao);
  const livres = extrato.filter((l) => !l.contaId);
  const usados = new Set<string>();
  const pares: Par[] = [];
  const semExtrato: ContaPagar[] = [];
  const abertas = contas.filter((c) => c.pagoEm && !c.conferidaCom && secaoDe(c) === secao).sort((a, b) => (a.pagoEm ?? "").localeCompare(b.pagoEm ?? ""));
  for (const c of abertas) {
    const alvo = (tipoDe(c) === "pagar" ? -1 : 1) * centavos(Math.abs(c.valor));
    const achado = livres
      .filter((l) => !usados.has(l.id) && centavos(l.valor) === alvo && Math.abs(diasEntre(c.pagoEm as Dia, l.data)) <= 5)
      .sort((a, b) => Math.abs(diasEntre(c.pagoEm as Dia, a.data)) - Math.abs(diasEntre(c.pagoEm as Dia, b.data)))[0];
    if (!achado) {
      semExtrato.push(c);
      continue;
    }
    usados.add(achado.id);
    pares.push({ conta: c, extrato: achado, manual: lancamentos.find((l) => l.contaId === c.id && l.origem === "manual") });
  }
  return {
    pares,
    semExtrato,
    /** linhas do extrato sem conta: revisar a categoria ou criar a conta */
    soNoExtrato: livres.filter((l) => !usados.has(l.id)),
    conferidas: contas.filter((c) => c.conferidaCom && secaoDe(c) === secao),
  };
}

/** Aplica um par: o extrato fica com os dados da conta e o lançamento manual sai, para não contar duas vezes */
export function aplicarPar(p: Par): { conta: ContaPagar; extrato: Lancamento; remover?: string } {
  return {
    conta: { ...p.conta, conferidaCom: p.extrato.id },
    extrato: { ...p.extrato, contaId: p.conta.id, categoria: p.conta.categoria, secao: secaoDe(p.conta) },
    remover: p.manual?.id,
  };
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
    .reduce((a, c) => a + Math.abs(c.valor), 0);
}
