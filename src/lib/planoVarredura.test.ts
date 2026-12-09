import { describe, expect, it } from "vitest";
import { custoDaBusca } from "./custoVarredura";
import { custoSemanaInteira, marcarSaidos, orcamentoDaSemana, PARTE_DAS_BUSCAS, planejarSemana, SEMANAIS, semanasRestantes } from "./planoVarredura";
import type { Anuncio } from "./tipos";
import { mesclar } from "./varredura";

describe("plano da varredura semanal", () => {
  it("divide o que sobra do mês pelas segundas que faltam, guardando a parte das buscas", () => {
    // 09/12/2026 é quarta: faltam as segundas 14, 21 e 28, mais esta semana
    expect(semanasRestantes("2026-12-09", "2026-12-31")).toBe(4);
    expect(semanasRestantes("2026-12-28", "2026-12-31")).toBe(1);
    expect(orcamentoDaSemana(100, 0, 4)).toBe((100 * (1 - PARTE_DAS_BUSCAS)) / 4);
    expect(orcamentoDaSemana(100, 30, 2)).toBe(25);
    // gasto acima da parte da varredura: nada para a semana
    expect(orcamentoDaSemana(100, 90, 2)).toBe(0);
  });

  it("cobre inteiro o que cabe e, do que não cabe, os mais novos", () => {
    const p = planejarSemana(12, {});
    expect(p[0]).toMatchObject({ id: "donos", limite: 300, cobertura: 1 });
    expect(p[1]).toMatchObject({ id: "olx", cobertura: 1 });
    // pede um pouco acima do tamanho: se vier menos, a semana viu o portal inteiro
    expect(p[1].limite).toBeGreaterThan(p[1].estimado);
    expect(p[2].id).toBe("zap");
    expect(p[2].cobertura).toBeLessThan(1);
    const gasto = p.reduce((s, i) => s + i.custo, 0);
    expect(gasto).toBeLessThanOrEqual(12);
    expect(p.every((i) => i.reserva >= i.custo)).toBe(true);
  });

  it("usa o tamanho medido pela última rodada inteira e não começa rodada pequena demais", () => {
    const p = planejarSemana(50, { olx: { visto: 4000, completo: true }, zap: { visto: 1000, completo: false } });
    const olx = p.find((i) => i.id === "olx");
    expect(olx).toMatchObject({ estimado: 4000, medido: true });
    // a rodada do ZAP parou no limite: o portal é maior que o que veio
    expect(p.find((i) => i.id === "zap")?.estimado).toBe(8000);
    expect(planejarSemana(0.05, {})).toEqual([]);
    expect(custoSemanaInteira({})).toBeCloseTo(
      SEMANAIS.reduce((s, b) => s + custoDaBusca(b.portal, b.fixo ?? b.inicial, b.detalhe), 0),
      1,
    );
  });

  it("marca o que não veio na varredura inteira e desmarca o que volta", () => {
    const a = (id: string, portal: string, negocio: "venda" | "aluguel", vistoEm: string): Anuncio =>
      ({ id, portal, negocio, vistoEm, url: `https://exemplo.test/${id}-1234567`, titulo: id, preco: 100, area: 50, bairro: "Centro", primeiraVez: "2026-12-01" }) as Anuncio;
    const lista = [
      a("1", "OLX", "venda", "2026-12-09"),
      a("2", "OLX", "venda", "2026-12-01"),
      a("3", "OLX", "aluguel", "2026-12-01"),
      a("4", "ZAP Imóveis", "venda", "2026-12-01"),
    ];
    const r = marcarSaidos(lista, "olx", "venda", "2026-12-09");
    expect(r.sairam).toBe(1);
    expect(r.lista.find((x) => x.id === "2")?.saiuEm).toBe("2026-12-09");
    expect(r.lista.filter((x) => x.saiuEm)).toHaveLength(1);
    const volta = mesclar(r.lista, [{ ...lista[1], cidade: "" }], "", "2026-12-16");
    expect(volta.lista.find((x) => x.id === "2")?.saiuEm).toBeUndefined();
  });
});
