import { describe, expect, it } from "vitest";
import { comPosicoes, comPrecoDaUnidade, entregaPct, faltaNaPlanta, novaCondicao, novaPosicao, numeroDa, parcelaPrice, plantaVazia, precoDa, tabelaDaPlanta } from "./planta";
import type { Planta } from "./tipos";

// empreendimento inventado: 3 andares, 2 finais, m² a R$ 8.000
const planta = (x: Partial<Planta> = {}): Planta => ({
  ...plantaVazia(),
  versao: "V1",
  de: 1,
  ate: 3,
  posicoes: [
    { final: "01", tipologia: "Studio", area: 30, varanda: 8, vista: "Rua" },
    { final: "02", tipologia: "Loft", area: 40, varanda: 0, vista: "Interna" },
  ],
  m2: 8000,
  varandaPct: 25,
  porAndarPct: 1,
  vaga: 30000,
  condicoes: [
    { ...novaCondicao(1), entrada: 10, mensais: 48, mensaisPct: 25 },
    { ...novaCondicao(2), tipo: "price", entrada: 10, mensais: 100, juros: 1 },
  ],
  ...x,
});

describe("montar a tabela sem planilha", () => {
  it("número da unidade: andar e final", () => {
    expect(numeroDa(23, "1")).toBe("2301");
    expect(numeroDa(12, "10")).toBe("1210");
    expect(numeroDa(0, "3")).toBe("03");
  });

  it("preço: (área + parte da varanda) × m², com o acréscimo por andar", () => {
    const p = planta();
    expect(precoDa(p, 1, p.posicoes[0])).toBe(256000); // (30 + 25% de 8) × 8.000
    expect(precoDa(p, 3, p.posicoes[0])).toBe(261120); // 2 andares acima: +2%
    expect(precoDa(p, 2, p.posicoes[1])).toBe(323200);
    expect(precoDa({ ...p, varandaPct: 100, porAndarPct: 0 }, 3, p.posicoes[0])).toBe(304000);
  });

  it("preço escrito à mão vale mais que o do m², e volta com null", () => {
    let p = comPrecoDaUnidade(planta(), "101", 300000.4);
    expect(p.precos).toEqual({ "101": 300000 });
    expect(precoDa(p, 1, p.posicoes[0])).toBe(300000);
    expect(precoDa(p, 2, p.posicoes[0])).toBe(258560);
    p = comPrecoDaUnidade(p, "101", null);
    expect(p.precos).toEqual({});
    expect(precoDa(p, 1, p.posicoes[0])).toBe(256000);
  });

  it("parcela pela Price", () => {
    expect(parcelaPrice(1000, 12, 1)).toBe(88.85);
    expect(parcelaPrice(1200, 12, 0)).toBe(100);
    expect(parcelaPrice(1000, 0, 1)).toBe(0);
  });

  it("gera a tabela: andares, blocos sem e com vaga e as colunas das condições", () => {
    const t = tabelaDaPlanta(planta(), "2026-12-19T12:00:00.000Z");
    expect(t.versao).toBe("V1");
    expect(t.arquivo).toBe("");
    expect(t.unidades.map((u) => u.n)).toEqual(["101", "102", "201", "202", "301", "302"]);
    const colunas = ["Valor final", "Entrada 10%", "Opção 1 · 48x", "Opção 1 · entrega 65%", "Opção 2 · 100x (Price, 1% a.m.)"];
    expect(t.blocos).toEqual([
      { nome: "Sem vaga", vaga: false, colunas },
      { nome: "Com vaga (+ R$ 30.000)", vaga: true, colunas },
    ]);
    expect(t.unidades[0]).toEqual({
      n: "101",
      pavimento: 1,
      tipologia: "Studio",
      area: 30,
      varanda: 8,
      vista: "Rua",
      precos: [
        [256000, 25600, 1333.33, 166400, 3655.47],
        [286000, 28600, 1489.58, 185900, 4083.84],
      ],
    });
  });

  it("sem vaga, um bloco só; entradas diferentes viram colunas de cada condição", () => {
    const t = tabelaDaPlanta(
      planta({
        vaga: 0,
        condicoes: [
          { ...novaCondicao(1), entrada: 10, mensais: 10, mensaisPct: 20, baloes: 2, baloesPct: 10 },
          { ...novaCondicao(2), entrada: 20, mensais: 0, mensaisPct: 0 },
        ],
      }),
      "x",
    );
    expect(t.blocos).toEqual([
      {
        nome: "Valores",
        vaga: false,
        colunas: ["Valor final", "Opção 1 · entrada 10%", "Opção 1 · 10x", "Opção 1 · 2 balões", "Opção 1 · entrega 60%", "Opção 2 · entrada 20%", "Opção 2 · entrega 80%"],
      },
    ]);
    expect(t.unidades[0].precos).toEqual([[256000, 25600, 5120, 12800, 153600, 51200, 204800]]);
  });

  it("começa vazio: sem versão, sem finais, sem condições; final e condição novos vêm preenchidos só no que dá", () => {
    expect(plantaVazia()).toEqual({ versao: "", de: 1, ate: 1, posicoes: [], m2: 0, varandaPct: 100, porAndarPct: 0, vaga: 0, condicoes: [], precos: {} });
    expect(novaPosicao(3)).toEqual({ final: "03", tipologia: "", area: 0, varanda: 0, vista: "" });
    expect(novaCondicao(2)).toEqual({ nome: "Opção 2", tipo: "parcelado", entrada: 10, mensais: 48, mensaisPct: 25, baloes: 0, baloesPct: 0, juros: 0 });
  });

  it("final com espaço vira o mesmo número", () => {
    expect(numeroDa(2, " 1 ")).toBe("201");
  });

  it("preço à mão zerado ou negativo não vale: fica o do m²", () => {
    expect(precoDa(planta({ precos: { "101": 0 } }), 1, planta().posicoes[0])).toBe(256000);
    expect(precoDa(planta({ precos: { "101": -5 } }), 1, planta().posicoes[0])).toBe(256000);
  });

  it("sem entrada, sem coluna de entrada; um balão no singular; porcentagem com vírgula", () => {
    const c = { ...novaCondicao(1), nome: " Opção 1 ", entrada: 0, mensais: 0, mensaisPct: 20, baloes: 1, baloesPct: 12.5 };
    const t = tabelaDaPlanta(planta({ condicoes: [c], vaga: 0 }), "x");
    expect(t.blocos[0].colunas).toEqual(["Valor final", "Opção 1 · 1 balão", "Opção 1 · entrega 67,5%"]);
    expect(t.unidades[0].precos).toEqual([[256000, 32000, 172800]]);
  });

  it("sem condições, só o valor final", () => {
    const t = tabelaDaPlanta(planta({ condicoes: [], vaga: 0 }), "x");
    expect(t.blocos[0].colunas).toEqual(["Valor final"]);
    expect(t.unidades[0].precos).toEqual([[256000]]);
  });

  it("quantos finais por andar: acrescenta no fim e tira os últimos", () => {
    let p = comPosicoes(plantaVazia(), 3);
    expect(p.posicoes.map((x) => x.final)).toEqual(["01", "02", "03"]);
    p = { ...p, posicoes: p.posicoes.map((x, i) => ({ ...x, tipologia: `T${i}` })) };
    p = comPosicoes(p, 1);
    expect(p.posicoes).toEqual([{ final: "01", tipologia: "T0", area: 0, varanda: 0, vista: "" }]);
    expect(comPosicoes(p, -2).posicoes).toEqual([]);
    expect(comPosicoes(p, 99).posicoes).toHaveLength(40);
  });

  it("entrega é o que sobra no parcelado; no Price, nada", () => {
    expect(entregaPct({ ...novaCondicao(1), entrada: 10, mensaisPct: 25, baloesPct: 10 })).toBe(55);
    expect(entregaPct({ ...novaCondicao(1), tipo: "price" })).toBe(0);
  });

  it("diz o que falta antes de gerar", () => {
    expect(faltaNaPlanta(planta())).toBeNull();
    const casos: [Partial<Planta>, string][] = [
      [{ ate: 0 }, "O andar final precisa ser igual ou maior que o inicial."],
      [{ de: 1, ate: 200 }, "São no máximo 120 andares."],
      [{ posicoes: [] }, "Diga quantas unidades tem cada andar."],
      [{ posicoes: [{ final: "A1", tipologia: "", area: 30, varanda: 0, vista: "" }] }, "Cada final precisa ser um número de até 2 dígitos, como 01."],
      [
        {
          posicoes: [
            { final: "1", tipologia: "", area: 30, varanda: 0, vista: "" },
            { final: "01", tipologia: "", area: 30, varanda: 0, vista: "" },
          ],
        },
        "Há finais repetidos no andar.",
      ],
      [{ posicoes: [{ final: "01", tipologia: "", area: 0, varanda: 0, vista: "" }] }, "Preencha a área privativa de cada final."],
      [{ posicoes: [{ final: "01", tipologia: "", area: 30, varanda: -1, vista: "" }] }, "A varanda não pode ser negativa."],
      [{ varandaPct: 120 }, "A parte da varanda que entra no preço vai de 0% a 100%."],
      [{ porAndarPct: 25 }, "O acréscimo por andar vai de 0% a 20%."],
      [{ vaga: -1 }, "O valor da vaga não pode ser negativo."],
      [{ m2: 0 }, "Preencha o preço do m²."],
      [{ condicoes: [{ ...novaCondicao(1), nome: " " }] }, "Dê um nome a cada condição de pagamento."],
      [{ condicoes: [novaCondicao(1), novaCondicao(1)] }, "Há condições de pagamento com o mesmo nome."],
      [{ condicoes: [{ ...novaCondicao(1), entrada: 50, mensaisPct: 60 }] }, "Na Opção 1, entrada, mensais e balões passam de 100%."],
      [{ condicoes: [{ ...novaCondicao(1), mensais: 0, mensaisPct: 20 }] }, "Na Opção 1, diga em quantas vezes vão as mensais e os balões."],
      [{ condicoes: [{ ...novaCondicao(1), baloes: 0, baloesPct: 10 }] }, "Na Opção 1, diga em quantas vezes vão as mensais e os balões."],
      [{ condicoes: [{ ...novaCondicao(1), mensaisPct: -5 }] }, "Na Opção 1, as porcentagens não podem ser negativas."],
      [{ condicoes: [{ ...novaCondicao(1), mensais: 2.5 }] }, "Na Opção 1, a quantidade de mensais e de balões precisa ser um número inteiro."],
      [{ condicoes: [{ ...novaCondicao(1), tipo: "price", mensais: 0 }] }, "Na Opção 1, as parcelas vão de 1 a 600."],
      [{ condicoes: [{ ...novaCondicao(1), tipo: "price", juros: 12 }] }, "Na Opção 1, os juros vão de 0% a 10% ao mês."],
      [{ condicoes: [{ ...novaCondicao(1), tipo: "price", entrada: 100 }] }, "Na Opção 1, a entrada não deixa nada para financiar."],
      [{ condicoes: [{ ...novaCondicao(1), entrada: 101 }] }, "Na Opção 1, a entrada vai de 0% a 100%."],
    ];
    for (const [x, erro] of casos) expect(faltaNaPlanta(planta(x)), erro).toBe(erro);
  });
});
