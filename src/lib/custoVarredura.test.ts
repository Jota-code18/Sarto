import { describe, expect, it } from "vitest";
import { batePedido, estimarBusca, limiteDaBusca, limitesPermitidos, portaisDaBusca, PRECO_APIFY, reservaDaBusca } from "./custoVarredura";
import type { Anuncio } from "./tipos";
import { lerPedido, type PedidoBusca } from "./varredura";

const HOJE = "2026-12-09";
let n = 0;
const anuncio = (x: Partial<Anuncio>): Anuncio => ({
  id: `a${++n}`,
  portal: "OLX",
  url: "",
  titulo: "Imóvel de teste",
  tipo: "Casa",
  bairro: "Bairro de Teste",
  cidade: "Anápolis",
  preco: 500000,
  precoAnterior: 0,
  area: 120,
  quartos: 3,
  anunciante: "",
  codAnunciante: "",
  particular: false,
  primeiraVez: "2026-12-01",
  vistoEm: "2026-12-01",
  status: "abordar",
  obs: "",
  ...x,
});
const venda: PedidoBusca = { negocio: "venda" };

describe("custo da busca nos portais", () => {
  it("reserva pelo preço do coletor; ZAP e Viva Real reservam pelo menos US$ 1", () => {
    const olx = PRECO_APIFY.olx;
    expect(reservaDaBusca("olx", 100)).toBe(Math.ceil((100 * (olx.anuncio + olx.detalhe) + olx.partida) * 100) / 100);
    // sem a descrição, a OLX sai por menos da metade
    expect(reservaDaBusca("olx", 1000, false)).toBe(1.21);
    expect(reservaDaBusca("olx", 100)).toBeCloseTo(0.35, 2);
    expect(reservaDaBusca("zap", 100)).toBe(1);
    expect(reservaDaBusca("zap", 3000)).toBe(5.97);
    expect(reservaDaBusca("vivareal", 1000)).toBe(2);
  });
  it("o plano decide os portais e até quantos anúncios", () => {
    expect(portaisDaBusca(venda, false)).toEqual(["olx"]);
    expect(portaisDaBusca({ ...venda, portais: ["zap"] }, false)).toEqual(["olx"]);
    expect(portaisDaBusca(venda, true)).toEqual(["olx", "zap", "vivareal"]);
    expect(portaisDaBusca({ ...venda, portais: ["zap"] }, true)).toEqual(["zap"]);
    expect(limitesPermitidos(false)).toEqual([100, 300]);
    expect(limiteDaBusca({ ...venda, limite: 3000 }, false)).toBe(100);
    expect(limiteDaBusca({ ...venda, limite: 3000 }, true)).toBe(3000);
    // número fora da lista vira o padrão: a tela não escolhe o teto
    expect(limiteDaBusca({ ...venda, limite: 2999 }, true)).toBe(300);
    expect(lerPedido({ negocio: "venda", limite: 1000 })?.limite).toBe(1000);
    expect(lerPedido({ negocio: "venda", limite: "muito" })).not.toHaveProperty("limite");
  });
  it("o anúncio bate com os mesmos filtros que vão ao portal", () => {
    const a = anuncio({ tipo: "Apartamento", bairro: "Jundiaí", preco: 400000, quartos: 2, area: 70 });
    expect(batePedido(a, venda)).toBe(true);
    expect(batePedido(a, { negocio: "aluguel" })).toBe(false);
    expect(batePedido(a, { ...venda, modelo: "Casa" })).toBe(false);
    expect(batePedido(a, { ...venda, bairro: "jundiai" })).toBe(true);
    expect(batePedido(a, { ...venda, min: 450000 })).toBe(false);
    expect(batePedido(a, { ...venda, max: 400000 })).toBe(true);
    expect(batePedido(a, { ...venda, quartos: 3 })).toBe(false);
    expect(batePedido(a, { ...venda, areaMax: 60 })).toBe(false);
    expect(batePedido(anuncio({ area: 0 }), { ...venda, areaMax: 200 })).toBe(false);
  });
  it("estima pelo que as varreduras recentes acharam; sem histórico, conta o limite inteiro", () => {
    const lista = [
      ...Array.from({ length: 40 }, () => anuncio({ portal: "ZAP Imóveis", tipo: "Apartamento" })),
      ...Array.from({ length: 10 }, () => anuncio({ portal: "ZAP Imóveis", tipo: "Casa" })),
      // visto há mais de 45 dias não conta
      ...Array.from({ length: 30 }, () => anuncio({ portal: "OLX", tipo: "Apartamento", vistoEm: "2026-09-01" })),
    ];
    const e = estimarBusca({ ...venda, modelo: "Apartamento", limite: 1000 }, true, lista, HOJE);
    const zap = e.portais.find((x) => x.id === "zap");
    expect(zap).toMatchObject({ parecidos: 40, temHistorico: true, previstos: 50, reserva: 1.99 });
    expect(zap?.provavel).toBeCloseTo(0.1, 2);
    expect(e.portais.find((x) => x.id === "olx")).toMatchObject({ temHistorico: false, previstos: 1000 });
    expect(e.portais.find((x) => x.id === "vivareal")).toMatchObject({ temHistorico: false, previstos: 1000, provavel: 2 });
    expect(e.reserva).toBeCloseTo(
      e.portais.reduce((t, x) => t + x.reserva, 0),
      2,
    );
    expect(e.provavel).toBeLessThanOrEqual(e.reserva);
    // nunca prevê mais que o limite
    const muitos = Array.from({ length: 90 }, () => anuncio({ portal: "ZAP Imóveis" }));
    expect(estimarBusca({ ...venda, limite: 100 }, true, muitos, HOJE).portais.find((x) => x.id === "zap")?.previstos).toBe(100);
    // no gratuito, só a OLX
    expect(estimarBusca(venda, false, lista, HOJE).portais.map((x) => x.id)).toEqual(["olx"]);
  });
});
