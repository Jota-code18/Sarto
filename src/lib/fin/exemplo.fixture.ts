import { contaBanco, contaCartao, contaEmprestimo, contaProprietario, PLANO } from "./plano";
import type { Titulo } from "./tipos";

/** Contas e títulos inventados para os testes do financeiro novo: nenhum dado da Sarto */
export const CONTAS = [
  ...PLANO,
  contaBanco("a", "Banco A"),
  contaBanco("b", "Banco B"),
  contaCartao("c", "Cartão"),
  contaEmprestimo("e", "Empréstimo"),
  contaProprietario("p1", "Proprietário 1"),
];

export const APROVADO = { em: "2026-12-01T10:00:00Z", por: "Sócio" };

export const titulo = (x: Partial<Titulo> = {}): Titulo => ({
  id: "t1",
  lado: "pagar",
  descricao: "Sistema",
  area: "administrativo",
  valor: 10000,
  partes: [{ contaId: "sistemas", valor: 10000 }],
  vencimento: "2026-12-10",
  competencia: "2026-12",
  situacao: "aberto",
  aprovado: APROVADO,
  ...x,
});
