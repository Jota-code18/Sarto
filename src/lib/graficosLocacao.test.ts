import { describe, expect, it } from "vitest";
import { graficosLocacao, porContrato, valorFatia } from "./graficosLocacao";
import { base, cob, k, rep } from "./locacao.fixture";
import { REGRAS } from "./regras";
import type { Relatorio } from "./relatorioLocacao";

const REF = "2026-11-27";
const carteira = base({
  contratos: [k("a"), k("b", { fim: "2027-01-20" }), k("c", { seguroVence: "" }), k("d", { status: "encerrado" })],
  cobrancas: [
    cob("a", "2026-11", { pagoEm: "2026-11-09" }),
    cob("b", "2026-11", { pagoEm: "2026-11-20" }),
    cob("c", "2026-11"),
    cob("c", "2026-10"),
    cob("d", "2026-09"),
    cob("a", "2026-12"),
  ],
  repasses: [rep("a", "2026-11")],
});
const fatias = (id: string) => {
  const g = graficosLocacao(carteira, REGRAS, "2026-11", REF).find((x) => x.id === id);
  if (!g) throw new Error(id);
  return { g, f: Object.fromEntries(g.fatias.map((f) => [f.id, f])) };
};
const imoveis = (linhas: Record<string, unknown>[]) => linhas.map((l) => l.imovel);

describe("gráficos da locação", () => {
  it("cobranças do mês: cada barra guarda as suas linhas", () => {
    const { f } = fatias("cobrancas");
    expect(imoveis(f.em_dia.linhas)).toEqual(["Imóvel a"]);
    expect(f.pagas_atraso.linhas).toEqual([expect.objectContaining({ imovel: "Imóvel b", atraso: 10, pagoEm: "2026-11-20", valor: 3000 })]);
    expect(f.atrasadas.linhas).toEqual([expect.objectContaining({ imovel: "Imóvel c", atraso: 17, pagoEm: "" })]);
    expect(f.a_vencer.linhas).toEqual([]);
  });
  it("atraso por idade soma em reais e deixa de fora contrato encerrado", () => {
    const { g, f } = fatias("idade");
    expect(imoveis(f.ate15.linhas)).toEqual([]);
    expect(f.ate30.linhas).toEqual([expect.objectContaining({ imovel: "Imóvel c", comp: "11/2026", dias: 17 })]);
    expect(f.mais30.linhas).toEqual([expect.objectContaining({ imovel: "Imóvel c", comp: "10/2026", dias: 48 })]);
    expect(valorFatia(g, f.mais30)).toBe(3000);
  });
  it("repasse: no prazo e aluguel pago sem repasse", () => {
    const { f } = fatias("repasses");
    expect(imoveis(f.no_prazo.linhas)).toEqual(["Imóvel a"]);
    expect(f.sem.linhas).toEqual([expect.objectContaining({ imovel: "Imóvel b", bruto: 3000, liquido: 0 })]);
  });
  it("carteira: só os ativos, com o motivo de cada pendência", () => {
    const { g, f } = fatias("carteira");
    expect(imoveis(f.em_ordem.linhas)).toEqual(["Imóvel a"]);
    expect(imoveis(f.fim.linhas)).toEqual(["Imóvel b"]);
    expect(imoveis(f.seguro.linhas)).toEqual(["Imóvel c"]);
    expect(valorFatia(g, f.seguro)).toBe(1);
    const aluguel = fatias("aluguel");
    expect(valorFatia(aluguel.g, aluguel.f.f2)).toBe(9000);
  });
});

describe("fora do lugar por contrato", () => {
  it("agrupa por contrato, mais grave primeiro, e lista os certos", () => {
    const rel: Relatorio = {
      comp: "2026-11",
      ativos: 3,
      indicadores: [],
      certo: [],
      fora: [
        { grupo: "Proteção", gravidade: "atencao", contratoId: "b", imovel: "Imóvel b", texto: "Seguro vence em 20 dias" },
        { grupo: "Dinheiro", gravidade: "fora", contratoId: "a", imovel: "Imóvel a", texto: "Aluguel atrasado" },
        { grupo: "Proteção", gravidade: "atencao", contratoId: "a", imovel: "Imóvel a", texto: "Reajuste em 10 dias" },
        { grupo: "Carteira", gravidade: "fora", imovel: "Sem contrato", texto: "Cobrança sem contrato" },
      ],
    };
    const r = porContrato(rel, [k("a"), k("b"), k("c"), k("d", { status: "encerrado" })]);
    expect(r.fora).toEqual([
      { id: "a", imovel: "Imóvel a", fora: 1, atencao: 1, itens: ["Aluguel atrasado", "Reajuste em 10 dias"] },
      { id: "imovel:Sem contrato", imovel: "Sem contrato", fora: 1, atencao: 0, itens: ["Cobrança sem contrato"] },
      { id: "b", imovel: "Imóvel b", fora: 0, atencao: 1, itens: ["Seguro vence em 20 dias"] },
    ]);
    expect(r.certos).toEqual(["Imóvel c"]);
  });
});
