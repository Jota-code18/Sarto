import { describe, expect, it } from "vitest";
import { dadosDemo } from "./exemplo.fixture";
import { REGRAS } from "./regras";
import { base, cob, k, rep } from "./locacao.fixture";
import { GRUPOS_DINHEIRO, GRUPOS_RELATORIO, geral, recorte, relatorioLocacao } from "./relatorioLocacao";

const REF = "2026-11-27";
const ind = (r: ReturnType<typeof relatorioLocacao>, id: string) => r.indicadores.find((i) => i.id === id);

describe("relatório da locação", () => {
  it("carteira certinha: tudo no lugar e dito como certo", () => {
    const r = relatorioLocacao(
      base({
        contratos: [k("a"), k("b")],
        cobrancas: [cob("a", "2026-11", { pagoEm: "2026-11-09", valorPago: 3000 }), cob("b", "2026-11", { pagoEm: "2026-11-10" })],
        repasses: [rep("a", "2026-11"), rep("b", "2026-11")],
      }),
      REGRAS,
      "2026-11",
      REF,
    );
    expect(r.fora.map((x) => x.texto)).toEqual([]);
    expect(geral(r)).toBe("ok");
    expect(ind(r, "recebimento")?.estado).toBe("ok");
    expect(ind(r, "repasse_prazo")).toMatchObject({ estado: "ok", valor: expect.stringContaining("100%") });
    expect(r.certo.map((c) => c.texto)).toEqual(
      expect.arrayContaining(["Nenhum aluguel em atraso", "Todos os repasses saíram no prazo", "Todos os contratos com seguro incêndio em dia"]),
    );
  });
  it("acha o que o Jetimob não mostra: contrato sem cobrança, cobrança repetida, pago sem repasse", () => {
    const r = relatorioLocacao(
      base({
        contratos: [k("a"), k("b"), k("c")],
        cobrancas: [cob("a", "2026-11"), cob("a", "2026-11"), cob("b", "2026-11", { pagoEm: "2026-11-10" })],
      }),
      REGRAS,
      "2026-11",
      REF,
    );
    const textos = r.fora.map((f) => `${f.imovel}: ${f.texto}`);
    expect(textos).toEqual(
      expect.arrayContaining([
        "Imóvel c: Contrato ativo sem cobrança de 11/2026",
        "Imóvel a: 2 cobranças na mesma competência 11/2026",
        "Imóvel b: Aluguel de 11/2026 pago há 17 dias e sem repasse calculado",
      ]),
    );
    expect(ind(r, "cobranca_mes")?.estado).toBe("fora");
  });
  it("atraso, inadimplência, repasse atrasado e seguro", () => {
    const r = relatorioLocacao(
      base({
        contratos: [k("a", { seguroVence: "" }), k("b"), k("c"), k("d")],
        cobrancas: [
          cob("a", "2026-10"),
          cob("b", "2026-11", { pagoEm: "2026-11-20" }),
          cob("c", "2026-11", { pagoEm: "2026-11-09" }),
          cob("d", "2026-11", { pagoEm: "2026-11-09" }),
        ],
        repasses: [rep("b", "2026-11", { status: "aprovado", pagoEm: undefined }), rep("c", "2026-11", { pagoEm: "2026-11-25" }), rep("d", "2026-11")],
      }),
      REGRAS,
      "2026-11",
      REF,
    );
    expect(ind(r, "inadimplencia")).toMatchObject({ estado: "fora", valor: expect.stringContaining("25%") });
    expect(ind(r, "idade_atraso")?.estado).toBe("fora");
    expect(ind(r, "repasse_prazo")).toMatchObject({ valor: "50% (1 de 2)", estado: "fora" });
    expect(ind(r, "repasse_pendente")?.estado).toBe("fora");
    expect(ind(r, "seguro")).toMatchObject({ valor: "3 de 4", estado: "fora" });
    expect(r.fora[0].gravidade).toBe("fora");
    expect(r.fora.map((f) => f.texto)).toEqual(
      expect.arrayContaining(["Sem seguro incêndio cadastrado", expect.stringMatching(/atrasado há 48 dias/), expect.stringMatching(/Repasse de 11\/2026 .* não feito/)]),
    );
    expect(geral(r)).toBe("fora");
  });
  it("dinheiro vai para o resultado e o resto fica no relatório, sem sobrar nem repetir", () => {
    const r = relatorioLocacao(dadosDemo(), REGRAS);
    const din = recorte(r, GRUPOS_DINHEIRO);
    const rel = recorte(r, GRUPOS_RELATORIO);
    expect(din.indicadores.map((i) => i.id)).toEqual(expect.arrayContaining(["recebimento", "inadimplencia", "repasse_prazo"]));
    expect(rel.indicadores.map((i) => i.id)).not.toContain("inadimplencia");
    expect(din.indicadores.length + rel.indicadores.length).toBe(r.indicadores.length);
    expect(din.fora.length + rel.fora.length).toBe(r.fora.length);
    expect(din.certo.length + rel.certo.length).toBe(r.certo.length);
    expect(din.fora.every((f) => GRUPOS_DINHEIRO.includes(f.grupo))).toBe(true);
  });
  it("sem contratos não inventa número", () => {
    const r = relatorioLocacao(base({}), REGRAS, "2026-11", REF);
    expect(r.indicadores.filter((i) => i.estado === "sem_dado").map((i) => i.id)).toEqual(expect.arrayContaining(["recebimento", "inadimplencia", "seguro", "carteira"]));
    expect(r.fora).toEqual([]);
  });
  it("roda com a carteira de exemplo inteira", () => {
    const d = dadosDemo();
    const r = relatorioLocacao(d, REGRAS);
    expect(r.indicadores.length).toBeGreaterThan(15);
    expect(r.fora.every((f) => f.imovel && f.texto)).toBe(true);
  });
});
