import { describe, expect, it } from "vitest";
import { CONTAS } from "./exemplo.fixture";
import { classificacoes, classificar, estornar, LancamentoInvalido, podeClassificarEm } from "./lancamentos";
import { resultadoDoMes, saldos } from "./mes";
import type { Conta, Evento } from "./tipos";

/** um movimento do extrato que entrou sem categoria: o banco de um lado, "a classificar" do outro */
const movimento = (id: string, valor: number, x: Partial<Evento> = {}): Evento => ({
  id,
  tipo: "ajuste",
  data: "2026-12-05",
  competencia: "2026-12",
  descricao: "Pix enviado",
  area: "administrativo",
  partidas: [
    { contaId: "banco:a", valor: -valor },
    { contaId: "a-classificar", valor },
  ],
  chave: `extrato:${id}`,
  por: "Painel",
  ...x,
});
const conta = (id: string) => CONTAS.find((c) => c.id === id) as Conta;
const base = { data: "2026-12-18", por: "Cris", pedido: "p1" };

describe("classificar movimento do extrato", () => {
  it("saída vira despesa no mês do movimento e o banco não muda", () => {
    const m = movimento("m1", 5000);
    const c = classificar(m, { contaId: "sistemas", area: "administrativo" }, { ...base, id: "c1" }, CONTAS);
    expect(c).toMatchObject({ tipo: "ajuste", data: "2026-12-05", competencia: "2026-12", descricao: "Pix enviado", chave: "classificar:m1:p1" });
    expect(c.partidas).toEqual([
      { contaId: "sistemas", valor: 5000 },
      { contaId: "a-classificar", valor: -5000 },
    ]);
    const s = saldos([m, c], CONTAS);
    expect(s.get("banco:a")).toBe(-5000);
    expect(s.get("a-classificar") ?? 0).toBe(0);
    const r = resultadoDoMes([m, c], [], CONTAS, "2026-12");
    expect(r.despesas.find((l) => l.contaId === "sistemas")?.realizado).toBe(5000);
  });

  it("entrada vira receita pelo crédito, com a área e o nome escolhidos", () => {
    const m = movimento("m2", -30000, { descricao: "Pix recebido" });
    const c = classificar(m, { contaId: "comissao-venda-lote", area: "vendas", descricao: "Comissão do lote" }, base, CONTAS);
    expect(c.partidas).toEqual([
      { contaId: "comissao-venda-lote", valor: -30000 },
      { contaId: "a-classificar", valor: 30000 },
    ]);
    expect(c).toMatchObject({ area: "vendas", descricao: "Comissão do lote" });
  });

  it("saída não vira receita, entrada não vira despesa, e banco, abertura ou a própria conta não servem", () => {
    expect(podeClassificarEm(conta("sistemas"), 100)).toBe(true);
    expect(podeClassificarEm(conta("taxa-administracao"), 100)).toBe(false);
    expect(podeClassificarEm(conta("taxa-administracao"), -100)).toBe(true);
    expect(podeClassificarEm(conta("sistemas"), -100)).toBe(false);
    expect(podeClassificarEm(conta("distribuicao-lucros"), 100)).toBe(true);
    expect(podeClassificarEm(conta("emprestimo:e"), 100)).toBe(true);
    for (const id of ["banco:b", "cartao:c", "saldos-iniciais", "a-classificar"]) expect(podeClassificarEm(conta(id), 100)).toBe(false);
    expect(() => classificar(movimento("m3", 100), { contaId: "taxa-administracao", area: "locacao" }, base, CONTAS)).toThrow(LancamentoInvalido);
  });

  it("movimento que não passou por 'a classificar' não se classifica", () => {
    const transf: Evento = {
      ...movimento("t1", 100),
      partidas: [
        { contaId: "banco:a", valor: -100 },
        { contaId: "banco:b", valor: 100 },
      ],
    };
    expect(() => classificar(transf, { contaId: "sistemas", area: "administrativo" }, base, CONTAS)).toThrow("não está a classificar");
  });

  it("mês fechado: conta no primeiro mês aberto, marcado com o mês do movimento, no dia de hoje", () => {
    const m = movimento("m4", 700, { data: "2026-11-28", competencia: "2026-11" });
    const c = classificar(m, { contaId: "sistemas", area: "administrativo" }, base, CONTAS, "2026-11");
    expect(c).toMatchObject({ data: "2026-12-18", competencia: "2026-12", referente: "2026-11" });
  });

  it("lista o que falta e o que já foi; estornar a classificação devolve o movimento para a lista", () => {
    const m1 = movimento("m1", 5000);
    const m2 = movimento("m2", 800);
    const outro: Evento = {
      ...movimento("x", 1),
      partidas: [
        { contaId: "banco:a", valor: -1 },
        { contaId: "sistemas", valor: 1 },
      ],
    };
    const c = classificar(m1, { contaId: "sistemas", area: "administrativo" }, { ...base, id: "c1" }, CONTAS);
    expect(classificacoes([m1, m2, outro, c])).toEqual(
      new Map([
        ["m1", { contaId: "sistemas", eventoId: "c1" }],
        ["m2", null],
      ]),
    );
    const desfeito = estornar(c, { data: "2026-12-18", por: "Cris", id: "e1" }, CONTAS);
    expect(classificacoes([m1, m2, c, desfeito]).get("m1")).toBeNull();
    // estornado o próprio movimento, ele sai da lista
    expect(classificacoes([m2, estornar(m2, { data: "2026-12-18", por: "Cris" }, CONTAS)]).size).toBe(0);
  });
});
