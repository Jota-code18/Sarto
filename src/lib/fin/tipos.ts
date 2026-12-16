import type { Dia } from "../datas";
import type { Frequencia } from "../tipos";

/**
 * O financeiro novo (docs: Arquitetura do financeiro da Sarto). Três camadas:
 * compromisso (o futuro, aprovado uma vez), título (o que vence) e evento (o que aconteceu, no livro).
 * Todo valor é em centavos, número inteiro.
 */

/** Área da Sarto: substitui "seção" e "centro de custo" do financeiro antigo */
export type Area = "administrativo" | "locacao" | "vendas";
export const AREAS: { id: Area; nome: string }[] = [
  { id: "administrativo", nome: "Administrativo" },
  { id: "locacao", nome: "Locação" },
  { id: "vendas", nome: "Vendas" },
];

/** Dinheiro da Sarto (ativo), dívida (passivo), sócios (patrimônio), receita ou despesa */
export type Natureza = "ativo" | "passivo" | "patrimonio" | "receita" | "despesa";
/** Conta com papel especial: banco tem extrato; cartão e empréstimo são dívidas; terceiros é dinheiro de outra pessoa */
export type TipoConta = "comum" | "banco" | "cartao" | "emprestimo" | "terceiros";

export interface Conta {
  /** letras, números e - : _ . (ex.: aluguel-escritorio, banco:sicoob), até 80 */
  id: string;
  nome: string;
  natureza: Natureza;
  /** linha da DRE ou do balanço: "Ocupação", "Dívidas"... */
  grupo: string;
  tipo: TipoConta;
  /** conta-mãe: a subconta de cada proprietário fica debaixo de "Valores a repassar" */
  pai?: string;
  /** código do plano do contador, quando ele passar */
  codigoContabil?: string;
  ativa: boolean;
}

/** Quem está do outro lado: uma pessoa do cadastro (ou corretor) e o nome como apareceu */
interface Quem {
  id?: string;
  nome: string;
}

interface Vinculo {
  tipo: "venda" | "contrato" | "corretor" | "pessoa" | "imovel" | "chamado" | "cobranca" | "repasse" | "nota";
  id: string;
}

/** Uma parte do valor e a conta que ela movimenta (a parcela de empréstimo tem duas: dívida e juros) */
export interface Parte {
  contaId: string;
  valor: number;
}

type Lado = "pagar" | "receber";

interface Feito {
  em: string;
  por: string;
}

/** O que se repete ou se parcela: aluguel do escritório, empréstimo, sistema. Aprovado uma vez. */
export interface Compromisso {
  id: string;
  lado: Lado;
  descricao: string;
  area: Area;
  quem?: Quem;
  /** conta que classifica cada vez; no empréstimo, a conta da dívida */
  contaId: string;
  /** banco de onde costuma sair ou entrar */
  bancoId?: string;
  /** valor de cada vez */
  valor: number;
  freq: Frequencia;
  /** primeiro vencimento */
  inicio: Dia;
  /** dia âncora nas frequências de mês (31 não vira 28 para sempre) */
  dia?: number;
  /** quantas vezes ao todo; sem o campo, não tem fim */
  vezes?: number;
  /** empréstimo: quanto entrou no banco. Com ele a parcela se divide em dívida e juros (tabela Price) */
  principal?: number;
  aprovado?: Feito;
  /** a última vez que vale: nada nasce depois */
  encerradoEm?: Dia;
}

type Situacao = "aberto" | "quitado" | "cancelado";

/** O que vence: uma vez de um compromisso ou uma conta avulsa */
export interface Titulo {
  id: string;
  lado: Lado;
  descricao: string;
  area: Area;
  quem?: Quem;
  valor: number;
  /** soma igual ao valor */
  partes: Parte[];
  vencimento: Dia;
  /** mês a que pertence (AAAA-MM) */
  competencia: string;
  situacao: Situacao;
  compromissoId?: string;
  vez?: number;
  aprovado?: Feito;
  origem?: { tipo: string; id: string };
  vinculos?: Vinculo[];
  documento?: string;
  obs?: string;
}

/** Valor em centavos: positivo entra na conta pelo débito (ativo e despesa crescem), negativo pelo crédito */
export interface Partida {
  contaId: string;
  valor: number;
}

type TipoEvento = "abertura" | "baixa" | "transferencia" | "compra_cartao" | "entrada_emprestimo" | "estorno" | "ajuste";

/** O que aconteceu: entra no livro e nunca muda; erro se corrige com estorno */
export interface Evento {
  id: string;
  tipo: TipoEvento;
  /** dia em que o dinheiro passou (ou o fato aconteceu) */
  data: Dia;
  /** mês em que conta no resultado (AAAA-MM): nunca um mês fechado */
  competencia: string;
  /** mês a que o fato pertence, quando é anterior ao que conta ("ref. nov") */
  referente?: string;
  descricao: string;
  area: Area;
  partidas: Partida[];
  tituloId?: string;
  /** o evento que este desfaz */
  estorna?: string;
  /** chave para nunca gravar duas vezes o mesmo acontecimento (id do banco, do Asaas, da Sefin) */
  chave?: string;
  vinculos?: Vinculo[];
  por: string;
}
