import { describe, expect, it } from "vitest";
import { APROVADO, CONTAS, titulo } from "./exemplo.fixture";
import { abertura, baixar, transferir } from "./lancamentos";
import { entrouSaiu, previsao, resultadoDoMes, saldos, venceNoMes } from "./mes";
import type { Compromisso, Evento, Titulo } from "./tipos";

/**
 * Um dezembro inventado, com novembro fechado (o corte do financeiro novo):
 * abertura, uma conta de dezembro paga, uma de novembro paga em dezembro, uma transferência,
 * um aluguel recebido para o proprietário, uma conta de dezembro em aberto, uma de novembro
 * em aberto e uma de janeiro já lançada.
 */
const FECHADO = "2026-11";
const pago = (t: Titulo, data: string, contaId = "banco:a"): Evento => baixar(t, { contaId, data, por: "Cris", id: `ev-${t.id}` }, CONTAS, FECHADO);

const tDez = titulo({ id: "dez", valor: 10000, partes: [{ contaId: "sistemas", valor: 10000 }] });
const tNov = titulo({ id: "nov", descricao: "Portal", vencimento: "2026-11-26", competencia: "2026-11", valor: 4000, partes: [{ contaId: "anuncios-portais", valor: 4000 }] });
const tAluguel = titulo({
  id: "alug",
  lado: "receber",
  descricao: "Aluguel do imóvel 1",
  area: "locacao",
  valor: 50000,
  partes: [{ contaId: "proprietario:p1", valor: 50000 }],
  aprovado: undefined,
});
const tParcela = titulo({
  id: "parc",
  descricao: "Empréstimo 1/12",
  valor: 9456,
  partes: [
    { contaId: "emprestimo:e", valor: 7456 },
    { contaId: "juros-emprestimo", valor: 2000 },
  ],
  vencimento: "2026-12-20",
});
const tComissao = titulo({
  id: "com",
  lado: "receber",
  descricao: "Comissão",
  area: "vendas",
  valor: 60000,
  partes: [{ contaId: "comissao-venda-lote", valor: 60000 }],
  vencimento: "2026-12-28",
  aprovado: undefined,
});

const montarEventos = (): Evento[] => [
  abertura([{ contaId: "banco:a", valor: 300000 }], { data: "2026-12-01", por: "Cris", id: "ab" }, CONTAS),
  pago(tDez, "2026-12-10"),
  pago(tNov, "2026-12-02"),
  pago(tAluguel, "2026-12-05", "banco:b"),
  transferir("banco:a", "banco:b", 20000, { data: "2026-12-15", por: "Cris", id: "tr" }, CONTAS, FECHADO),
];
const montarTitulos = (): Titulo[] => [
  { ...tDez, situacao: "quitado" },
  { ...tNov, situacao: "quitado" },
  { ...tAluguel, situacao: "quitado" },
  tParcela,
  tComissao,
  titulo({ id: "atrasada", descricao: "Água", vencimento: "2026-11-15", competencia: "2026-11", valor: 1500, partes: [{ contaId: "agua", valor: 1500 }] }),
  titulo({ id: "jan", descricao: "Sistema jan", vencimento: "2027-01-10", competencia: "2027-01" }),
];

const eventos = () => montarEventos();
const titulos = () => montarTitulos();

describe("entrou e saiu (caixa)", () => {
  const caixa = () => entrouSaiu(eventos(), CONTAS, "2026-12");
  it("conta só o que passou nos bancos no mês, por banco; o saldo de partida não é entrada", () => {
    const c = caixa();
    expect(c.porConta.map((p) => p.contaId)).toEqual(["banco:a", "banco:b"]);
    expect(c.porConta.find((p) => p.contaId === "banco:a")).toMatchObject({ entrou: 0, saiu: 34000 });
    expect(c.porConta.find((p) => p.contaId === "banco:b")).toMatchObject({ entrou: 70000, saiu: 0 });
  });
  it("da Sarto fica sem transferência e sem dinheiro de terceiros, que aparece à parte", () => {
    const c = caixa();
    expect(c.terceiros).toEqual({ entrou: 50000, saiu: 0 });
    expect(c.sarto).toEqual({ entrou: 0, saiu: 14000 });
    expect(c.linhas.filter((l) => l.transferencia)).toHaveLength(2);
  });
  it("a conta de novembro paga em dezembro sai em dezembro, marcada ref. nov; linhas em ordem de data", () => {
    const c = caixa();
    expect(c.linhas.map((l) => l.data)).toEqual(["2026-12-02", "2026-12-05", "2026-12-10", "2026-12-15", "2026-12-15"]);
    expect(c.linhas.find((l) => l.eventoId === "ev-nov")).toMatchObject({ data: "2026-12-02", valor: -4000, referente: "2026-11" });
    expect(c.linhas.find((l) => l.eventoId === "ev-dez")?.referente).toBeUndefined();
  });
  it("outro mês não aparece", () => expect(entrouSaiu(eventos(), CONTAS, "2027-01").linhas).toEqual([]));
});

describe("vence no mês", () => {
  const vence = () => venceNoMes(titulos(), "2026-12");
  it("só o que está em aberto e vence no mês; janeiro fica fora", () => {
    const v = vence();
    expect(v.pagar.map((t) => t.id)).toEqual(["parc"]);
    expect(v.receber.map((t) => t.id)).toEqual(["com"]);
    expect(v.totais).toMatchObject({ pagar: 9456, receber: 60000 });
  });
  it("o atrasado de meses anteriores fica numa faixa própria", () => {
    const v = vence();
    expect(v.atrasados.map((t) => t.id)).toEqual(["atrasada"]);
    expect(v.totais.atrasadoPagar).toBe(1500);
  });
});

describe("resultado do mês (competência)", () => {
  const res = () => resultadoDoMes(eventos(), titulos(), CONTAS, "2026-12", FECHADO);
  const linha = (id: string) => {
    const r = res();
    return [...r.receitas, ...r.despesas].find((l) => l.contaId === id);
  };
  it("soma o que já aconteceu e o que está em aberto do mês", () => {
    expect(linha("sistemas")).toMatchObject({ realizado: 10000, previsto: 0 });
    expect(linha("comissao-venda-lote")).toMatchObject({ realizado: 0, previsto: 60000 });
    expect(linha("juros-emprestimo")).toMatchObject({ realizado: 0, previsto: 2000 });
  });
  it("o que é de antes do corte entra em dezembro, marcado com o mês de origem", () => {
    expect(linha("anuncios-portais")).toMatchObject({ realizado: 4000, referentes: ["2026-11"] });
    expect(linha("agua")).toMatchObject({ previsto: 1500, referentes: ["2026-11"] });
  });
  it("dinheiro de terceiros, dívida paga, transferência e janeiro não entram", () => {
    for (const id of ["proprietario:p1", "emprestimo:e", "banco:a", "saldos-iniciais", "sistemas-jan"]) expect(linha(id)).toBeUndefined();
    const r = res();
    expect(r.totais).toEqual({ receitas: 60000, despesas: 17500, resultado: 42500, realizado: -14000, previsto: 56500 });
    expect(r.receitas.map((l) => l.contaId)).toEqual(["comissao-venda-lote"]);
    // na ordem dos grupos da DRE: Ocupação, Administrativas, Marketing, Financeiras
    expect(r.despesas.map((l) => l.contaId)).toEqual(["agua", "sistemas", "anuncios-portais", "juros-emprestimo"]);
  });
  it("janeiro só tem o que é de janeiro", () => {
    expect(resultadoDoMes(eventos(), titulos(), CONTAS, "2027-01", FECHADO).totais.despesas).toBe(10000);
  });
});

describe("saldos", () => {
  it("cada conta como a pessoa lê", () => {
    const s = saldos(eventos(), CONTAS);
    expect(s.get("banco:a")).toBe(300000 - 10000 - 4000 - 20000);
    expect(s.get("banco:b")).toBe(70000);
    expect(s.get("proprietario:p1")).toBe(50000);
    expect(saldos(eventos(), CONTAS, "2026-12-01").get("banco:a")).toBe(300000);
  });
});

describe("próximos meses", () => {
  const sistema: Compromisso = {
    id: "s",
    lado: "pagar",
    descricao: "Sistema",
    area: "administrativo",
    contaId: "sistemas",
    valor: 10000,
    freq: "mensal",
    inicio: "2026-12-10",
    aprovado: APROVADO,
  };
  it("mostra o futuro só aqui: títulos em aberto e vezes que ainda não viraram título, sem contar duas vezes", () => {
    const ja = [titulo({ id: "s.1", compromissoId: "s", vez: 1 })];
    const p = previsao([sistema], ja, 100000, "2026-12", 3);
    expect(p).toEqual([
      { mes: "2026-12", aEntrar: 0, aSair: 10000, saldo: 90000 },
      { mes: "2027-01", aEntrar: 0, aSair: 10000, saldo: 80000 },
      { mes: "2027-02", aEntrar: 0, aSair: 10000, saldo: 70000 },
    ]);
  });
  it("conta o que entra e o que sai, ignora o que já foi quitado e as vezes antes do primeiro mês", () => {
    const aluguel: Compromisso = { ...sistema, id: "r", lado: "receber", valor: 30000, inicio: "2026-11-05" };
    const quitado = titulo({ id: "q", situacao: "quitado", vencimento: "2026-12-20", valor: 999, partes: [{ contaId: "agua", valor: 999 }] });
    const p = previsao([sistema, aluguel], [quitado], 0, "2026-12", 2);
    expect(p).toEqual([
      { mes: "2026-12", aEntrar: 30000, aSair: 10000, saldo: 20000 },
      { mes: "2027-01", aEntrar: 30000, aSair: 10000, saldo: 40000 },
    ]);
  });
  it("o atrasado entra no primeiro mês", () => {
    const p = previsao([], [titulo({ vencimento: "2026-11-01", competencia: "2026-11", valor: 500, partes: [{ contaId: "agua", valor: 500 }] })], 0, "2026-12", 1);
    expect(p[0]).toMatchObject({ aSair: 500, saldo: -500 });
  });
});
