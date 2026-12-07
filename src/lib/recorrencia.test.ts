import { describe, expect, it } from "vitest";
import {
  aplicarNasProximas,
  completarSeries,
  confirmarValor,
  criarSerie,
  depois,
  excluirDaSerie,
  modoDe,
  nomeFrequencia,
  parcelar,
  proximasDaMesma,
  rotuloRepeticao,
} from "./recorrencia";
import type { ContaPagar } from "./tipos";

const conta = (x: Partial<ContaPagar> = {}): ContaPagar => ({
  id: "c1",
  fornecedor: "Saneago",
  categoria: "Água",
  valor: 150,
  vencimento: "2026-01-31",
  recorrente: false,
  ...x,
});

describe("datas de cada vez", () => {
  it("semanal, quinzenal e as de mês, com o dia âncora", () => {
    expect(depois("2026-01-31", "semanal")).toBe("2026-02-07");
    expect(depois("2026-01-31", "quinzenal")).toBe("2026-02-15");
    expect(depois("2026-01-31", "mensal")).toBe("2026-02-28");
    // da vez de fevereiro (28), o dia âncora 31 volta em março
    expect(depois("2026-02-28", "mensal", 1, 31)).toBe("2026-03-31");
    expect(depois("2026-01-10", "bimestral")).toBe("2026-03-10");
    expect(depois("2026-01-10", "trimestral", 2)).toBe("2026-07-10");
    expect(depois("2026-01-10", "semestral")).toBe("2026-07-10");
    expect(depois("2024-02-29", "anual")).toBe("2025-02-28");
  });
});

describe("séries", () => {
  it("com fim: todas as vezes de uma vez, numeradas, com o mesmo valor", () => {
    const xs = criarSerie(conta({ competencia: "2025-12" }), "mensal", "2026-01-01", { vezes: 4 });
    expect(xs.map((x) => [x.id, x.vencimento, x.competencia, x.serie?.n, x.serie?.de, x.valor])).toEqual([
      ["c1", "2026-01-31", "2025-12", 1, 4, 150],
      ["c1-2", "2026-02-28", "2026-01", 2, 4, 150],
      ["c1-3", "2026-03-31", "2026-02", 3, 4, 150],
      ["c1-4", "2026-04-30", "2026-03", 4, 4, 150],
    ]);
    expect(xs.every((x) => x.repete === "mensal" && x.recorrente)).toBe(true);
    expect(completarSeries(xs, "2026-12-01")).toEqual([]);
  });

  it("sem fim: cria até três meses à frente e completa quando o tempo passa, sem duplicar", () => {
    const xs = criarSerie(conta({ vencimento: "2026-01-10" }), "mensal", "2026-01-05");
    expect(xs.map((x) => x.vencimento)).toEqual(["2026-01-10", "2026-02-10", "2026-03-10"]);
    expect(completarSeries(xs, "2026-01-05")).toEqual([]);
    const mais = completarSeries(xs, "2026-02-15");
    expect(mais.map((x) => [x.id, x.vencimento])).toEqual([
      ["c1-4", "2026-04-10"],
      ["c1-5", "2026-05-10"],
    ]);
    // a nova nasce sem pagamento, aprovação nem anexos de quem veio antes
    const paga = xs.map((x) =>
      x.id === "c1-3" ? { ...x, pagoEm: "2026-04-09", aprovada: { em: "", por: "Cris" }, anexos: { nota: { chave: "k", nome: "n", em: "", por: "Cris" } } } : x,
    );
    const nova = completarSeries(paga, "2026-02-15")[0];
    expect([nova.pagoEm, nova.aprovada, nova.anexos]).toEqual([undefined, undefined, undefined]);
  });

  it("série que varia: as próximas ficam estimadas com o último valor, e o valor real vira a nova estimativa", () => {
    const xs = criarSerie(conta({ vencimento: "2026-01-10" }), "mensal", "2026-01-05", { variavel: true, vezes: 3 });
    expect(xs.map((x) => !!x.estimado)).toEqual([false, true, true]);
    const real = { ...xs[0], valor: 180 };
    expect(confirmarValor(real, xs).map((x) => [x.id, x.valor])).toEqual([
      ["c1-2", 180],
      ["c1-3", 180],
    ]);
    // a que já foi paga não muda
    const comPaga = xs.map((x) => (x.id === "c1-3" ? { ...x, pagoEm: "2026-03-10" } : x));
    expect(confirmarValor(real, comPaga).map((x) => x.id)).toEqual(["c1-2"]);
    expect(confirmarValor({ ...real, serie: undefined }, xs)).toEqual([]);
  });

  it("editar esta e as próximas leva o que mudou e o novo dia; as pagas ficam", () => {
    const xs = criarSerie(conta({ vencimento: "2026-01-10" }), "mensal", "2026-01-05", { vezes: 4 }).map((x) => (x.serie?.n === 4 ? { ...x, pagoEm: "2026-04-10" } : x));
    const antes = xs[1];
    const depoisDe = { ...antes, valor: 200, fornecedor: "Nova", vencimento: "2026-02-15" };
    const r = aplicarNasProximas(antes, depoisDe, xs);
    expect(r.map((x) => [x.id, x.valor, x.fornecedor, x.vencimento, x.serie?.dia])).toEqual([["c1-3", 200, "Nova", "2026-03-15", 15]]);
    expect(aplicarNasProximas(antes, { ...antes }, xs)).toEqual([]);
    // semanal anda os mesmos dias
    const sem = criarSerie(conta({ vencimento: "2026-01-05" }), "semanal", "2026-01-05", { vezes: 3 });
    expect(aplicarNasProximas(sem[0], { ...sem[0], vencimento: "2026-01-07" }, sem).map((x) => x.vencimento)).toEqual(["2026-01-14", "2026-01-21"]);
    // ligar "varia" marca as próximas como estimadas e desligar tira
    const liga = aplicarNasProximas(xs[0], { ...xs[0], serie: { ...(xs[0].serie as NonNullable<ContaPagar["serie"]>), variavel: true } }, xs);
    expect(liga.map((x) => x.serie?.variavel)).toEqual([true, true]);
  });

  it("excluir só esta, sendo a última de uma série sem fim, encerra a conta fixa em vez de criar a seguinte", () => {
    const xs = criarSerie(conta({ vencimento: "2026-01-10" }), "mensal", "2026-01-05");
    const ultima = xs[xs.length - 1];
    const so = excluirDaSerie(ultima, xs, "esta");
    expect(so.remover).toEqual([ultima.id]);
    // a anterior vira a última, com fim: nada nasce no mês seguinte
    expect(so.salvar.map((x) => [x.id, x.serie?.fim])).toEqual([["c1-2", true]]);
    const depoisDeExcluir = [...xs.filter((x) => x.id !== ultima.id && x.id !== "c1-2"), ...so.salvar];
    expect(completarSeries(depoisDeExcluir, "2026-06-01")).toEqual([]);
    // a única que restava, já paga ou não: sai e não volta
    const unica = { ...xs[0], pagoEm: undefined };
    expect(excluirDaSerie(unica, [unica], "esta")).toEqual({ remover: ["c1"], salvar: [] });
    // excluir uma do meio não mexe nas outras
    expect(excluirDaSerie(xs[1], xs, "esta")).toEqual({ remover: ["c1-2"], salvar: [] });
    const fim = excluirDaSerie(xs[1], xs, "proximas");
    expect(fim.remover).toEqual(["c1-2", "c1-3"]);
    expect(fim.salvar.map((x) => [x.id, x.serie?.fim])).toEqual([["c1", true]]);
    const resto = [{ ...xs[0], serie: { ...(xs[0].serie as NonNullable<ContaPagar["serie"]>), fim: true } }];
    expect(completarSeries(resto, "2026-06-01")).toEqual([]);
  });

  it("excluir a última com as anteriores pagas também encerra: nada de empurrar a conta para o mês seguinte", () => {
    const xs = criarSerie(conta({ vencimento: "2026-01-10" }), "mensal", "2026-01-05").map((x, i, todas) => (i < todas.length - 1 ? { ...x, pagoEm: x.vencimento } : x));
    const ultima = xs[xs.length - 1];
    const r = excluirDaSerie(ultima, xs, "esta");
    expect(r.remover).toEqual([ultima.id]);
    expect(r.salvar.every((x) => x.serie?.fim && x.serie.n < (ultima.serie?.n ?? 0))).toBe(true);
    expect(r.salvar.some((x) => x.vencimento > ultima.vencimento)).toBe(false);
  });
});

describe("no meio das outras contas", () => {
  it("cada série acha a sua última e as suas próximas, sem misturar com outras séries, parcelas ou contas soltas", () => {
    const a = criarSerie(conta({ id: "a", vencimento: "2026-01-10" }), "mensal", "2026-01-05", { vezes: 3 });
    const b = criarSerie(conta({ id: "b", vencimento: "2026-01-20" }), "mensal", "2026-01-05");
    const p = parcelar(conta({ id: "p", vencimento: "2026-01-15" }), 2);
    const q = parcelar(conta({ id: "q", vencimento: "2026-01-15" }), 2);
    const todas = [...[...b].reverse(), ...a, conta({ id: "solta" }), ...p, ...q];
    expect(proximasDaMesma(a[0], todas).map((x) => x.id)).toEqual(["a-2", "a-3"]);
    expect(proximasDaMesma(p[0], todas).map((x) => x.id)).toEqual(["p-p2"]);
    expect(proximasDaMesma(conta({ id: "solta" }), todas)).toEqual([]);
    // a última de b é a de maior n, mesmo fora de ordem; a com fim não cresce
    expect(completarSeries(todas, "2026-03-01").map((x) => x.id)).toEqual(["b-4", "b-5"]);
    const ultimaDeB = b[b.length - 1];
    expect(excluirDaSerie(ultimaDeB, todas, "esta").salvar.map((x) => [x.id, x.serie?.fim])).toEqual([[`b-${(ultimaDeB.serie?.n ?? 0) - 1}`, true]]);
  });

  it("vezes vazia, zero ou negativa é sem fim; a data no limite do horizonte entra", () => {
    for (const vezes of [undefined, 0, -2]) expect(criarSerie(conta({ vencimento: "2026-01-01" }), "mensal", "2025-12-30", { vezes })[0].serie?.de).toBeUndefined();
    // 30/12 + 92 dias = 01/04: a de abril entra
    expect(criarSerie(conta({ vencimento: "2026-01-01" }), "mensal", "2025-12-30").map((x) => x.vencimento)).toEqual(["2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01"]);
    expect(criarSerie(conta(), "mensal", "2026-01-01", { vezes: 1.7 })).toHaveLength(1);
    expect(criarSerie(conta(), "semanal", "2026-01-01", { vezes: 500 })).toHaveLength(120);
  });

  it("a próxima de uma despesa a descontar é descontada de novo, sem o já descontado", () => {
    const xs = criarSerie(conta({ descontar: { de: "proprietario", nome: "Dono", feito: { em: "", por: "Cris" } } }), "mensal", "2026-01-01", { vezes: 2 });
    expect(xs[1].descontar).toEqual({ de: "proprietario", nome: "Dono" });
    expect(nomeFrequencia("quinzenal")).toBe("Quinzenal");
  });
});

describe("parcelas", () => {
  it("divide em N vezes com os centavos na última", () => {
    const ps = parcelar(conta({ id: "g", valor: 1000, vencimento: "2026-01-31", competencia: "2026-01" }), 3);
    expect(ps.map((p) => [p.valor, p.vencimento, p.competencia, p.parcela?.n, p.parcela?.de, p.parcela?.grupo, p.repete])).toEqual([
      [333.33, "2026-01-31", "2026-01", 1, 3, "g", "parcelada"],
      [333.33, "2026-02-28", "2026-02", 2, 3, "g", "parcelada"],
      [333.34, "2026-03-31", "2026-03", 3, 3, "g", "parcelada"],
    ]);
    expect(ps[0].id).toBe("g");
    expect(new Set(ps.map((p) => p.id)).size).toBe(3);
    expect(parcelar(conta(), 0)).toHaveLength(1);
    expect(parcelar(conta(), 500)).toHaveLength(120);
    expect(parcelar(conta({ valor: 10 }), 2)[1].competencia).toBeUndefined();
  });

  it("valor de cada parcela e parcelas quinzenais", () => {
    const ps = parcelar(conta({ valor: 500, vencimento: "2026-01-01" }), 3, { porParcela: true, freq: "quinzenal" });
    expect(ps.map((p) => [p.valor, p.vencimento])).toEqual([
      [500, "2026-01-01"],
      [500, "2026-01-16"],
      [500, "2026-01-31"],
    ]);
    expect(proximasDaMesma(ps[0], ps).map((p) => p.parcela?.n)).toEqual([2, 3]);
    expect(excluirDaSerie(ps[1], ps, "proximas")).toEqual({ remover: [ps[1].id, ps[2].id], salvar: [] });
  });
});

describe("na tela", () => {
  it("rótulo e modo da repetição", () => {
    expect(rotuloRepeticao(conta({ parcela: { n: 2, de: 10, grupo: "g" } }))).toBe("parcela 2/10");
    expect(rotuloRepeticao(conta({ serie: { id: "s", n: 3, de: 12, freq: "mensal" } }))).toBe("mensal 3/12");
    expect(rotuloRepeticao(conta({ serie: { id: "s", n: 3, freq: "mensal", variavel: true }, estimado: true }))).toBe("mensal, conta fixa · valor estimado");
    expect(rotuloRepeticao(conta({ repete: "anual" }))).toBe("anual");
    expect(rotuloRepeticao(conta())).toBe("");
    expect([modoDe(undefined), modoDe("unica"), modoDe("parcelada"), modoDe("trimestral")]).toEqual(
      ["unica", "parcelada", "recorrente"].flatMap((m, i) => (i === 0 ? [m, m] : [m])),
    );
  });
});
