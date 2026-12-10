/**
 * Leitura da página de busca da OLX, para o teste com o Web Unlocker da Bright Data. A OLX é feita em
 * Next.js: os anúncios vêm no JSON `__NEXT_DATA__`, em `props.pageProps.ads`. Cada anúncio sai no
 * formato do coletor da Apify (solidcode/olx-brazil-scraper), para passar pelo mesmo `normalizar`.
 */
export type NegocioOlx = "venda" | "aluguel";

/** A OLX mostra 50 anúncios por página e não passa da página 100 */
export const ANUNCIOS_POR_PAGINA_OLX = 50;
export const MAX_PAGINAS_OLX = 100;
/** Preço do Web Unlocker por página que dá certo (US$ 1,50 a cada mil) */
export const PRECO_PAGINA_UNLOCKER = 0.0015;
/** Páginas por teste: cada uma leva alguns segundos, e a rota tem 5 minutos */
export const PAGINAS_POR_TESTE = [1, 5, 10, 20, 40];

export const urlPaginaOlx = (negocio: NegocioOlx, pagina: number) => `https://www.olx.com.br/imoveis/${negocio}/estado-go/anapolis?sf=1${pagina > 1 ? `&o=${pagina}` : ""}`;

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" ? (x as Obj) : {});
const texto = (x: unknown) => (typeof x === "string" ? x.trim() : typeof x === "number" ? String(x) : "");
const valor = (x: unknown) => {
  if (typeof x === "number") return x;
  const n = Number(texto(x).replace(/[^\d]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const https = (u: string) => (/^https:\/\/[^\s]+$/i.test(u) ? u : "");

/** Um anúncio da página no formato do coletor da Apify; banner e anúncio sem id ficam de fora */
function anuncio(x: unknown, negocio: NegocioOlx): Obj | null {
  const a = obj(x);
  const id = texto(a.listId);
  const url = https(texto(a.url));
  if (!id || !url) return null;
  const local = obj(a.locationDetails);
  const fotos = Array.isArray(a.images) ? a.images : [];
  const data = valor(a.date);
  return {
    listingId: id,
    url,
    title: texto(a.subject) || texto(a.title),
    categoryName: texto(a.category),
    city: texto(local.municipality),
    neighborhood: texto(local.neighbourhood),
    price: valor(a.priceValue ?? a.price),
    priceDisplay: texto(a.priceValue ?? a.price),
    oldPrice: valor(a.oldPrice),
    seller: { type: a.professionalAd ? "professional" : "private" },
    isBusiness: !!a.professionalAd,
    foto: https(texto(obj(fotos[0]).original)) || https(texto(a.thumbnail)) || undefined,
    properties: (Array.isArray(a.properties) ? a.properties : []).map((p) => ({ name: texto(obj(p).name), value: texto(obj(p).value) })),
    postedAt: data > 0 ? new Date(data * 1000).toISOString() : undefined,
    negocio,
  };
}

/** Os anúncios de uma página e o total que a OLX diz ter; null quando a página não é a da busca */
export function lerPaginaOlx(html: string, negocio: NegocioOlx): { itens: Obj[]; total: number } | null {
  const m = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  let dados: unknown;
  try {
    dados = JSON.parse(m[1]);
  } catch {
    return null;
  }
  const pp = obj(obj(obj(dados).props).pageProps);
  if (!Array.isArray(pp.ads)) return null;
  const itens = pp.ads.map((x) => anuncio(x, negocio)).filter((x): x is Obj => !!x);
  return { itens, total: valor(pp.totalOfAds) };
}

/** Quantas páginas o teste pode ler: o pedido, até o que sobra no mês e até a última página da OLX */
export const paginasPermitidas = (pedidas: number, usadas: number, teto: number) =>
  Math.max(0, Math.min(Math.trunc(pedidas) || 0, Math.max(...PAGINAS_POR_TESTE), MAX_PAGINAS_OLX, teto - usadas));

/** Mês do contador de páginas (o crédito grátis da Bright Data é mensal) */
export const mesDoContador = (agora: Date) => agora.toISOString().slice(0, 7);
