import { describe, expect, it } from "vitest";
import { custoDaBusca } from "./custoVarredura";
import {
  buscaDaRodada,
  cicloDaVarredura,
  custoSemanaInteira,
  guardadoParaSemanas,
  lerAvulso,
  MARCA_AVULSA,
  marcarSaidos,
  orcamentoDaSemana,
  PARTE_DAS_BUSCAS,
  parteDaSemana,
  planejarSemana,
  planoAvulso,
  SEMANAIS,
  semanasRestantes,
  totalAvulso,
} from "./planoVarredura";
import type { Anuncio } from "./tipos";
import { mesclar } from "./varredura";

describe("plano da varredura semanal", () => {
  it("divide o mês em partes iguais por semana e a busca com filtro não tira delas", () => {
    // 09/12/2026 é quarta: faltam as segundas 14, 21 e 28, mais esta semana
    expect(semanasRestantes("2026-12-09", "2026-12-31")).toBe(4);
    expect(semanasRestantes("2026-12-28", "2026-12-31")).toBe(1);
    // Starter: US$ 19 no ciclo de 01/12 a 31/12 (semanas de 01, 07, 14, 21 e 28)
    const parte = parteDaSemana(19, "2026-12-01", "2026-12-31");
    expect(parte).toBe(Math.floor(((19 * (1 - PARTE_DAS_BUSCAS)) / 5) * 100) / 100);
    expect(orcamentoDaSemana(19, 0, parte)).toBe(parte);
    // gastou tudo em buscas: a semana fica com o que sobra
    expect(orcamentoDaSemana(19, 18, parte)).toBe(1);
    expect(orcamentoDaSemana(19, 19, parte)).toBe(0);
    // dia 09, com a varredura desta semana já feita: ficam guardadas as de 14, 21 e 28
    expect(guardadoParaSemanas(parte, "2026-12-09", "2026-12-31", true)).toBeCloseTo(parte * 3);
    expect(guardadoParaSemanas(parte, "2026-12-09", "2026-12-31", false)).toBeCloseTo(parte * 4);
    // a soma das semanas nunca passa da parte da varredura
    expect(parte * 5).toBeLessThanOrEqual(19 * (1 - PARTE_DAS_BUSCAS));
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

  it("o ZAP gravado com o nome antigo também sai do ar", () => {
    const zap = {
      id: "z",
      portal: "ZAP",
      negocio: "venda",
      vistoEm: "2026-12-01",
      url: "https://exemplo.test/z-1234567",
      titulo: "z",
      preco: 1,
      area: 1,
      bairro: "",
      primeiraVez: "2026-12-01",
    } as Anuncio;
    expect(marcarSaidos([zap], "zap", "venda", "2026-12-09").sairam).toBe(1);
  });

  it("no Starter, a OLX venda inteira roda uma vez por ciclo e as outras semanas dividem o resto", () => {
    const c = { teto: 19, inicio: "2026-12-01", fim: "2026-12-31", hoje: "2026-12-14", gasto: 0, gastoNaSemana: 0, rodouEstaSemana: false };
    const r = cicloDaVarredura(c, {});
    expect(r.rodizio).toBeGreaterThan(r.base);
    expect(r.pendente).toBe(true);
    expect(r.buscas[0].id).toBe("olx");
    expect(r.orcamento).toBeCloseTo(r.base + r.rodizio, 2);
    // rodízio mais 5 semanas de base cabem na parte da varredura
    expect(r.rodizio + r.base * 5).toBeLessThanOrEqual(19 * (1 - PARTE_DAS_BUSCAS) + 0.01);
    // a busca com filtro não usa o dinheiro do rodízio nem das segundas que faltam
    expect(r.guardado).toBeCloseTo(r.base * 3 + r.rodizio, 2);
    const p = planejarSemana(r.orcamento, {}, r.buscas, r.pendente);
    expect(p[0]).toMatchObject({ id: "olx", cobertura: 1, rodizio: true });
    expect(p.some((i) => i.id === "donos")).toBe(true);

    // feito no ciclo: as outras semanas ficam com a base e trazem os mais novos
    const depois = cicloDaVarredura({ ...c, hoje: "2026-12-21", rodizioEm: "2026-12-14" }, {});
    expect(depois.pendente).toBe(false);
    expect(depois.orcamento).toBe(depois.base);
    expect(depois.buscas[0].id).toBe("donos");
    expect(planejarSemana(depois.orcamento, {}, depois.buscas, depois.pendente).some((i) => i.rodizio)).toBe(false);
    // o rodízio do ciclo passado não conta
    expect(cicloDaVarredura({ ...c, inicio: "2027-01-01", fim: "2027-01-31", hoje: "2027-01-04", rodizioEm: "2026-12-14" }, {}).pendente).toBe(true);
  });

  it("com dinheiro para a OLX inteira toda semana, não há rodízio", () => {
    const r = cicloDaVarredura({ teto: 199, inicio: "2026-12-01", fim: "2026-12-31", hoje: "2026-12-14", gasto: 0, gastoNaSemana: 0, rodouEstaSemana: false }, {});
    expect(r.rodizio).toBe(0);
    expect(r.pendente).toBe(false);
    // o que a semana já gastou sai da parte dela
    const meio = cicloDaVarredura({ teto: 199, inicio: "2026-12-01", fim: "2026-12-31", hoje: "2026-12-14", gasto: 20, gastoNaSemana: 20, rodouEstaSemana: true }, {});
    expect(meio.orcamento).toBeCloseTo(r.orcamento - 20, 2);
  });
});

describe("varredura avulsa", () => {
  it("lê só portais, negócios e tamanhos conhecidos", () => {
    expect(lerAvulso({ portais: ["olx", "olx", "x"], negocios: ["venda"], tamanho: 0, telefone: true })).toEqual({
      portais: ["olx"],
      negocios: ["venda"],
      tamanho: 0,
      telefone: true,
      usarSegundas: false,
    });
    expect(lerAvulso({ portais: [], negocios: ["venda"], tamanho: 0 })).toBeNull();
    expect(lerAvulso({ portais: ["olx"], negocios: ["venda"], tamanho: 777 })).toBeNull();
  });
  it("OLX venda inteira: pede um pouco mais que o portal e mostra o custo", () => {
    const [i] = planoAvulso({ portais: ["olx"], negocios: ["venda"], tamanho: 0, telefone: false }, {});
    expect(i).toMatchObject({ id: "olx", inteiro: true, medido: false, estimado: 8500, limite: Math.ceil(8500 * 1.15) + 20, detalhe: false });
    expect(i.custo).toBeCloseTo(8500 * 0.0012 + 0.01, 2);
    expect(i.reserva).toBeGreaterThan(i.custo);
    // com telefone, a OLX cobra a descrição de cada anúncio
    const [t] = planoAvulso({ portais: ["olx"], negocios: ["venda"], tamanho: 0, telefone: true }, {});
    expect(t.custo).toBeGreaterThan(i.custo * 2.5);
  });
  it("tamanho menor que o portal traz os mais novos; tamanho medido manda", () => {
    const [i] = planoAvulso({ portais: ["olx"], negocios: ["venda"], tamanho: 1000, telefone: false }, {});
    expect(i).toMatchObject({ limite: 1000, inteiro: false });
    const [m] = planoAvulso({ portais: ["olx"], negocios: ["venda"], tamanho: 0, telefone: false }, { olx: { visto: 6000, completo: true } });
    expect(m).toMatchObject({ estimado: 6000, medido: true, limite: Math.ceil(6000 * 1.15) + 20 });
  });
  it("três portais e dois negócios: seis buscas, com o Viva Real aluguel", () => {
    const itens = planoAvulso({ portais: ["olx", "zap", "vivareal"], negocios: ["venda", "aluguel"], tamanho: 500, telefone: false }, {});
    expect(itens.map((i) => i.id).sort()).toEqual(["aluguel", "olx", "vivareal", "vivareal-aluguel", "zap", "zap-aluguel"]);
    const t = totalAvulso(itens);
    expect(t.reserva).toBeCloseTo(
      itens.reduce((s, i) => s + i.reserva, 0),
      2,
    );
  });
  it("a rodada avulsa conta como a busca do mesmo portal para medir e marcar quem saiu", () => {
    expect(buscaDaRodada(`${MARCA_AVULSA}olx`)?.id).toBe("olx");
    expect(buscaDaRodada("zap-aluguel")?.negocio).toBe("aluguel");
    expect(buscaDaRodada(`${MARCA_AVULSA}vivareal-aluguel`)?.negocio).toBe("aluguel");
    expect(buscaDaRodada("donos")).toBeUndefined();
  });
});
