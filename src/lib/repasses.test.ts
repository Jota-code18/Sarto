import { describe, expect, it } from "vitest";
import { REGRAS } from "./regras";
import { CATEGORIA_REPASSE_LOCACAO, CATEGORIA_REPASSE_VENDA, contasDaVenda, dividirPrimeiroAluguel, PRIMEIRO_ALUGUEL, repassesDoPrimeiro } from "./repasses";
import type { ContaPagar, Venda } from "./tipos";

const nomes = (id?: string) => ({ k1: "Ana", k2: "Bruno" })[id ?? ""] ?? "";

describe("1º aluguel", () => {
  it("divide 35/15/25/25 e a Sarto fica com o centavo que sobra", () => {
    const d = dividirPrimeiroAluguel(1000.01, REGRAS, { captador: { id: "k1", nome: "Ana" }, atendente: { id: "k2", nome: "Bruno" } });
    expect(d.valido).toBe(true);
    expect(d.partes.map((p) => [p.papel, p.pct, p.valor, p.nome])).toEqual([
      ["Corretor captador", 35, 350, "Ana"],
      ["Sarto", 15, 150.01, ""],
      ["Gestão da locação", 25, 250, "Verônica"],
      ["Corretor atendente", 25, 250, "Bruno"],
    ]);
    expect(d.partes.reduce((a, p) => a + p.valor, 0)).toBeCloseTo(1000.01, 2);
  });

  it("não fecha quando os percentuais não somam 100", () => {
    const d = dividirPrimeiroAluguel(1000, { ...REGRAS, primeiroSarto: 20 });
    expect(d.valido).toBe(false);
    expect(d.partes[1].valor).toBe(200);
  });

  it("ao receber o 1º aluguel nascem as contas a pagar da equipe", () => {
    const c: ContaPagar = {
      id: "r1",
      fornecedor: "Inquilino",
      categoria: PRIMEIRO_ALUGUEL,
      valor: 2000,
      vencimento: "2026-03-10",
      recorrente: false,
      tipo: "receber",
      secao: "locacao",
      captadorId: "k1",
      corretorId: "k2",
      baixa: { juros: 0, multa: 0, desconto: 0, total: 2000 },
    };
    const r = repassesDoPrimeiro(c, REGRAS, nomes, "2026-03-11");
    expect(r.map((x) => [x.fornecedor, x.valor, x.categoria, x.tipo, x.repasseDe, x.secao, x.vencimento])).toEqual([
      ["Ana", 700, CATEGORIA_REPASSE_LOCACAO, "pagar", "r1", "locacao", "2026-03-11"],
      ["Verônica", 500, CATEGORIA_REPASSE_LOCACAO, "pagar", "r1", "locacao", "2026-03-11"],
      ["Bruno", 500, CATEGORIA_REPASSE_LOCACAO, "pagar", "r1", "locacao", "2026-03-11"],
    ]);
    expect(r[0].corretorId).toBe("k1");
    // sem captador informado, a parte dele não vira conta
    expect(repassesDoPrimeiro({ ...c, captadorId: undefined }, REGRAS, nomes, "2026-03-11").map((x) => x.fornecedor)).toEqual(["Verônica", "Bruno"]);
    expect(repassesDoPrimeiro({ ...c, categoria: "Taxa de administração" }, REGRAS, nomes, "2026-03-11")).toEqual([]);
    expect(repassesDoPrimeiro({ ...c, tipo: "pagar" }, REGRAS, nomes, "2026-03-11")).toEqual([]);
    expect(repassesDoPrimeiro(c, { ...REGRAS, primeiroGestao: 30 }, nomes, "2026-03-11")).toEqual([]);
  });
});

describe("venda no financeiro", () => {
  it("a comissão vira conta a receber da venda e cada participante vira um repasse", () => {
    const v = {
      id: "vd1",
      imovel: "Casa teste",
      valor: 500000,
      comissaoPct: 6,
      participantes: [{ nome: "Parceiro", papel: "Captação", pct: 20 }],
      vendedor: { nome: "Vendedor teste", doc: "", tel: "", email: "" },
      corretorId: "k2",
      tipoVenda: "Lote",
    } as unknown as Venda;
    const { receber, repasses } = contasDaVenda(v, REGRAS, "Bruno", "2026-05-01");
    expect(receber).toMatchObject({
      tipo: "receber",
      secao: "vendas",
      vendaId: "vd1",
      valor: 30000,
      categoria: "Comissão de venda: lote",
      formaReceber: "Comissão de venda",
      corretorId: "k2",
      fornecedor: "Vendedor teste",
      contaBancaria: "Sicoob",
    });
    expect(receber.doc).toBeUndefined();
    expect(repasses.every((r) => r.tipo === "pagar" && r.vendaId === "vd1" && r.repasseDe === receber.id && r.categoria === CATEGORIA_REPASSE_VENDA)).toBe(true);
    expect(repasses.map((r) => r.fornecedor)).toEqual(["Igor", "Parceiro", "Bruno"]);
    expect(repasses.find((r) => r.fornecedor === "Bruno")?.corretorId).toBe("k2");
    const sarto = (30000 * REGRAS.splitImobiliaria) / 100;
    expect(repasses.reduce((a, r) => a + r.valor, 0)).toBeCloseTo(30000 - sarto, 2);
  });
});
