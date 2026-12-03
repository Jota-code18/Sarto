import { describe, expect, it } from "vitest";
import { abertos, COLUNAS_PADRAO, colunaDoCard, colunasDe, excluirColuna, finalizar, incluirColuna, moverColuna, naUltima, renomearColuna } from "./quadro";

const cols = [
  { id: "a", nome: "Entrada" },
  { id: "b", nome: "Meio" },
  { id: "c", nome: "Fim" },
];

describe("quadro com colunas da equipe", () => {
  it("sem colunas gravadas vale o padrão; a venda antiga cai na coluna da etapa", () => {
    expect(colunasDe([], "contratoLocacao")).toEqual(COLUNAS_PADRAO.contratoLocacao);
    expect(colunasDe([{ id: "captacaoLocacao", colunas: [] }], "captacaoLocacao")).toEqual(COLUNAS_PADRAO.captacaoLocacao);
    expect(colunasDe([{ id: "captacaoLocacao", colunas: cols }], "captacaoLocacao")).toEqual(cols);
    expect(COLUNAS_PADRAO.vendas.map((c) => c.id)).toEqual(["anunciado", "visitas", "proposta", "1", "2", "3", "4", "5", "6", "7"]);
  });
  it("card de coluna excluída aparece na primeira", () => {
    expect(colunaDoCard(cols, "b")).toBe("b");
    expect(colunaDoCard(cols, "sumiu")).toBe("a");
    expect(colunaDoCard(cols, undefined)).toBe("a");
    expect(colunaDoCard([], "a")).toBe("");
  });
  it("inclui, renomeia, move e exclui sem nome vazio, repetido ou quadro sem coluna", () => {
    expect(incluirColuna(cols, "  Nova   etapa ", "d").at(-1)).toEqual({ id: "d", nome: "Nova etapa" });
    expect(incluirColuna(cols, "meio", "d")).toBe(cols);
    expect(incluirColuna(cols, "   ", "d")).toBe(cols);
    expect(renomearColuna(cols, "b", "Análise")[1]).toEqual({ id: "b", nome: "Análise" });
    expect(renomearColuna(cols, "b", "Fim")).toBe(cols);
    expect(renomearColuna(cols, "b", "meio")[1].nome).toBe("meio");
    expect(moverColuna(cols, "c", -1).map((c) => c.id)).toEqual(["a", "c", "b"]);
    expect(moverColuna(cols, "a", -1)).toBe(cols);
    expect(moverColuna(cols, "c", 1)).toBe(cols);
    expect(excluirColuna(cols, "b").map((c) => c.id)).toEqual(["a", "c"]);
    expect(excluirColuna([cols[0]], "a")).toEqual([cols[0]]);
  });
  it("finalizar só aparece na última coluna e só libera com tudo completo", () => {
    expect(naUltima(cols, "c")).toBe(true);
    expect(naUltima(cols, "b")).toBe(false);
    expect(finalizar(cols, "b", [])).toEqual({ mostra: false, pode: false });
    expect(finalizar(cols, "c", ["Comprador"])).toEqual({ mostra: true, pode: false });
    expect(finalizar(cols, "c", [])).toEqual({ mostra: true, pode: true });
    const grupos = [
      {
        itens: [
          { id: "x", nome: "X" },
          { id: "y", nome: "Y" },
        ],
      },
    ];
    expect(abertos(grupos, { x: { em: "", por: "" } })).toEqual(["Y"]);
  });
});
