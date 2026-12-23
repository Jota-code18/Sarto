import { describe, expect, it } from "vitest";
import { comDesconto, condicoesComDesconto, erroDosDescontos, mesmosDescontos, pctTexto } from "./descontos";

describe("condições com desconto", () => {
  it("só o que está preenchido vira condição, com o nome que aparece na reserva", () => {
    expect(condicoesComDesconto(undefined)).toEqual([]);
    expect(condicoesComDesconto({})).toEqual([]);
    expect(condicoesComDesconto({ vista: 10, parcelas: 6, vezes: 10, semCorrecao: true, fluxo: 3, parte: 40 })).toEqual([
      { nome: "À vista", tipo: "vista", pct: 10 },
      { nome: "Em 10 parcelas", tipo: "parcelas", pct: 6, vezes: 10, semCorrecao: true },
      { nome: "Fluxo de 40% à vista", tipo: "fluxo", pct: 3, parte: 40 },
    ]);
    // sem dizer em quantas vezes ou quanto à vista, a condição não existe
    expect(condicoesComDesconto({ parcelas: 6, fluxo: 3 })).toEqual([]);
    expect(condicoesComDesconto({ vista: 0, parcelas: 0, vezes: 10, fluxo: 0, parte: 40 })).toEqual([]);
    expect(condicoesComDesconto({ parcelas: 6, vezes: 10 })).toEqual([{ nome: "Em 10 parcelas", tipo: "parcelas", pct: 6, vezes: 10 }]);
  });
  it("calcula em reais e centavos; sem desconto, o preço fica igual", () => {
    expect(comDesconto(200000, 10)).toBe(180000);
    expect(comDesconto(123457, 7)).toBe(114815.01);
    expect(comDesconto(123457.89, 0)).toBe(123457.89);
    expect(comDesconto(123457.89)).toBe(123457.89);
    expect(pctTexto(10)).toBe("10%");
    expect(pctTexto(7.5)).toBe("7,50%");
  });
  it("recusa percentual fora da faixa e condição pela metade", () => {
    expect(erroDosDescontos(undefined)).toBeNull();
    expect(erroDosDescontos({})).toBeNull();
    expect(erroDosDescontos({ vista: 0, parcelas: 0, fluxo: 0 })).toBeNull();
    expect(erroDosDescontos({ vista: 50, parcelas: 6, vezes: 2, fluxo: 3, parte: 99 })).toBeNull();
    expect(erroDosDescontos({ parcelas: 6, vezes: 120 })).toBeNull();
    for (const d of [{ vista: 50.1 }, { vista: -1 }, { vista: Number.NaN }, { parcelas: 60, vezes: 10 }, { fluxo: 51, parte: 40 }])
      expect(erroDosDescontos(d)).toMatch(/entre 0% e 50%/);
    for (const vezes of [undefined, 0, 1, 121, 2.5]) expect(erroDosDescontos({ parcelas: 6, vezes })).toMatch(/de 2 a 120/);
    for (const parte of [undefined, 0, 100]) expect(erroDosDescontos({ fluxo: 3, parte })).toMatch(/entre 1% e 99%/);
  });
  it("compara pelo que vale, não pelo que ficou em branco", () => {
    expect(mesmosDescontos(undefined, {})).toBe(true);
    expect(mesmosDescontos({ vista: 10, parcelas: 0 }, { vista: 10 })).toBe(true);
    expect(mesmosDescontos({ vista: 10 }, { vista: 11 })).toBe(false);
  });
});
