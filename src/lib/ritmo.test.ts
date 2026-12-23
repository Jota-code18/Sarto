import { describe, expect, it } from "vitest";
import { type LeituraDoDia, ocupadasDe, ritmoDe } from "./ritmo";
import type { UnidadeVenda } from "./tipos";

const u = (n: string, tipologia: string): UnidadeVenda => ({ n, pavimento: 1, tipologia, area: 30, varanda: 0, vista: "", precos: [[1]] });
const tabela = { unidades: [u("101", "Studio"), u("102", "Studio"), u("103", "Loft"), u("104", "Loft"), u("105", "Loft"), u("106", "")] };
const dia = (d: string, ...ocupadas: string[]): LeituraDoDia => ({ dia: d, ocupadas, vagas: 0 });

describe("ritmo de vendas", () => {
  it("conta reservada e vendida; indisponível pode ser só segurada", () => {
    expect(ocupadasDe({ unidades: { "1001": "vendida", "101": "reservada", "102": "indisponivel", "103": "livre" } })).toEqual(["101", "1001"]);
  });
  it("compara com a leitura mais antiga do período", () => {
    const r = ritmoDe([dia("2026-12-13", "101", "103"), dia("2026-12-06", "101"), dia("2026-11-01")], tabela, dia("2026-12-20", "102", "103", "104", "999"), 30);
    expect(r).toMatchObject({ desde: "2026-12-06", dias: 14, sairam: ["102", "103", "104"], voltaram: ["101"], porSemana: 1, semanas: 3 });
    // 2 de 3 lofts livres saíram; 1 de 1 studio livre
    expect(r?.tipologias).toEqual([
      { nome: "Studio", livresAntes: 1, sairam: 1 },
      { nome: "Loft", livresAntes: 3, sairam: 2 },
      { nome: "Sem tipologia", livresAntes: 1, sairam: 0 },
    ]);
    // a unidade que não está na tabela não conta
    expect(r?.linha).toEqual([
      { dia: "2026-12-06", ocupadas: 1 },
      { dia: "2026-12-13", ocupadas: 2 },
      { dia: "2026-12-20", ocupadas: 3 },
    ]);
  });
  it("o que sai mais rápido vem primeiro, pela parte das livres que saiu", () => {
    const nomes = (...ocupadas: string[]) => ritmoDe([dia("2026-12-06")], tabela, dia("2026-12-20", ...ocupadas), 30)?.tipologias.map((t) => t.nome);
    // 2 de 3 lofts contra 1 de 2 studios
    expect(nomes("101", "103", "104")).toEqual(["Loft", "Studio", "Sem tipologia"]);
    // mais lofts em número, mas todos os studios
    expect(nomes("101", "102", "103", "104")).toEqual(["Studio", "Loft", "Sem tipologia"]);
    expect(ritmoDe([dia("2026-12-06")], tabela, dia("2026-12-20", "101"), 30)).toMatchObject({ porSemana: 0.5, semanas: 10 });
  });
  it("sem leitura de outro dia no período não há ritmo; a do próprio dia não serve de base", () => {
    const hoje = dia("2026-12-20", "101");
    expect(ritmoDe([], tabela, hoje, 30)).toBeNull();
    expect(ritmoDe([dia("2026-12-20")], tabela, hoje, 30)).toBeNull();
    expect(ritmoDe([dia("2026-12-12")], tabela, hoje, 7)).toBeNull();
    expect(ritmoDe([dia("2026-12-13")], tabela, hoje, 7)).toMatchObject({ dias: 7, porSemana: 1, semanas: 5 });
  });
  it("com menos de uma semana, ou sem saída, não prevê quando acaba", () => {
    expect(ritmoDe([dia("2026-12-14")], tabela, dia("2026-12-20", "101"), 30)?.semanas).toBeNull();
    expect(ritmoDe([dia("2026-12-06", "101")], tabela, dia("2026-12-20", "101"), 30)).toMatchObject({ sairam: [], porSemana: 0, semanas: null });
    expect(ritmoDe([dia("2026-12-06", "101")], tabela, dia("2026-12-20"), 30)).toMatchObject({ porSemana: -0.5, semanas: null });
  });
});
