import { describe, expect, it } from "vitest";
import { idDaVez, ocorrencias, partesDaVez, TETO_VEZES, tabelaPrice, taxaPrice, titulosAGerar } from "./compromissos";
import type { Compromisso } from "./tipos";

const aluguel: Compromisso = {
  id: "cp1",
  lado: "pagar",
  descricao: "Aluguel do escritório",
  area: "administrativo",
  contaId: "aluguel-escritorio",
  valor: 100000,
  freq: "mensal",
  inicio: "2026-12-31",
  vezes: 12,
  aprovado: { em: "2026-12-01T10:00:00Z", por: "Sócio" },
};

describe("vezes de um compromisso", () => {
  it("mensal no dia 31 respeita o fim do mês e volta ao 31", () => {
    expect(ocorrencias(aluguel, "2027-03-31").map((v) => v.vencimento)).toEqual(["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("para no número de vezes, na data pedida e no encerramento", () => {
    expect(ocorrencias(aluguel, "2030-01-01")).toHaveLength(12);
    expect(ocorrencias({ ...aluguel, vezes: undefined }, "2027-01-31")).toHaveLength(2);
    expect(ocorrencias({ ...aluguel, vezes: undefined, encerradoEm: "2027-02-01" }, "2030-01-01")).toHaveLength(2);
    // a vez do dia do encerramento ainda vale
    expect(ocorrencias({ ...aluguel, vezes: undefined, encerradoEm: "2027-01-31" }, "2030-01-01")).toHaveLength(2);
    expect(ocorrencias({ ...aluguel, vezes: undefined }, "2099-01-01")).toHaveLength(TETO_VEZES);
  });
  it("o dia âncora informado manda, mesmo começando num dia menor", () => {
    expect(ocorrencias({ ...aluguel, inicio: "2027-02-28", dia: 31 }, "2027-04-30").map((v) => v.vencimento)).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(ocorrencias({ ...aluguel, inicio: "2027-02-28" }, "2027-03-31").map((v) => v.vencimento)).toEqual(["2027-02-28", "2027-03-28"]);
  });
  it("cada vez sabe o mês a que pertence e começa de onde se pede", () => {
    const v = ocorrencias(aluguel, "2027-02-28", 2);
    expect(v.map((x) => [x.vez, x.competencia])).toEqual([
      [2, "2027-01"],
      [3, "2027-02"],
    ]);
  });
  it("semanal anda de 7 em 7 dias", () => {
    expect(ocorrencias({ ...aluguel, freq: "semanal", inicio: "2026-12-28" }, "2027-01-11").map((v) => v.vencimento)).toEqual(["2026-12-28", "2027-01-04", "2027-01-11"]);
  });
});

describe("títulos do mês aberto", () => {
  it("cria só o que vence até a data, uma vez só, já aprovado", () => {
    const novos = titulosAGerar([aluguel], [], "2026-12-31");
    expect(novos).toHaveLength(1);
    expect(novos[0]).toMatchObject({
      id: "cp1.1",
      vez: 1,
      competencia: "2026-12",
      situacao: "aberto",
      aprovado: aluguel.aprovado,
      partes: [{ contaId: "aluguel-escritorio", valor: 100000 }],
    });
    expect(titulosAGerar([aluguel], novos, "2026-12-31")).toEqual([]);
    expect(titulosAGerar([aluguel], novos, "2027-01-31").map((t) => t.id)).toEqual([idDaVez("cp1", 2)]);
  });
  it("compromisso sem aprovação gera título esperando aprovação", () => {
    const [t] = titulosAGerar([{ ...aluguel, aprovado: undefined }], [], "2026-12-31");
    expect(t.aprovado).toBeUndefined();
  });
});

describe("empréstimo pela tabela Price", () => {
  // 1.000,00 em 12 parcelas a 2% ao mês: parcela de 94,56
  it("acha a taxa a partir do que entrou, da parcela e do número de parcelas", () => {
    expect(taxaPrice(100000, 9456, 12)).toBeCloseTo(0.02, 4);
    expect(taxaPrice(120000, 10000, 12)).toBe(0);
    expect(() => taxaPrice(200000, 10000, 12)).toThrow(/somam menos/);
    expect(() => taxaPrice(0, 10000, 12)).toThrow(/precisa/);
    expect(() => taxaPrice(100000, 0, 12)).toThrow(/precisa/);
    expect(() => taxaPrice(100000, 10000, 0)).toThrow(/precisa/);
    expect(() => taxaPrice(100000, 10000, 1.5)).toThrow(/precisa/);
    // uma parcela só: a taxa sai direto da diferença
    expect(taxaPrice(100000, 110000, 1)).toBeCloseTo(0.1, 6);
  });
  it("cada parcela soma juros e amortização, a dívida zera e a soma das amortizações é o que entrou", () => {
    const t = tabelaPrice(100000, 9456, 12);
    expect(t).toHaveLength(12);
    expect(t[0]).toEqual({ vez: 1, juros: 2000, amortizacao: 7456, saldo: 92544 });
    for (const l of t) expect(l.juros + l.amortizacao).toBe(9456);
    expect(t.at(-1)?.saldo).toBe(0);
    expect(t.reduce((a, l) => a + l.amortizacao, 0)).toBe(100000);
    // juros caem a cada parcela
    expect(t[11].juros).toBeLessThan(t[0].juros);
  });
  it("a vez do empréstimo se divide entre a dívida e os juros", () => {
    const emp: Compromisso = { ...aluguel, id: "e1", contaId: "emprestimo:x", valor: 9456, vezes: 12, principal: 100000 };
    expect(partesDaVez(emp, 1)).toEqual([
      { contaId: "emprestimo:x", valor: 7456 },
      { contaId: "juros-emprestimo", valor: 2000 },
    ]);
    expect(() => partesDaVez(emp, 13)).toThrow(/não tem a parcela 13/);
    // sem juros, a parcela inteira é dívida e não aparece linha de juros zerada
    expect(partesDaVez({ ...emp, principal: 9456 * 12 }, 3)).toEqual([{ contaId: "emprestimo:x", valor: 9456 }]);
    // sem o valor que entrou, a parcela inteira vai para a conta do compromisso
    expect(partesDaVez({ ...emp, principal: undefined }, 1)).toEqual([{ contaId: "emprestimo:x", valor: 9456 }]);
  });
});
