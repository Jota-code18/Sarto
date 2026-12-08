import { brl } from "./formato";
import { describe, expect, it } from "vitest";
import {
  aluguelDaComp,
  aluguelVigente,
  alugueisRestantes,
  comNovoAluguel,
  condicoesDe,
  cronograma,
  lerCarencia,
  numeroDoAluguel,
  primeiraCompPaga,
  textoCondicoes,
} from "./condicoes";
import { k } from "./locacao.fixture";
import { alertasContrato, calcularRepasse, gerarCobrancas, multaRescisoria, proximoReajuste, renovar } from "./locacao";
import { REGRAS } from "./regras";
import type { Cobranca } from "./tipos";

// valores de exemplo, de nenhum contrato real
const atipico = k("a", {
  inicio: "2026-03-05",
  fim: "2029-03-05",
  pagamento: "antecipado",
  aluguel: 1000,
  carencia: [2],
  faixas: [
    { aPartirDoMes: 1, aluguel: 1000 },
    { aPartirDoMes: 13, aluguel: 1200 },
    { aPartirDoMes: 25, aluguel: 1500 },
  ],
  ultimoReajuste: "2026-03-05",
  primeiroReajuste: "2029-03-05",
  rescisoriaModo: "pct_restante",
  rescisoriaValor: 20,
  multaSemAviso: 1,
  avisoPrevioDias: 30,
  seguroVence: "2029-03-05",
  garantiaVence: "",
});
const cobranca = (comp: string, aluguel: number): Cobranca => ({
  id: comp,
  contratoId: "a",
  comp,
  vencimento: `${comp}-10`,
  aluguel,
  encargos: 0,
  extra: 0,
  extraMotivo: "",
  avisos: [],
});

describe("contrato atípico: carência e aluguel escalonado", () => {
  it("conta o nº do aluguel da primeira cobrança: no antecipado, a da assinatura", () => {
    expect(numeroDoAluguel(atipico, "2026-03")).toBe(1);
    expect(numeroDoAluguel(atipico, "2027-03")).toBe(13);
    expect(numeroDoAluguel({ inicio: "2026-03-05", pagamento: "vencido" }, "2026-04")).toBe(1);
  });
  it("cobra o valor da faixa e zera só o aluguel da carência", () => {
    expect(["2026-03", "2026-04", "2026-05", "2027-03", "2028-03"].map((c) => aluguelDaComp(atipico, c))).toEqual([1000, 0, 1000, 1200, 1500]);
    expect(gerarCobrancas([atipico], [], "2027-03", () => "x")[0].aluguel).toBe(1200);
    // carência sem encargo no boleto: nada a cobrar; com encargo, sai só o encargo
    expect(gerarCobrancas([atipico], [], "2026-04", () => "x")).toHaveLength(0);
    const comEncargo = gerarCobrancas([{ ...atipico, encargos: "no_boleto", condominio: 300, iptuMensal: 50 }], [], "2026-04", () => "x");
    expect(comEncargo.map((c) => [c.aluguel, c.encargos])).toEqual([[0, 350]]);
  });
  it("o 1º aluguel da Sarto é o primeiro pago de verdade", () => {
    expect(primeiraCompPaga(atipico)).toBe("2026-03");
    const carenciaNoPrimeiro = { ...atipico, carencia: [1, 2] };
    expect(primeiraCompPaga(carenciaNoPrimeiro)).toBe("2026-05");
    expect(calcularRepasse(cobranca("2026-05", 1000), carenciaNoPrimeiro, REGRAS, 0, "", "r").tipoTaxa).toBe("captacao");
    expect(calcularRepasse(cobranca("2026-03", 1000), atipico, REGRAS, 0, "", "r").tipoTaxa).toBe("captacao");
    expect(calcularRepasse(cobranca("2026-05", 1000), atipico, REGRAS, 0, "", "r").tipoTaxa).toBe("adm");
  });
  it("mostra o contrato em trechos para a pessoa conferir", () => {
    expect(cronograma(atipico).map((t) => [t.de, t.ate, t.carencia ? "carência" : t.aluguel])).toEqual([
      [1, 1, 1000],
      [2, 2, "carência"],
      [3, 12, 1000],
      [13, 24, 1200],
      [25, 36, 1500],
    ]);
    expect(aluguelVigente(atipico, "2026-04-10")).toBe(1000);
    expect(aluguelVigente(atipico, "2028-06-01")).toBe(1500);
  });
});

describe("contrato atípico: multa, reajuste e avisos", () => {
  it("a multa em % soma os aluguéis que faltam faixa por faixa", () => {
    // 6 aluguéis de 1.200 e 12 de 1.500
    expect(alugueisRestantes(atipico, "2027-09-05")).toBe(6 * 1200 + 12 * 1500);
    // os 16 dias que faltam do mês da saída (de 31) mais os 2 meses inteiros
    expect(alugueisRestantes(atipico, "2028-12-20")).toBeCloseTo(1500 * (16 / 31) + 2 * 1500, 1);
    expect(multaRescisoria(atipico, "2027-09-05", REGRAS).valor).toBe(0.2 * (6 * 1200 + 12 * 1500));
    // sem o aviso prévio: mais um aluguel, o que vale na saída
    const m = multaRescisoria(atipico, "2027-09-05", REGRAS, true);
    expect([m.rescisoria, m.aviso, m.valor]).toEqual([5040, 1200, 6240]);
  });
  it("contrato sem condição especial continua com a conta de sempre", () => {
    const comum = k("c", { inicio: "2026-01-10", fim: "2028-01-10", aluguel: 3000, rescisoriaModo: "pct_restante", rescisoriaValor: 10 });
    expect(multaRescisoria(comum, "2027-01-10", REGRAS).valor).toBe(Math.round(0.1 * 3000 * (365 / 30) * 100) / 100);
    expect(multaRescisoria(comum, "2027-01-10", REGRAS, true).aviso).toBe(0);
  });
  it("não pede reajuste antes do primeiro combinado; depois, a cada 12 meses", () => {
    expect(proximoReajuste(atipico)).toBe("2029-03-05");
    expect(proximoReajuste({ ...atipico, ultimoReajuste: "2029-03-05" })).toBe("2030-03-05");
    expect(proximoReajuste({ ultimoReajuste: "2026-03-05" })).toBe("2027-03-05");
    expect(alertasContrato(atipico, [], [], REGRAS, "2027-02-20").some((a) => a.tipo === "reajuste" && /IGP-M/.test(a.texto))).toBe(false);
  });
  it("avisa 45 dias antes de a faixa mudar", () => {
    const al = alertasContrato(atipico, [], [], REGRAS, "2027-02-01").find((a) => /escalonamento/.test(a.texto));
    expect(al?.texto).toMatch(/1\.200,00 em 32 dias/);
    expect(alertasContrato(atipico, [], [], REGRAS, "2027-01-01").some((a) => /escalonamento/.test(a.texto))).toBe(false);
  });
  it("reajuste e renovação viram a faixa dali em diante", () => {
    const r = comNovoAluguel(atipico, 1600, "2029-03-05");
    expect(r.faixas?.at(-1)).toEqual({ aPartirDoMes: 37, aluguel: 1600 });
    expect(comNovoAluguel(k("s"), 3100, "2027-01-10")).toMatchObject({ aluguel: 3100 });
    expect(comNovoAluguel(k("s"), 3100, "2027-01-10").faixas).toBeUndefined();
    const ren = renovar(atipico, "2031-03-05", 1700);
    expect(aluguelVigente(ren, "2029-06-01")).toBe(1700);
  });
  it("lê a carência como a pessoa escreve", () => {
    expect(lerCarencia("2")).toEqual([2]);
    expect(lerCarencia("2 a 4, 7")).toEqual([2, 3, 4, 7]);
    expect(lerCarencia("x, 0, -1")).toEqual([]);
  });
});

describe("condições especiais na ficha do card", () => {
  it("leva ao contrato só o que foi preenchido", () => {
    expect(condicoesDe({})).toEqual({});
    expect(condicoesDe({ carencia: [], faixas: [], avisoPrevioDias: 0, multaSemAviso: 0 })).toEqual({});
    const fx = {
      carencia: [2],
      faixas: [{ aPartirDoMes: 13, aluguel: 1200 }],
      primeiroReajuste: "2029-01-01",
      indiceSubstituto: "IPCA" as const,
      avisoPrevioDias: 30,
      multaSemAviso: 1,
    };
    const c = condicoesDe(fx);
    expect(c).toEqual(fx);
    // cópia: mudar a ficha depois não mexe no contrato
    fx.faixas[0].aluguel = 9;
    fx.carencia.push(3);
    expect(c.faixas?.[0].aluguel).toBe(1200);
    expect(c.carencia).toEqual([2]);
  });
  it("vira frases na ficha do jurídico", () => {
    expect(textoCondicoes({})).toEqual([]);
    expect(
      textoCondicoes({
        carencia: [2, 3],
        faixas: [
          { aPartirDoMes: 25, aluguel: 1500 },
          { aPartirDoMes: 13, aluguel: 1200 },
        ],
        primeiroReajuste: "2029-01-01",
        indiceSubstituto: "IPCA",
        multaSemAviso: 2,
      }),
    ).toEqual([
      "Carência: aluguel nº 2, 3",
      `Aluguel escalonado: a partir do nº 13, ${brl(1200)}; a partir do nº 25, ${brl(1500)}`,
      "Primeiro reajuste em 01/01/2029",
      "Índice substituto: IPCA",
      "Sem aviso prévio: multa de 2 aluguéis",
    ]);
    expect(textoCondicoes({ multaSemAviso: 1 })).toEqual(["Sem aviso prévio: multa de 1 aluguel"]);
  });
});
