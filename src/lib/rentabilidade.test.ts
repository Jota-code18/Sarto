import { describe, expect, it } from "vitest";
import { cob, k, rep } from "./locacao.fixture";
import { RECEITA_ADM, RECEITA_MULTA, RECEITA_PRIMEIRO, resultadoLocacao, serieLocacao } from "./rentabilidade";
import type { Lancamento } from "./tipos";

let n = 0;
const lan = (data: string, valor: number, categoria: string, secao: Lancamento["secao"] = "locacao"): Lancamento => ({
  id: `l${n++}`,
  data,
  descricao: categoria,
  valor,
  categoria,
  origem: "manual",
  secao,
});
const contratos = [k("a"), k("b", { imovel: "Casa b", proprietario: { nome: "Dona B", doc: "", tel: "", email: "", pix: "" } })];

describe("resultado da locação", () => {
  it("receita dos repasses e da multa, custo da seção locação, sem contar o que só passa pela Sarto", () => {
    const r = resultadoLocacao(
      {
        contratos,
        repasses: [rep("a", "2026-11"), rep("b", "2026-11", { taxaPct: 100, taxa: 3000, liquido: 0 }), rep("a", "2026-10")],
        cobrancas: [cob("a", "2026-11", { pagoEm: "2026-11-20", valorPago: 3100 }), cob("b", "2026-11", { pagoEm: "2026-11-05", valorPago: 3000 })],
        lancamentos: [
          lan("2026-11-05", -2000, "RH e folha"),
          lan("2026-11-06", -30, "Tarifas Asaas"),
          lan("2026-11-07", -150, "Vistoria"),
          lan("2026-11-12", -2700, "Repasse a proprietário"),
          lan("2026-11-10", 3000, "Aluguel"),
          // a taxa já vem do repasse: o lançamento à mão não soma de novo
          lan("2026-11-12", 999, RECEITA_ADM),
          lan("2026-11-15", 40, "Intermediação de seguro"),
          lan("2026-11-16", -50, "Outros"),
          lan("2026-11-17", -500, "Energia", "geral"),
          lan("2026-10-05", -2000, "RH e folha"),
        ],
      },
      { parteSartoMulta: 50 },
      "2026-11",
    );
    expect(r.receitas).toEqual([
      { nome: RECEITA_PRIMEIRO, valor: 3000, origem: "repasses" },
      { nome: RECEITA_ADM, valor: 300, origem: "repasses" },
      { nome: RECEITA_MULTA, valor: 50, origem: "cobranças pagas com atraso" },
      { nome: "Intermediação de seguro", valor: 40, origem: "lançado no financeiro" },
    ]);
    expect(r.custos.map((c) => [c.nome, c.valor])).toEqual([
      ["RH e folha", 2000],
      ["Vistoria", 150],
      ["Tarifas Asaas", 30],
    ]);
    expect(r).toMatchObject({ receita: 3390, custo: 2180, resultado: 1210, margem: 35.69, temSalario: true, semCategoria: { qtd: 1, valor: 50 } });
    expect(r.porContrato).toEqual([
      { contratoId: "b", imovel: "Casa b", proprietario: "Dona B", adm: 0, primeiro: 3000, multa: 0, total: 3000 },
      { contratoId: "a", imovel: "Imóvel a", proprietario: "P", adm: 300, primeiro: 0, multa: 50, total: 350 },
    ]);
  });
  it("sem repasse no mês vale o lançado à mão; parte da multa zerada não vira receita", () => {
    const r = resultadoLocacao(
      {
        contratos,
        repasses: [],
        cobrancas: [cob("a", "2026-11", { pagoEm: "2026-11-20", valorPago: 3100 })],
        lancamentos: [lan("2026-11-12", 500, RECEITA_ADM), lan("2026-11-12", -800, "Comissões")],
      },
      { parteSartoMulta: 0 },
      "2026-11",
    );
    expect(r.receitas).toEqual([{ nome: RECEITA_ADM, valor: 500, origem: "lançado no financeiro" }]);
    expect(r).toMatchObject({ resultado: -300, margem: -60, temSalario: false, porContrato: [] });
  });
  it("sem receita, margem fica vazia; a série vai do mais antigo ao atual", () => {
    const d = { contratos, repasses: [rep("a", "2026-09")], cobrancas: [], lancamentos: [] };
    expect(resultadoLocacao(d, { parteSartoMulta: 0 }, "2026-11").margem).toBeNull();
    const s = serieLocacao(d, { parteSartoMulta: 0 }, "2026-11", 3);
    expect(s.map((x) => [x.comp, x.resultado])).toEqual([
      ["2026-09", 300],
      ["2026-10", 0],
      ["2026-11", 0],
    ]);
  });
});
