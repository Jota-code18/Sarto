import { describe, expect, it } from "vitest";
import { abertura, baixar, compraNoCartao, conferirEvento, entradaDeEmprestimo, estornar, LancamentoInvalido, mesQueConta, transferir } from "./lancamentos";
import { CONTAS, titulo } from "./exemplo.fixture";
import type { Evento } from "./tipos";

const soma = (e: Evento) => e.partidas.reduce((a, p) => a + p.valor, 0);
const valorEm = (e: Evento, conta: string) => e.partidas.filter((p) => p.contaId === conta).reduce((a, p) => a + p.valor, 0);

describe("mês que conta no resultado", () => {
  it("mês aberto conta nele mesmo; mês fechado vai para o primeiro aberto, marcado", () => {
    expect(mesQueConta("2026-12", "2026-11")).toEqual({ competencia: "2026-12" });
    expect(mesQueConta("2026-10", "2026-11")).toEqual({ competencia: "2026-12", referente: "2026-10" });
    expect(mesQueConta("2026-10")).toEqual({ competencia: "2026-10" });
  });
});

describe("baixa de título", () => {
  it("pagar: cada parte na conta dela, o total sai do banco, e tudo fecha em zero", () => {
    const e = baixar(titulo(), { contaId: "banco:a", data: "2026-12-10", por: "Cris", id: "ev1" }, CONTAS);
    expect(e).toMatchObject({ id: "ev1", tipo: "baixa", competencia: "2026-12", tituloId: "t1", area: "administrativo" });
    expect(valorEm(e, "sistemas")).toBe(10000);
    expect(valorEm(e, "banco:a")).toBe(-10000);
    expect(soma(e)).toBe(0);
  });
  it("juros, multa e desconto vão para contas próprias e mudam o que sai do banco", () => {
    const e = baixar(titulo(), { contaId: "banco:a", data: "2026-12-12", juros: 30, multa: 200, desconto: 50, por: "Cris" }, CONTAS);
    expect(valorEm(e, "multas-juros-pagos")).toBe(230);
    expect(valorEm(e, "descontos-obtidos")).toBe(-50);
    expect(valorEm(e, "banco:a")).toBe(-10180);
    expect(soma(e)).toBe(0);
  });
  it("receber: o banco entra e a receita cresce pelo crédito", () => {
    const t = titulo({ lado: "receber", partes: [{ contaId: "comissao-venda-lote", valor: 10000 }], aprovado: undefined });
    const e = baixar(t, { contaId: "banco:b", data: "2026-12-05", multa: 100, desconto: 0, por: "Cris" }, CONTAS);
    expect(valorEm(e, "banco:b")).toBe(10100);
    expect(valorEm(e, "comissao-venda-lote")).toBe(-10000);
    expect(valorEm(e, "juros-multas-recebidos")).toBe(-100);
  });
  it("conta de mês fechado paga no mês aberto entra no mês aberto, referente ao dela", () => {
    const e = baixar(titulo({ competencia: "2026-11", vencimento: "2026-11-26" }), { contaId: "banco:a", data: "2026-12-02", por: "Cris" }, CONTAS, "2026-11");
    expect(e).toMatchObject({ competencia: "2026-12", referente: "2026-11", data: "2026-12-02" });
  });
  it("recusa o que não pode", () => {
    const b = { contaId: "banco:a", data: "2026-12-10", por: "Cris" };
    expect(() => baixar(titulo({ aprovado: undefined }), b, CONTAS)).toThrow(/aprovação/);
    expect(() => baixar(titulo({ situacao: "quitado" }), b, CONTAS)).toThrow(/não está em aberto/);
    expect(() => baixar(titulo(), { ...b, contaId: "sistemas" }, CONTAS)).toThrow(/banco/);
    expect(() => baixar(titulo({ lado: "receber" }), { ...b, contaId: "cartao:c" }, CONTAS)).toThrow(/banco/);
    expect(() => baixar(titulo({ partes: [{ contaId: "sistemas", valor: 9000 }] }), b, CONTAS)).toThrow(/partes/);
    expect(() => baixar(titulo(), { ...b, desconto: 10000 }, CONTAS)).toThrow(/zerar/);
    expect(() => baixar(titulo(), { ...b, juros: -1 }, CONTAS)).toThrow(LancamentoInvalido);
    expect(() => baixar(titulo(), { ...b, data: "2026-11-30" }, CONTAS, "2026-11")).toThrow(/fechado/);
  });
  it("despesa paga no cartão aumenta a dívida do cartão, não mexe no banco", () => {
    const e = baixar(titulo(), { contaId: "cartao:c", data: "2026-12-10", por: "Cris" }, CONTAS);
    expect(valorEm(e, "cartao:c")).toBe(-10000);
  });
  it("parcela de empréstimo: parte reduz a dívida, parte é juros", () => {
    const t = titulo({
      partes: [
        { contaId: "emprestimo:e", valor: 7456 },
        { contaId: "juros-emprestimo", valor: 2000 },
      ],
      valor: 9456,
    });
    const e = baixar(t, { contaId: "banco:a", data: "2026-12-20", por: "Cris" }, CONTAS);
    expect(valorEm(e, "emprestimo:e")).toBe(7456);
    expect(valorEm(e, "juros-emprestimo")).toBe(2000);
    expect(valorEm(e, "banco:a")).toBe(-9456);
  });
});

describe("outros acontecimentos", () => {
  const x = { data: "2026-12-03", por: "Cris" };
  it("transferência só entre bancos da Sarto", () => {
    const e = transferir("banco:a", "banco:b", 5000, x, CONTAS);
    expect(e.partidas).toEqual([
      { contaId: "banco:b", valor: 5000 },
      { contaId: "banco:a", valor: -5000 },
    ]);
    expect(() => transferir("banco:a", "banco:a", 5000, x, CONTAS)).toThrow(/diferentes/);
    expect(() => transferir("banco:a", "cartao:c", 5000, x, CONTAS)).toThrow(/entre bancos/);
  });
  it("compra no cartão: despesa no mês da compra e dívida no cartão", () => {
    const e = compraNoCartao("cartao:c", "anuncios-portais", 3000, "vendas", x, CONTAS);
    expect(e).toMatchObject({ tipo: "compra_cartao", competencia: "2026-12", area: "vendas" });
    expect(valorEm(e, "anuncios-portais")).toBe(3000);
    expect(valorEm(e, "cartao:c")).toBe(-3000);
    expect(() => compraNoCartao("banco:a", "anuncios-portais", 3000, "vendas", x, CONTAS)).toThrow(/cartão/);
  });
  it("entrada de empréstimo: banco cresce, dívida nasce, nada no resultado", () => {
    const e = entradaDeEmprestimo("banco:a", "emprestimo:e", 100000, x, CONTAS);
    expect(valorEm(e, "banco:a")).toBe(100000);
    expect(valorEm(e, "emprestimo:e")).toBe(-100000);
  });
  it("abertura: saldo de banco e dívida como a pessoa lê, a diferença em saldos iniciais", () => {
    const e = abertura(
      [
        { contaId: "banco:a", valor: 300000 },
        { contaId: "cartao:c", valor: 50000 },
        { contaId: "banco:b", valor: 0 },
      ],
      { data: "2026-12-01", por: "Cris" },
      CONTAS,
    );
    expect(e.partidas).toEqual([
      { contaId: "banco:a", valor: 300000 },
      { contaId: "cartao:c", valor: -50000 },
      { contaId: "saldos-iniciais", valor: -250000 },
    ]);
  });
  it("estorno troca o sinal, aponta o original e não se estorna", () => {
    const e = transferir("banco:a", "banco:b", 5000, { ...x, id: "ev9" }, CONTAS);
    const s = estornar(e, { data: "2026-12-04", por: "Cris" }, CONTAS);
    expect(s).toMatchObject({ tipo: "estorno", estorna: "ev9" });
    expect(s.partidas).toEqual(e.partidas.map((p) => ({ contaId: p.contaId, valor: -p.valor })));
    expect(() => estornar(s, x, CONTAS)).toThrow(/não se estorna/);
  });
});

describe("conferência do evento", () => {
  const base: Evento = {
    id: "x",
    tipo: "ajuste",
    data: "2026-12-01",
    competencia: "2026-12",
    descricao: "",
    area: "administrativo",
    por: "Cris",
    partidas: [
      { contaId: "banco:a", valor: 100 },
      { contaId: "receitas-diversas", valor: -100 },
    ],
  };
  it("aceita o que fecha em zero", () => expect(conferirEvento(base, CONTAS)).toEqual([]));
  it("recusa desequilíbrio, conta que não existe, centavo quebrado e mês fechado", () => {
    expect(conferirEvento({ ...base, partidas: [base.partidas[0], { contaId: "receitas-diversas", valor: -90 }] }, CONTAS)).toEqual(["O que sai não bate com o que entra"]);
    expect(conferirEvento({ ...base, partidas: [base.partidas[0], { contaId: "nao-existe", valor: -100 }] }, CONTAS)).toEqual(["Conta nao-existe não existe"]);
    expect(
      conferirEvento(
        {
          ...base,
          partidas: [
            { contaId: "banco:a", valor: 0.5 },
            { contaId: "receitas-diversas", valor: -0.5 },
          ],
        },
        CONTAS,
      ),
    ).toHaveLength(2);
    expect(conferirEvento({ ...base, partidas: [base.partidas[0]] }, CONTAS)).toContain("Um lançamento precisa de pelo menos duas contas");
    expect(conferirEvento(base, CONTAS, "2026-12")).toEqual(["O caixa até 2026-12 está fechado", "O resultado até 2026-12 está fechado"]);
    const inativa = CONTAS.map((c) => (c.id === "receitas-diversas" ? { ...c, ativa: false } : c));
    expect(conferirEvento(base, inativa)).toEqual(["Conta Receitas diversas está desativada"]);
  });
});
