import { describe, expect, it } from "vitest";
import { areasVisiveis, veTudo } from "./acesso";
import { centavos, dividir, reais, somar, ValorInvalido } from "./dinheiro";
import { contaBanco, contaProprietario, GRUPOS_DRE, idValido, noResultado, PLANO, saldoLido } from "./plano";

describe("dinheiro em centavos", () => {
  it("converte sem erro de ponto flutuante", () => {
    expect(centavos(0.1 + 0.2)).toBe(30);
    expect(centavos(19.99)).toBe(1999);
    expect(reais(123457)).toBe(1234.57);
    expect(() => centavos(Number.NaN)).toThrow(ValorInvalido);
  });
  it("soma só inteiros", () => {
    expect(somar([100, -40, 5])).toBe(65);
    expect(() => somar([10, 0.5])).toThrow(ValorInvalido);
  });
  it("divide sem perder centavo e dá a sobra às maiores frações", () => {
    expect(dividir(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(dividir(1001, [60, 30, 10])).toEqual([601, 300, 100]);
    expect(dividir(7, [0, 1])).toEqual([0, 7]);
    // a sobra vai para quem tem a maior fração, mesmo que não seja o primeiro
    expect(dividir(100, [1, 2])).toEqual([33, 67]);
    expect(() => dividir(10.5, [1, 1])).toThrow(ValorInvalido);
    for (const total of [1, 99, 12345]) expect(dividir(total, [3, 7, 11]).reduce((a, b) => a + b, 0)).toBe(total);
    expect(() => dividir(100, [0, 0])).toThrow(ValorInvalido);
  });
});

describe("plano de contas", () => {
  it("ids únicos e válidos", () => {
    const ids = PLANO.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(idValido)).toBe(true);
  });
  it("toda receita e despesa cai num grupo da DRE", () => {
    for (const c of PLANO.filter(noResultado)) expect(GRUPOS_DRE).toContain(c.grupo);
  });
  it("dinheiro de terceiros e dívida não entram no resultado", () => {
    for (const id of ["repassar-proprietarios", "sinal-a-repassar", "impostos-a-recolher", "aporte-socios", "adiantamentos-corretores"])
      expect(noResultado(PLANO.find((c) => c.id === id) as (typeof PLANO)[number])).toBe(false);
  });
  it("saldo lido: dívida e receita aparecem positivas", () => {
    expect(saldoLido({ natureza: "ativo" }, 500)).toBe(500);
    expect(saldoLido({ natureza: "despesa" }, 500)).toBe(500);
    expect(saldoLido({ natureza: "passivo" }, -500)).toBe(500);
    expect(saldoLido({ natureza: "receita" }, -500)).toBe(500);
    expect(saldoLido({ natureza: "patrimonio" }, -500)).toBe(500);
  });
  it("contas da Sarto nascem com tipo e grupo certos e id conferido", () => {
    expect(contaBanco("sicoob", " Sicoob ")).toEqual({ id: "banco:sicoob", nome: "Sicoob", natureza: "ativo", grupo: "Disponível", tipo: "banco", ativa: true });
    expect(contaProprietario("Ab12", "Proprietário A")).toMatchObject({ id: "proprietario:Ab12", tipo: "terceiros", natureza: "passivo", pai: "repassar-proprietarios" });
    expect(() => contaBanco("com espaço", "X")).toThrow(/inválido/);
  });
});

describe("quem vê qual área", () => {
  it("sócios e administrativo veem tudo", () => {
    expect(areasVisiveis("socios", [])).toEqual(["administrativo", "locacao", "vendas"]);
    expect(areasVisiveis("administrativo", [])).toEqual(["administrativo", "locacao", "vendas"]);
    expect(veTudo("administrativo", [])).toBe(true);
  });
  it("locação vê Locação e comercial vê Vendas, só com o acesso financeiro", () => {
    expect(areasVisiveis("locacao", ["financeiro"])).toEqual(["locacao"]);
    expect(areasVisiveis("comercial", ["financeiro"])).toEqual(["vendas"]);
    expect(areasVisiveis("locacao", [])).toEqual([]);
    expect(veTudo("comercial", ["financeiro"])).toBe(false);
  });
  it("os outros perfis não veem o financeiro, nem com o acesso", () => {
    for (const p of ["corretor", "juridico", "marketing"] as const) expect(areasVisiveis(p, ["financeiro"])).toEqual([]);
  });
});
