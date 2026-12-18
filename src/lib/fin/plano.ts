import type { Conta, Natureza, TipoConta } from "./tipos";

/**
 * Plano de contas padrão da Sarto (gerencial, Simples Nacional). Bancos, cartões, empréstimos e a
 * subconta de cada proprietário não estão aqui: são criados para a Sarto, com os dados dela, no banco.
 */
const c = (id: string, nome: string, natureza: Natureza, grupo: string, tipo: TipoConta = "comum"): Conta => ({ id, nome, natureza, grupo, tipo, ativa: true });

export const PLANO: Conta[] = [
  // dinheiro da Sarto que está com alguém
  c("adiantamentos-corretores", "Adiantamentos a corretores", "ativo", "A receber"),
  c("despesas-a-reembolsar", "Despesas pagas por terceiros (a reembolsar)", "ativo", "A receber"),
  // dívidas que não são cartão nem empréstimo
  c("impostos-a-recolher", "Impostos a recolher", "passivo", "A pagar"),
  // dinheiro de outra pessoa guardado pela Sarto
  c("repassar-proprietarios", "Valores a repassar: proprietários", "passivo", "Valores a repassar", "terceiros"),
  c("sinal-a-repassar", "Sinal de venda a repassar", "passivo", "Valores a repassar", "terceiros"),
  // o que veio do extrato sem categoria: sai daqui pela ação Classificar
  c("a-classificar", "Movimentos do banco a classificar", "ativo", "A classificar"),
  // sócios
  c("saldos-iniciais", "Saldos iniciais", "patrimonio", "Patrimônio"),
  c("aporte-socios", "Aporte de sócio", "patrimonio", "Patrimônio"),
  c("distribuicao-lucros", "Distribuição de lucro", "patrimonio", "Patrimônio"),
  // receitas
  c("taxa-administracao", "Taxa de administração", "receita", "Locação"),
  c("primeiro-aluguel", "1º aluguel e intermediação", "receita", "Locação"),
  c("multa-juros-locacao", "Multa e juros (parte da Sarto)", "receita", "Locação"),
  c("taxas-locacao", "Taxas de vistoria, assinatura e transferência", "receita", "Locação"),
  c("comissao-venda-usado", "Comissão de venda: imóvel usado", "receita", "Vendas"),
  c("comissao-venda-lancamento", "Comissão de venda: lançamento", "receita", "Vendas"),
  c("comissao-venda-lote", "Comissão de venda: lote", "receita", "Vendas"),
  c("comissao-venda-comercial", "Comissão de venda: comercial", "receita", "Vendas"),
  c("comissao-venda-rural", "Comissão de venda: rural", "receita", "Vendas"),
  c("comissao-venda-permuta", "Comissão de venda: com permuta", "receita", "Vendas"),
  c("comissao-venda-parceria", "Comissão de venda: em parceria", "receita", "Vendas"),
  c("avaliacao-imovel", "Avaliação de imóvel", "receita", "Vendas"),
  c("rendimentos", "Rendimento de aplicação", "receita", "Outras receitas"),
  c("juros-multas-recebidos", "Juros e multas recebidos", "receita", "Outras receitas"),
  c("descontos-obtidos", "Descontos obtidos", "receita", "Outras receitas"),
  c("receitas-diversas", "Receitas diversas", "receita", "Outras receitas"),
  // despesas
  c("comissoes-corretores-venda", "Comissões de corretores (venda)", "despesa", "Custos diretos"),
  c("comissoes-corretores-locacao", "Comissões de corretores (locação)", "despesa", "Custos diretos"),
  c("comissao-gestao", "Comissão de gestão", "despesa", "Custos diretos"),
  c("parceiros", "Parceiros", "despesa", "Custos diretos"),
  c("certidoes-cartorio", "Certidões e cartório", "despesa", "Custos diretos"),
  c("vistoria", "Vistoria", "despesa", "Custos diretos"),
  c("salarios", "Salários", "despesa", "Pessoal"),
  c("encargos", "Encargos (FGTS, INSS)", "despesa", "Pessoal"),
  c("pro-labore", "Pró-labore", "despesa", "Pessoal"),
  c("beneficios", "Benefícios", "despesa", "Pessoal"),
  c("premiacoes", "Premiações", "despesa", "Pessoal"),
  c("aluguel-escritorio", "Aluguel do escritório", "despesa", "Ocupação"),
  c("agua", "Água", "despesa", "Ocupação"),
  c("energia", "Energia", "despesa", "Ocupação"),
  c("internet-telefone", "Internet e telefone", "despesa", "Ocupação"),
  c("manutencao-escritorio", "Manutenção do escritório", "despesa", "Ocupação"),
  c("sistemas", "Sistemas", "despesa", "Administrativas"),
  c("contabilidade", "Contabilidade", "despesa", "Administrativas"),
  c("impressoes-material", "Impressões e material", "despesa", "Administrativas"),
  c("reembolsos-equipe", "Reembolsos à equipe", "despesa", "Administrativas"),
  c("compras-cartao-antigas", "Compras no cartão antes do novo financeiro", "despesa", "Administrativas"),
  c("anuncios-portais", "Anúncios e portais", "despesa", "Marketing"),
  c("patrocinios", "Patrocínios", "despesa", "Marketing"),
  c("juros-emprestimo", "Juros de empréstimo", "despesa", "Financeiras"),
  c("tarifas-bancarias", "Tarifas bancárias", "despesa", "Financeiras"),
  c("tarifas-cobranca", "Tarifas de cobrança (boletos)", "despesa", "Financeiras"),
  c("multas-juros-pagos", "Multas e juros pagos", "despesa", "Financeiras"),
  c("descontos-concedidos", "Descontos concedidos", "despesa", "Financeiras"),
  c("simples-nacional", "Simples Nacional (DAS)", "despesa", "Impostos"),
];

/** Ordem dos grupos na DRE */
export const GRUPOS_DRE = ["Locação", "Vendas", "Outras receitas", "Custos diretos", "Pessoal", "Ocupação", "Administrativas", "Marketing", "Financeiras", "Impostos"] as const;

const ID = /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,79}$/;
export const idValido = (id: string) => ID.test(id);

/** Receita e despesa contam no resultado; dinheiro, dívida e sócios não */
export const noResultado = (c: Pick<Conta, "natureza">) => c.natureza === "receita" || c.natureza === "despesa";

/** Onde o dinheiro de fato está: o extrato e o "entrou e saiu" olham só estas contas */
export const ehBanco = (c: Pick<Conta, "tipo">) => c.tipo === "banco";

/**
 * Saldo como a pessoa lê: dinheiro e despesa somam o que entrou pelo débito; dívida, sócios e
 * receita, o que entrou pelo crédito. Uma dívida de R$ 100 aparece como 100, não -100.
 */
export const saldoLido = (c: Pick<Conta, "natureza">, soma: number) => (c.natureza === "ativo" || c.natureza === "despesa" ? soma : -soma);

function nova(id: string, nome: string, natureza: Natureza, grupo: string, tipo: TipoConta, pai?: string): Conta {
  if (!idValido(id)) throw new Error(`Identificador de conta inválido: ${id}`);
  return { id, nome: nome.trim(), natureza, grupo, tipo, ativa: true, ...(pai ? { pai } : {}) };
}

/** Conta de banco da Sarto (Sicoob, Inter, caixa do escritório) */
export const contaBanco = (slug: string, nome: string) => nova(`banco:${slug}`, nome, "ativo", "Disponível", "banco");
/** Cartão de crédito: a fatura é dívida até ser paga */
export const contaCartao = (slug: string, nome: string) => nova(`cartao:${slug}`, nome, "passivo", "Financiamentos", "cartao");
/** Um empréstimo: a dívida cai a cada parcela paga */
export const contaEmprestimo = (slug: string, nome: string) => nova(`emprestimo:${slug}`, nome, "passivo", "Financiamentos", "emprestimo");
/** O dinheiro de um proprietário guardado pela Sarto até o repasse */
export const contaProprietario = (pessoaId: string, nome: string) => nova(`proprietario:${pessoaId}`, nome, "passivo", "Valores a repassar", "terceiros", "repassar-proprietarios");
