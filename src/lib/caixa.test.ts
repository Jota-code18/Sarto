import { describe, expect, it } from "vitest";
import { CATEGORIA_TRANSFERENCIA, dre, ehDeTerceiros, extratoDaConta, fluxoDeCaixa, resultadoDoCaixa, SEM_CONTA, saldosPorConta, transferir } from "./caixa";
import type { ContaPagar, Lancamento } from "./tipos";

const lan = (x: Partial<Lancamento> = {}): Lancamento => ({ id: "l", data: "2026-03-10", descricao: "", valor: 100, categoria: "Taxa de administração", origem: "manual", ...x });
const conta = (x: Partial<ContaPagar> = {}): ContaPagar => ({ id: "c", fornecedor: "", categoria: "Energia", valor: 100, vencimento: "2026-03-10", recorrente: false, ...x });

describe("saldo por conta", () => {
  it("soma o inicial e os lançamentos de cada conta e separa o que não tem conta", () => {
    const r = saldosPorConta(
      [lan({ conta: "Inter", valor: 0.1 }), lan({ conta: "Inter", valor: 0.2 }), lan({ conta: "Asaas", valor: -50 }), lan({ conta: "Banco antigo", valor: 10 }), lan({ valor: 5 })],
      { Inter: 1000, Sicoob: 200 },
    );
    const de = (c: string) => r.linhas.find((l) => l.conta === c)?.saldo;
    expect(de("Inter")).toBe(1000.3);
    expect(de("Sicoob")).toBe(200);
    expect(de("Asaas")).toBe(-50);
    expect(de("Caixa do escritório")).toBe(0);
    expect(de("Banco antigo")).toBe(10);
    expect(de(SEM_CONTA)).toBe(5);
    expect(r.total).toBe(1165.3);
    expect(saldosPorConta([]).linhas.some((l) => l.conta === SEM_CONTA)).toBe(false);
  });
});

describe("transferência entre contas", () => {
  it("gera a saída e a entrada que se apontam e não muda o total", () => {
    const t = transferir("Inter", "Sicoob", -250.5, "2026-03-01", " reserva ");
    expect(t).not.toBeNull();
    const [sai, entra] = t as [Lancamento, Lancamento];
    expect(sai).toMatchObject({ conta: "Inter", valor: -250.5, transferencia: entra.id, categoria: CATEGORIA_TRANSFERENCIA, descricao: "Transferência para Sicoob: reserva" });
    expect(entra).toMatchObject({ conta: "Sicoob", valor: 250.5, transferencia: sai.id, descricao: "Transferência de Inter: reserva" });
    expect(saldosPorConta([sai, entra]).total).toBe(0);
  });
  it("recusa mesma conta, conta vazia e valor zero", () => {
    expect(transferir("Inter", "Inter", 10, "2026-03-01")).toBeNull();
    expect(transferir("", "Inter", 10, "2026-03-01")).toBeNull();
    expect(transferir("Inter", "Asaas", 0, "2026-03-01")).toBeNull();
    expect(transferir("Inter", "Asaas", 0.001, "2026-03-01")).toBeNull();
  });
});

describe("fluxo de caixa", () => {
  it("mostra o realizado, o previsto e o saldo acumulado, sem transferências", () => {
    const [sai, entra] = transferir("Inter", "Asaas", 999, "2026-03-05") as [Lancamento, Lancamento];
    const f = fluxoDeCaixa(
      [
        conta({ id: "a", vencimento: "2026-04-05", valor: 300 }),
        conta({ id: "b", tipo: "receber", vencimento: "2026-04-20", valor: 1000 }),
        conta({ id: "p", vencimento: "2026-03-01", pagoEm: "2026-03-01" }),
      ],
      [lan({ data: "2026-02-01", valor: 50 }), lan({ data: "2026-03-02", valor: 500 }), lan({ data: "2026-03-03", valor: -100 }), sai, entra],
      ["2026-03", "2026-04"],
      1000,
    );
    expect(f).toEqual([
      { mes: "2026-03", entrou: 500, saiu: 100, aEntrar: 0, aSair: 0, saldo: 1450 },
      { mes: "2026-04", entrou: 0, saiu: 0, aEntrar: 1000, aSair: 300, saldo: 2150 },
    ]);
    expect(fluxoDeCaixa([], [], [])).toEqual([]);
  });
});

describe("DRE", () => {
  const contas = [
    conta({ id: "r1", tipo: "receber", secao: "locacao", categoria: "Taxa de administração", valor: 1000, vencimento: "2026-02-28", competencia: "2026-01", pagoEm: "2026-02-28" }),
    conta({ id: "r2", tipo: "receber", secao: "locacao", categoria: "Repasse a proprietário", valor: 5000, vencimento: "2026-01-10" }),
    conta({ id: "p1", categoria: "Energia", valor: 200, vencimento: "2026-01-15", baixa: { juros: 1, multa: 4, desconto: 0, total: 205 }, pagoEm: "2026-01-15" }),
    conta({ id: "p2", secao: "vendas", categoria: "Repasse de comissão", valor: 300, vencimento: "2026-01-20", centroCusto: "Comercial" }),
    conta({ id: "x", tipo: "receber", categoria: "Outras receitas", valor: 1, vencimento: "2025-12-31" }),
  ];
  const lancs = [
    lan({ id: "m1", data: "2026-02-28", valor: 1000, categoria: "Taxa de administração", secao: "locacao", contaId: "r1" }),
    lan({ id: "m2", data: "2026-01-15", valor: -205, categoria: "Energia", contaId: "p1" }),
    lan({ id: "av", data: "2026-01-31", valor: 80, categoria: "Comissões", origem: "comissao" }),
    lan({ id: "t1", data: "2026-01-31", valor: -10, categoria: CATEGORIA_TRANSFERENCIA, transferencia: "t2" }),
    lan({ id: "pa", data: "2026-01-31", valor: -700, categoria: "Aluguel", secao: "locacao" }),
  ];

  it("no regime de competência usa o mês da conta, paga ou não, e tira transitórias", () => {
    const d = dre(contas, lancs, "2026", "competencia");
    expect(d.receitas.map((l) => [l.categoria, l.meses[0], l.total])).toEqual([
      ["Comissões", 80, 80],
      ["Taxa de administração", 1000, 1000],
    ]);
    expect(d.despesas.find((l) => l.categoria === "Energia")?.meses[0]).toBe(205);
    expect(d.despesas.find((l) => l.categoria === "Repasse de comissão")).toMatchObject({ grupo: "Custos operacionais de venda", total: 300 });
    expect(d.despesas.some((l) => l.categoria === "Aluguel")).toBe(false);
    expect(d.resultado[0]).toBe(1080 - 505);
    expect(d.totalReceitas[1]).toBe(0);
  });

  it("no regime de caixa usa a data do lançamento", () => {
    const d = dre(contas, lancs, "2026", "caixa");
    expect(d.receitas.find((l) => l.categoria === "Taxa de administração")?.meses[1]).toBe(1000);
    expect(d.despesas.map((l) => l.categoria)).toEqual(["Energia"]);
    expect(d.resultado[0]).toBe(80 - 205);
  });

  it("filtra por centro de custo e por seção", () => {
    expect(dre(contas, lancs, "2026", "competencia", { centro: "Comercial" }).despesas.map((l) => l.categoria)).toEqual(["Repasse de comissão"]);
    expect(dre(contas, lancs, "2026", "competencia", { secao: "locacao" }).receitas.map((l) => l.categoria)).toEqual(["Taxa de administração"]);
    expect(dre(contas, lancs, "2025", "competencia").receitas.map((l) => l.categoria)).toEqual(["Outras receitas"]);
  });
});

describe("resultado pelo caixa", () => {
  const lancs = [
    lan({ id: "a", data: "2026-03-05", valor: 1000, categoria: "Taxa de administração", secao: "locacao" }),
    lan({ id: "b", data: "2026-03-05", valor: 5000, categoria: "Aluguel", secao: "locacao" }),
    lan({ id: "c", data: "2026-03-06", valor: -4500, categoria: "Repasse a proprietário", secao: "locacao" }),
    lan({ id: "d", data: "2026-03-07", valor: -200.1, categoria: "Energia" }),
    lan({ id: "e", data: "2026-03-08", valor: -0.2, categoria: "Energia" }),
    lan({ id: "f", data: "2026-03-09", valor: -300, categoria: CATEGORIA_TRANSFERENCIA, transferencia: "g", conta: "Inter" }),
    lan({ id: "g", data: "2026-03-09", valor: 300, categoria: CATEGORIA_TRANSFERENCIA, transferencia: "f", conta: "Sicoob" }),
    lan({ id: "h", data: "2026-03-10", valor: -50, categoria: "" }),
    lan({ id: "i", data: "2026-04-01", valor: 999, categoria: "Taxa de administração", secao: "locacao" }),
  ];

  it("conta só o que é da Sarto e mostra terceiros e transferências à parte", () => {
    const r = resultadoDoCaixa(lancs, "2026-03");
    expect(r.receitas).toBe(1000);
    expect(r.despesas).toBe(250.3);
    expect(r.resultado).toBe(749.7);
    expect(r.terceiros).toEqual({ entrou: 5000, saiu: 4500 });
    expect(r.transferido).toBe(300);
    expect(r.porCategoria.receitas).toEqual([{ categoria: "Taxa de administração", valor: 1000 }]);
    expect(r.porCategoria.despesas).toEqual([
      { categoria: "Energia", valor: 200.3 },
      { categoria: "Sem categoria", valor: 50 },
    ]);
  });

  it("junta a mesma categoria, ordena do maior para o menor e reconhece transferência só pela categoria", () => {
    const r = resultadoDoCaixa(
      [
        lan({ id: "1", valor: -10, categoria: "" }),
        lan({ id: "2", valor: -20, categoria: "" }),
        lan({ id: "3", valor: -40, categoria: "Energia" }),
        lan({ id: "4", valor: 500, categoria: CATEGORIA_TRANSFERENCIA }),
        lan({ id: "5", valor: -500, categoria: CATEGORIA_TRANSFERENCIA }),
        lan({ id: "6", valor: -80, categoria: "Repasse a proprietário", secao: "locacao", transferencia: "7" }),
      ],
      "2026-03",
    );
    expect(r.porCategoria.despesas).toEqual([
      { categoria: "Energia", valor: 40 },
      { categoria: "Sem categoria", valor: 30 },
    ]);
    expect(r.despesas).toBe(70);
    expect(r.transferido).toBe(500);
    expect(r.terceiros).toEqual({ entrou: 0, saiu: 0 });
  });

  it("mês sem nada dá zero", () => {
    expect(resultadoDoCaixa(lancs, "2026-02")).toMatchObject({ receitas: 0, despesas: 0, resultado: 0, transferido: 0 });
  });

  it("terceiros dependem da seção e transferência nunca é de terceiros", () => {
    expect(ehDeTerceiros(lan({ categoria: "Aluguel", secao: "locacao", valor: 10 }))).toBe(true);
    expect(ehDeTerceiros(lan({ categoria: "Aluguel", valor: -10 }))).toBe(false);
    expect(ehDeTerceiros(lan({ categoria: "Sinal a repassar", secao: "vendas", valor: 10 }))).toBe(true);
    // o sinal a repassar é entrada; a saída do mesmo nome não está no plano como transitória
    expect(ehDeTerceiros(lan({ categoria: "Sinal a repassar", secao: "vendas", valor: -10 }))).toBe(false);
    expect(ehDeTerceiros(lan({ categoria: "Sinal repassado", secao: "vendas", valor: -10 }))).toBe(true);
    expect(ehDeTerceiros(lan({ categoria: "Repasse a proprietário", secao: "locacao", valor: -10, transferencia: "x" }))).toBe(false);
  });
});

describe("extrato da conta", () => {
  const lancs = [
    lan({ id: "antes", data: "2026-02-20", valor: 100, conta: "Inter", secao: "vendas" }),
    lan({ id: "b", data: "2026-03-15", valor: -30.1, conta: "Inter" }),
    lan({ id: "a", data: "2026-03-02", valor: 50.2, conta: "Inter", secao: "locacao" }),
    lan({ id: "t", data: "2026-03-20", valor: -20, conta: "Inter", categoria: CATEGORIA_TRANSFERENCIA, transferencia: "u" }),
    lan({ id: "outra", data: "2026-03-05", valor: 999, conta: "Sicoob" }),
    lan({ id: "sem", data: "2026-03-05", valor: 7 }),
    lan({ id: "depois", data: "2026-04-01", valor: 1, conta: "Inter" }),
  ];

  it("parte do saldo inicial e do que veio antes e soma linha a linha, em ordem de data", () => {
    const r = extratoDaConta(lancs, "Inter", "2026-03", 1000);
    expect(r.abertura).toBe(1100);
    expect(r.linhas.map((x) => [x.l.id, x.saldo])).toEqual([
      ["a", 1150.2],
      ["b", 1120.1],
      ["t", 1100.1],
    ]);
    expect(r.entrou).toBe(50.2);
    expect(r.saiu).toBe(50.1);
    expect(r.fechamento).toBe(1100.1);
  });

  it("sem conta junta o que foi lançado sem conta", () => {
    const r = extratoDaConta(lancs, SEM_CONTA, "2026-03");
    expect(r.linhas.map((x) => x.l.id)).toEqual(["sem"]);
    expect(r).toMatchObject({ abertura: 0, entrou: 7, saiu: 0, fechamento: 7 });
  });
});
