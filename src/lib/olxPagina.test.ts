import { describe, expect, it } from "vitest";
import { lerPaginaOlx, MAX_PAGINAS_OLX, mesDoContador, paginasPermitidas, urlPaginaOlx } from "./olxPagina";
import { normalizar } from "./varredura";

// página fictícia no formato da busca da OLX
const pagina = (ads: unknown[], total = 120) =>
  `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { ads, totalOfAds: total } } })}</script></html>`;
const ad = (p: object = {}) => ({
  listId: 1508484603,
  url: "https://go.olx.com.br/grande-goiania-e-anapolis/imoveis/casa-teste-1508484603",
  subject: "Casa teste",
  priceValue: "R$ 450.000",
  oldPrice: "R$ 480.000",
  professionalAd: false,
  category: "Casas",
  date: 1765324800,
  images: [{ original: "https://img.olx.com.br/a.jpg" }],
  locationDetails: { municipality: "Anápolis", neighbourhood: "Jundiaí" },
  properties: [
    { name: "real_estate_type", value: "Venda - casa" },
    { name: "size", value: "120m²" },
    { name: "rooms", value: "3" },
  ],
  ...p,
});

describe("página de busca da OLX", () => {
  it("vira anúncios no formato do coletor e passa pelo normalizar", () => {
    const r = lerPaginaOlx(pagina([ad(), { tipo: "banner" }]), "venda");
    expect(r?.total).toBe(120);
    expect(r?.itens).toHaveLength(1);
    expect(normalizar(r?.itens[0])).toMatchObject({
      portal: "OLX",
      titulo: "Casa teste",
      preco: 450000,
      precoAnterior: 480000,
      bairro: "Jundiaí",
      cidade: "Anápolis",
      area: 120,
      quartos: 3,
      particular: true,
      negocio: "venda",
      foto: "https://img.olx.com.br/a.jpg",
    });
  });
  it("anúncio de imobiliária não é de dono; link sem https fica de fora", () => {
    const r = lerPaginaOlx(pagina([ad({ professionalAd: true }), ad({ listId: 2, url: "http://x" })]), "aluguel");
    expect(r?.itens).toHaveLength(1);
    expect(normalizar(r?.itens[0])).toMatchObject({ particular: false, negocio: "aluguel" });
  });
  it("página que não é a da busca devolve null", () => {
    expect(lerPaginaOlx("<html>Acesso negado</html>", "venda")).toBeNull();
    expect(lerPaginaOlx('<script id="__NEXT_DATA__">{quebrado</script>', "venda")).toBeNull();
  });
  it("monta o endereço de cada página", () => {
    expect(urlPaginaOlx("venda", 1)).toBe("https://www.olx.com.br/imoveis/venda/estado-go/anapolis?sf=1");
    expect(urlPaginaOlx("aluguel", 3)).toBe("https://www.olx.com.br/imoveis/aluguel/estado-go/anapolis?sf=1&o=3");
  });
  it("não passa do teto do mês nem do maior teste", () => {
    expect(paginasPermitidas(10, 0, 4500)).toBe(10);
    expect(paginasPermitidas(10, 4495, 4500)).toBe(5);
    expect(paginasPermitidas(10, 4500, 4500)).toBe(0);
    expect(paginasPermitidas(500, 0, 4500)).toBeLessThanOrEqual(MAX_PAGINAS_OLX);
    expect(paginasPermitidas(500, 0, 4500)).toBe(40);
    expect(mesDoContador(new Date("2026-12-10T12:00:00Z"))).toBe("2026-12");
  });
});
