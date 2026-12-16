import { type Dia, diasEntre, hoje, lerData } from "./datas";
import { brl, lerValor, novoId, semAcento } from "./formato";
import { ehCelular } from "./contato";
import { acharEmpreendimento, EMPREENDIMENTOS, mediana, precoEstranho } from "./empreendimentos";
import { achar, type Linha } from "./planilha";
import type { Anuncio, ImovelSite, Regras } from "./tipos";

/** Modelos de imóvel que a busca entende; o texto vai na pesquisa do portal */
export const MODELOS = ["Casa", "Casa em condomínio", "Sobrado", "Apartamento", "Cobertura", "Lote", "Comercial", "Rural"] as const;

/** Portais que a busca pedida pela tela alcança */
export const PORTAIS_BUSCA = [
  { id: "olx", nome: "OLX" },
  { id: "zap", nome: "ZAP Imóveis" },
  { id: "vivareal", nome: "Viva Real" },
] as const;
export type PortalBusca = (typeof PORTAIS_BUSCA)[number]["id"];

/** Busca pedida pela tela: quem usa escolhe o que puxar dos portais */
export interface PedidoBusca {
  negocio: "venda" | "aluguel";
  /** sem a lista, todos os portais que o plano alcança */
  portais?: PortalBusca[];
  modelo?: string;
  empreendimento?: string;
  bairro?: string;
  min?: number;
  max?: number;
  /** quartos, no mínimo (4 = 4 ou mais) */
  quartos?: number;
  areaMin?: number;
  areaMax?: number;
  /** até quantos anúncios por portal; o servidor confere com o que o plano permite */
  limite?: number;
}

const valor = (x: unknown, teto = 1e9) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? Math.min(Math.round(x), teto) : undefined);
/** Aceita só os campos esperados, de tamanho limitado; o resto é descartado */
export function lerPedido(x: unknown): PedidoBusca | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (o.negocio !== "venda" && o.negocio !== "aluguel") return null;
  const modelo = MODELOS.find((m) => m === o.modelo);
  const empreendimento = EMPREENDIMENTOS.find((e) => e.nome === o.empreendimento)?.nome;
  const bairro =
    typeof o.bairro === "string"
      ? o.bairro
          .replace(/[^\p{L}\p{N} ]/gu, "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 40)
      : "";
  const portais = Array.isArray(o.portais) ? PORTAIS_BUSCA.map((p) => p.id).filter((id) => (o.portais as unknown[]).includes(id)) : [];
  const min = valor(o.min);
  const max = valor(o.max);
  const quartos = valor(o.quartos, 4);
  const areaMin = valor(o.areaMin, 1e6);
  const areaMax = valor(o.areaMax, 1e6);
  const limite = valor(o.limite, 1e5);
  return {
    negocio: o.negocio,
    ...(portais.length ? { portais } : {}),
    ...(modelo ? { modelo } : {}),
    ...(empreendimento ? { empreendimento } : {}),
    ...(bairro ? { bairro } : {}),
    ...(min ? { min } : {}),
    ...(max && (!min || max >= min) ? { max } : {}),
    ...(quartos ? { quartos } : {}),
    ...(areaMin ? { areaMin } : {}),
    ...(areaMax && (!areaMin || areaMax >= areaMin) ? { areaMax } : {}),
    ...(limite ? { limite } : {}),
  };
}

/** A mesma busca, com os filtros em qualquer ordem, dá a mesma chave: serve para não repetir a busca */
export function chaveDoPedido(p: PedidoBusca): string {
  const { portais, ...resto } = p;
  const campos = Object.entries(resto)
    .filter(([, v]) => v !== undefined && v !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${semAcento(String(v))}`);
  return [...campos, `portais=${[...(portais ?? [])].sort().join("+") || "todos"}`].join("&");
}

/** Endereço da busca na OLX de Anápolis: texto (modelo, empreendimento, bairro), preço, área e quartos */
export function urlOlx(p: PedidoBusca): string {
  const termo = [p.modelo, EMPREENDIMENTOS.find((e) => e.nome === p.empreendimento)?.busca, p.bairro].filter(Boolean).join(" ").toLowerCase();
  const q = new URLSearchParams({ sf: "1" });
  if (termo) q.set("q", termo);
  if (p.min) q.set("ps", String(p.min));
  if (p.max) q.set("pe", String(p.max));
  if (p.areaMin) q.set("ss", String(p.areaMin));
  if (p.areaMax) q.set("se", String(p.areaMax));
  if (p.quartos) q.set("ros", String(p.quartos));
  return `https://www.olx.com.br/imoveis/${p.negocio}/estado-go/anapolis?${q}`;
}

/** Tipos que o ZAP e o Viva Real entendem, para cada modelo do painel */
const TIPOS_GRUPO_ZAP: Record<string, string[]> = {
  Casa: ["house", "villa_house"],
  "Casa em condomínio": ["gated_house"],
  Sobrado: ["townhouse"],
  Apartamento: ["apartment", "studio", "kitnet", "flat", "loft"],
  Cobertura: ["penthouse"],
  Lote: ["residential_land"],
  Comercial: ["store", "office", "commercial_house", "corporate_floor", "building", "commercial_land", "storage"],
  Rural: ["farm"],
};
/** Entrada do coletor do ZAP e do Viva Real (mesmo autor, mesmos campos) para a busca da tela */
export function entradaZap(p: PedidoBusca, limite: number) {
  return {
    deal_type: p.negocio === "aluguel" ? "rent" : "sale",
    location: p.bairro ? `${p.bairro}, Anápolis` : "Anápolis",
    sort: "MOST_RECENT",
    limit: limite,
    maximize_coverage: false,
    ...(p.modelo && TIPOS_GRUPO_ZAP[p.modelo] ? { property_type: TIPOS_GRUPO_ZAP[p.modelo] } : {}),
    ...(p.quartos ? { min_bedroom: String(p.quartos) } : {}),
    ...(p.min ? { min_price: p.min } : {}),
    ...(p.max ? { max_price: p.max } : {}),
    ...(p.areaMin ? { min_sqm: p.areaMin } : {}),
    ...(p.areaMax ? { max_sqm: p.areaMax } : {}),
  };
}

/** Anúncio recém-lido, antes de entrar no acompanhamento */
export type Bruto = Pick<
  Anuncio,
  | "portal"
  | "url"
  | "titulo"
  | "tipo"
  | "bairro"
  | "cidade"
  | "preco"
  | "precoAnterior"
  | "area"
  | "quartos"
  | "anunciante"
  | "codAnunciante"
  | "particular"
  | "telefone"
  | "foto"
  | "empreendimento"
  | "idAnunciante"
  | "negocio"
  | "publicadoEm"
>;

// biome-ignore lint: formato muda conforme o coletor
type Obj = any;

const txt = (v: unknown) => (v == null ? "" : String(v).trim());
const nro = (v: unknown): number => (typeof v === "number" ? v : Array.isArray(v) ? nro(v[0]) : lerValor(txt(v)));
const portalDaUrl = (u: string) => (/zapimoveis/.test(u) ? "ZAP Imóveis" : /vivareal/.test(u) ? "Viva Real" : /olx\.com/.test(u) ? "OLX" : /62imoveis/.test(u) ? "62imóveis" : "");
const DONO = /propriet|particular|direto com o dono|pessoa f[ií]sica|^owner$|^private$/i;

const UNIDADES: Record<string, string> = {
  home: "Casa",
  two_story_house: "Sobrado",
  condominium: "Casa em condomínio",
  apartment: "Apartamento",
  penthouse: "Cobertura",
  flat: "Apartamento",
  kitnet: "Apartamento",
  residential_allotment_land: "Lote",
  allotment_land: "Lote",
  commercial_allotment_land: "Lote",
  commercial_building: "Comercial",
  office: "Comercial",
  business: "Comercial",
  shed_deposit_warehouse: "Comercial",
  farm: "Rural",
  country_house: "Rural",
};
/** A OLX separa o tipo em texto livre */
const tipoOlx = (t: string) => {
  const s = semAcento(t);
  if (/condom/.test(s)) return "Casa em condomínio";
  if (/cobertura/.test(s)) return "Cobertura";
  if (/apartamento|kitnet|flat|loft/.test(s)) return "Apartamento";
  if (/casa|sobrado/.test(s)) return "Casa";
  if (/sitio|chacara|fazenda/.test(s)) return "Rural";
  if (/terreno|lote/.test(s)) return "Lote";
  return /comerc|galp|loja|sala|predio/.test(s) ? "Comercial" : "";
};
/** "24000m²" e afins. Abaixo de 10 m² é campo preenchido por obrigação. */
const areaOlx = (t: string) => {
  const n = lerValor(t.replace(/m²|m2/gi, ""));
  return n >= 10 ? n : 0;
};
const unidade = (t: unknown) => UNIDADES[txt(Array.isArray(t) ? t[0] : t).toLowerCase()] ?? "";

/** Reconhece as saídas dos coletores da Apify (Zap e Viva Real, OLX) e planilha comum */
export function normalizar(x: unknown): Bruto | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Obj;
  let a: Bruto;
  if (o.identity && o.pricing) {
    // fatihtahta/zap-imoveis-scraper e vivareal-scraper
    const url = txt(o.source_context?.url);
    const v = o.entities?.seller ?? {};
    const r = o.attributes ?? {};
    a = {
      portal: portalDaUrl(url),
      url,
      titulo: txt(o.content?.title),
      tipo: unidade(r.unit_types) || unidade(r.property_type),
      bairro: txt(o.location?.neighborhood),
      cidade: txt(o.location?.city),
      preco: nro(o.pricing.offers?.find((f: Obj) => f.business_type === "sale")?.amount ?? o.pricing.amount),
      precoAnterior: 0,
      area: nro(r.area?.usable_area) || nro(r.area?.total_area),
      quartos: nro(r.rooms?.bedrooms),
      anunciante: txt(v.name),
      codAnunciante: txt(o.identity.external_id),
      particular: !v.license_number && (DONO.test(txt(v.name)) || /owner/i.test(txt(r.publisher_type))),
      telefone: txt(o.telefone) || undefined,
      foto: txt(o.foto) || undefined,
      idAnunciante: txt(v.account_id) || undefined,
      negocio:
        o.pricing.offers?.some((f: Obj) => /rent|rental|aluguel/i.test(txt(f.business_type))) && !o.pricing.offers?.some((f: Obj) => /sale/i.test(txt(f.business_type)))
          ? "aluguel"
          : "venda",
      publicadoEm: lerData(txt(o.timestamps?.created_at)) ?? undefined,
    };
  } else if (o.listingId && (o.seller || o.priceDisplay)) {
    // solidcode/olx-brazil-scraper
    const p = (n: RegExp) => txt((o.properties ?? []).find((q: Obj) => n.test(semAcento(txt(q?.name))))?.value);
    const dono = o.seller?.type === "private" || o.isBusiness === false;
    a = {
      portal: "OLX",
      url: txt(o.url),
      titulo: txt(o.title),
      tipo: tipoOlx(p(/real_estate_type|re_types/)) || tipoOlx(txt(o.categoryName)),
      bairro: txt(o.neighborhood),
      cidade: txt(o.city),
      preco: nro(o.price),
      precoAnterior: nro(o.oldPrice),
      area: areaOlx(p(/^size$|area|tamanho/)),
      quartos: nro(p(/^rooms$|quarto/)),
      anunciante: txt(o.seller?.name) || (dono ? "Proprietário" : ""),
      codAnunciante: "",
      particular: dono,
      telefone: txt(o.telefone) || undefined,
      foto: txt(o.foto) || undefined,
      idAnunciante: txt(o.seller?.id) || undefined,
      negocio: o.negocio === "aluguel" || /^aluguel/i.test(p(/real_estate_type|re_types/)) || /\/aluguel\//.test(txt(o.url)) ? "aluguel" : "venda",
      publicadoEm: lerData(txt(o.postedAt)) ?? undefined,
    };
  } else if (o.advertiserName !== undefined || o.usableArea !== undefined) {
    // gio21/vivareal-zap-scraper e parecidos
    const url = txt(o.url);
    a = {
      portal: portalDaUrl(url),
      url,
      titulo: txt(o.title),
      tipo: txt(o.unitTypeLabel) || unidade(o.unitType),
      bairro: txt(o.neighborhood),
      cidade: txt(o.city),
      preco: nro(o.price),
      precoAnterior: nro(o.previousPrice ?? o.previousValues?.price),
      area: nro(o.usableArea) || nro(o.totalArea),
      quartos: nro(o.bedrooms),
      anunciante: txt(o.advertiserName),
      codAnunciante: txt(o.externalId),
      particular: DONO.test(txt(o.advertiserType)) || DONO.test(txt(o.advertiserName)),
      publicadoEm: lerData(txt(o.createdAt)) ?? undefined,
    };
  } else {
    const l = o as Linha;
    const url = achar(l, /url|link/);
    a = {
      portal: achar(l, /portal|fonte|site/) || portalDaUrl(url) || "Planilha",
      url,
      titulo: achar(l, /titulo|title|anuncio/) || achar(l, /endereco/),
      tipo: achar(l, /tipo/),
      bairro: achar(l, /bairro|condominio|neighborhood/),
      cidade: achar(l, /cidade|city/),
      preco: lerValor(achar(l, /^preco$|^valor|^price/)),
      precoAnterior: lerValor(achar(l, /anterior/)),
      area: lerValor(achar(l, /area|m2|metr/)),
      quartos: lerValor(achar(l, /quarto|dorm|bedroom/)),
      anunciante: achar(l, /anunciante|imobiliaria|advertiser/),
      codAnunciante: achar(l, /codigo|external/),
      particular: DONO.test(achar(l, /anunciante|imobiliaria|advertiser/)),
      publicadoEm: lerData(achar(l, /publicado|data|created/)) ?? undefined,
    };
  }
  a.empreendimento = txt(o.empreendimento) || acharEmpreendimento(`${a.titulo} ${a.bairro}`) || undefined;
  if (!a.titulo) a.titulo = [a.tipo || "Imóvel", a.bairro].filter(Boolean).join(", ");
  return a.preco > 0 ? a : null;
}

const semPontos = (t: string) =>
  semAcento(t)
    .replace(/\b(residencial|condominio|cond|setor|bairro|jardim|parque|vila|loteamento|horizontal)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Mesmo anúncio em coletas diferentes: número do anúncio no fim do endereço */
/** Versões antigas gravaram "ZAP" para o ZAP Imóveis: o mesmo portal tem um nome só */
const MESMO_PORTAL: Record<string, string> = { ZAP: "ZAP Imóveis", VivaReal: "Viva Real" };
export const portalCanonico = (p: string) => MESMO_PORTAL[p] ?? p;

const chaveAnuncio = (a: Pick<Anuncio, "portal" | "url" | "titulo" | "bairro" | "area">) => {
  const p = portalCanonico(a.portal);
  const n = /(\d{6,})\/?(?:[?#].*)?$/.exec(a.url)?.[1];
  return n ? `${p}|${n}` : `${p}|${a.url || `${semPontos(a.titulo)}|${semPontos(a.bairro)}|${a.area}`}`;
};

/**
 * O que mudou de uma lista para a outra (novo ou diferente), para subir ao banco só isso. Campo vazio
 * conta como ausente.
 */
export function anunciosMudados(antes: Anuncio[], depois: Anuncio[]): Anuncio[] {
  const forma = (a: Anuncio) =>
    JSON.stringify(
      Object.entries(a)
        .filter(([, v]) => v !== undefined)
        .sort(([x], [y]) => x.localeCompare(y)),
    );
  const eram = new Map(antes.map((a) => [a.id, forma(a)]));
  return depois.filter((a) => eram.get(a.id) !== forma(a));
}

export interface Resultado {
  lista: Anuncio[];
  novos: number;
  baixaram: number;
  iguais: number;
  foraDaCidade: number;
}

/** Junta uma coleta: anúncio conhecido mantém situação e observação; preço menor vira sinal */
/** `rodada`: a busca que trouxe a coleta. Anúncio que já tinha vindo fica com a rodada em que chegou. */
export function mesclar(atuais: Anuncio[], brutos: Bruto[], cidade: string, ref: Dia = hoje(), rodada?: string): Resultado {
  const m = new Map(atuais.map((a) => [chaveAnuncio(a), a]));
  const r: Resultado = { lista: [], novos: 0, baixaram: 0, iguais: 0, foraDaCidade: 0 };
  const alvo = semAcento(cidade).trim();
  for (const b of brutos) {
    if (alvo && b.cidade && !semAcento(b.cidade).includes(alvo)) {
      r.foraDaCidade++;
      continue;
    }
    const k = chaveAnuncio(b);
    const a = m.get(k);
    if (!a) {
      r.novos++;
      m.set(k, { ...b, id: novoId(), primeiraVez: ref, vistoEm: ref, status: "abordar", obs: "", ...(rodada ? { rodada } : {}) });
      continue;
    }
    const baixou = b.preco < a.preco;
    if (baixou) r.baixaram++;
    else r.iguais++;
    m.set(k, {
      ...a,
      ...b,
      anunciante: b.anunciante || a.anunciante,
      area: b.area || a.area,
      quartos: b.quartos || a.quartos,
      bairro: b.bairro || a.bairro,
      telefone: b.telefone ?? a.telefone,
      foto: b.foto ?? a.foto,
      empreendimento: b.empreendimento ?? a.empreendimento,
      idAnunciante: b.idAnunciante ?? a.idAnunciante,
      negocio: b.negocio ?? a.negocio,
      telefoneDeOutro: b.telefone ? undefined : a.telefoneDeOutro,
      publicadoEm: a.publicadoEm ?? b.publicadoEm,
      precoAnterior: baixou ? a.preco : b.preco === a.preco ? Math.max(a.precoAnterior, b.precoAnterior) : b.precoAnterior,
      id: a.id,
      primeiraVez: a.primeiraVez,
      rodada: a.rodada,
      vistoEm: ref,
      // voltou ao ar
      saiuEm: undefined,
      status: a.status,
      obs: a.obs,
    });
  }
  r.lista = espalharTelefones([...m.values()]);
  return r;
}

/**
 * O número que o anunciante escreveu num anúncio vale para os outros dele no mesmo portal.
 * Celular ganha de fixo; o anúncio fica marcado para a tela dizer de onde veio.
 */
function espalharTelefones(lista: Anuncio[]): Anuncio[] {
  const chave = (a: Anuncio) => (a.idAnunciante ? `${a.portal}|${a.idAnunciante}` : "");
  const por = new Map<string, string>();
  for (const a of lista) {
    const k = chave(a);
    if (!k || !a.telefone || a.telefoneDeOutro) continue;
    const atual = por.get(k);
    if (!atual || (ehCelular(a.telefone) && !ehCelular(atual))) por.set(k, a.telefone);
  }
  return lista.map((a) => {
    const t = por.get(chave(a));
    return t && (!a.telefone || a.telefoneDeOutro) ? { ...a, telefone: t, telefoneDeOutro: true } : a;
  });
}

const perto = (x: number, y: number, tol: number) => x > 0 && y > 0 && Math.abs(x - y) / Math.max(x, y) <= tol;

// os mesmos textos voltam milhares de vezes ao agrupar: cada um se limpa uma vez só
const limpos = new Map<string, string>();
const limpo = (t: string) => {
  let l = limpos.get(t);
  if (l === undefined) {
    if (limpos.size > 50_000) limpos.clear();
    l = semPontos(t);
    limpos.set(t, l);
  }
  return l;
};
const ondeFica = new WeakMap<object, string>();
function lugares(a: { bairro: string; titulo: string; url: string }) {
  let l = ondeFica.get(a);
  if (l === undefined) {
    l = ` ${semPontos(`${a.bairro} ${a.titulo} ${a.url.replace(/[-/]/g, " ")}`)} `;
    ondeFica.set(a, l);
  }
  return l;
}
function mesmoLugar(a: { bairro: string; titulo: string; url: string }, nomes: string[]) {
  const onde = lugares(a);
  return nomes.some((x) => {
    const n = limpo(x);
    return n.length >= 4 && onde.includes(` ${n} `);
  });
}

/** Dois anúncios do mesmo imóvel, em imobiliárias ou portais diferentes */
function mesmoImovel(a: Anuncio, b: Anuncio) {
  // venda e aluguel do mesmo imóvel são captações diferentes: cada uma na sua linha, com o seu preço
  if ((a.negocio ?? "venda") !== (b.negocio ?? "venda")) return false;
  if (!perto(a.area, b.area, 0.02) || !perto(a.preco, b.preco, 0.08)) return false;
  if (a.quartos && b.quartos && Math.abs(a.quartos - b.quartos) > 1) return false;
  return mesmoLugar(a, [b.bairro]) || mesmoLugar(b, [a.bairro]);
}

/** O que a Sarto já tem: anúncio dela mesma ou imóvel igual na carteira do site */
function naCarteiraDaSarto(a: Anuncio, carteira: ImovelSite[]): ImovelSite | "sarto" | null {
  const daSarto = /\bsarto\b/i.test(a.anunciante) || /\b36\.?221\b/.test(a.anunciante);
  if (daSarto) return carteira.find((i) => a.codAnunciante && i.cod.toUpperCase() === a.codAnunciante.toUpperCase()) ?? "sarto";
  return (
    carteira.find(
      (i) =>
        (perto(a.area, i.area ?? 0, 0.02) || perto(a.area, i.terreno ?? 0, 0.01)) &&
        perto(a.preco, i.venda ?? 0, 0.06) &&
        !(a.quartos && (i.quartos ?? i.suites) && Math.abs(a.quartos - (i.quartos ?? i.suites ?? 0)) > 1) &&
        mesmoLugar(a, [i.bairro ?? "", i.cond ?? ""]),
    ) ?? null
  );
}

/** Empreendimento do anúncio: o que veio da coleta ou o que o título e o bairro citam */
const empreendimentoDe = (a: Pick<Anuncio, "empreendimento" | "titulo" | "bairro">, extras: string[] = []) =>
  a.empreendimento || acharEmpreendimento(`${a.titulo} ${a.bairro}`, extras);

const extrasDe = (r: Regras) => r.padraoBairros.split(/[,;\n]/).filter((x) => x.trim());

/** Está no padrão se cita um empreendimento acompanhado. Preço só filtra quando a Sarto define um. */
export function dentroPadrao(a: Pick<Anuncio, "preco" | "bairro" | "titulo" | "url" | "empreendimento" | "negocio">, r: Regras) {
  // aluguel: empreendimento acompanhado ou o mínimo que a Sarto administra
  if (a.negocio === "aluguel") return a.preco >= r.locacaoMinimo || !!empreendimentoDe(a, extrasDe(r));
  if ((r.padraoPrecoMin > 0 && a.preco < r.padraoPrecoMin) || (r.padraoPrecoMax > 0 && a.preco > r.padraoPrecoMax)) return false;
  return !!empreendimentoDe(a, extrasDe(r));
}

export interface Grupo {
  id: string;
  principal: Anuncio;
  outros: Anuncio[];
  sarto: ImovelSite | "sarto" | null;
  noPadrao: boolean;
  empreendimento: string;
  /** preço de digitação errada ou só do ágio */
  precoEstranho: boolean;
  novo: boolean;
  baixou: number;
  parado: number;
  particular: boolean;
  peso: number;
  motivos: string[];
}

/** Quem dá para chamar: o dono com telefone, depois qualquer telefone, depois o anúncio do dono */
export function melhorContato(g: Pick<Grupo, "principal" | "outros">): Anuncio {
  const l = [g.principal, ...g.outros];
  return l.find((a) => a.particular && a.telefone) ?? l.find((a) => a.particular) ?? l.find((a) => a.telefone) ?? g.principal;
}

export const precoM2 = (a: Pick<Anuncio, "preco" | "area">) => (a.area >= 10 ? a.preco / a.area : 0);

/** Uma linha por imóvel: junta repetidos, marca o que já é da Sarto e ordena por chance de captar */
export function montarGrupos(anuncios: Anuncio[], carteira: ImovelSite[], r: Regras, ref: Dia = hoje()): Grupo[] {
  const grupos: Anuncio[][] = [];
  // compara só dentro da mesma faixa de área, para não cruzar milhares com milhares
  // cada grupo entra uma vez na sua faixa (antes entrava uma vez por anúncio e era comparado de novo)
  const porArea = new Map<number, Set<number>>();
  for (const a of anuncios) {
    const faixa = Math.round(a.area / 10);
    let i: number | undefined;
    if (a.area)
      for (const f of [faixa - 1, faixa, faixa + 1]) {
        for (const g of porArea.get(f) ?? []) {
          if (grupos[g].some((b) => mesmoImovel(a, b))) {
            i = g;
            break;
          }
        }
        if (i !== undefined) break;
      }
    const g = i ?? grupos.push([]) - 1;
    grupos[g].push(a);
    const naFaixa = porArea.get(faixa) ?? new Set<number>();
    naFaixa.add(g);
    porArea.set(faixa, naFaixa);
  }
  const extras = extrasDe(r);
  const emp = new Map(anuncios.map((a) => [a.id, empreendimentoDe(a, extras)]));
  const precos = new Map<string, number[]>();
  for (const a of anuncios) {
    const e = emp.get(a.id);
    if (e) precos.set(`${e}|${a.negocio ?? "venda"}`, [...(precos.get(`${e}|${a.negocio ?? "venda"}`) ?? []), a.preco]);
  }
  const medianas = new Map([...precos].map(([e, v]) => [e, mediana(v)]));
  return grupos
    .map((g): Grupo => {
      const ord = [...g].sort((x, y) => Number(y.particular) - Number(x.particular) || Number(y.status !== "abordar") - Number(x.status !== "abordar") || x.preco - y.preco);
      const p = ord[0];
      const sarto = g.map((a) => naCarteiraDaSarto(a, carteira)).find(Boolean) ?? null;
      const particular = g.some((a) => a.particular);
      const baixou = Math.max(0, ...g.map((a) => (a.precoAnterior > a.preco ? a.precoAnterior - a.preco : 0)));
      const pub = g
        .map((a) => a.publicadoEm)
        .filter((d): d is string => !!d)
        .sort()[0];
      const parado = pub ? diasEntre(pub, ref) : 0;
      const novo = diasEntre(p.primeiraVez, ref) < 7;
      const empreendimento = g.map((a) => emp.get(a.id)).find(Boolean) ?? "";
      const estranho = precoEstranho(p.preco, medianas.get(`${empreendimento}|${p.negocio ?? "venda"}`) ?? 0, p.negocio);
      const motivos: string[] = [];
      if (estranho) motivos.push("preço a conferir");
      if (particular) motivos.push("do próprio dono");
      if (baixou) motivos.push(`baixou ${brl(baixou, false)}`);
      if (parado >= 90) motivos.push(`parado há ${parado} dias`);
      if (g.length > 1) motivos.push(`em ${g.length} anúncios`);
      const saiu = g.every((a) => a.saiuEm) ? g.map((a) => a.saiuEm as Dia).sort()[g.length - 1] : "";
      if (saiu) motivos.push(`saiu do ar em ${saiu.slice(8, 10)}/${saiu.slice(5, 7)}`);
      const peso = (particular ? 4 : 0) + (parado >= 90 ? 2 : 0) + (baixou ? 2 : 0) + (g.length > 1 ? 1 : 0);
      return {
        id: p.id,
        principal: p,
        outros: ord.slice(1),
        sarto,
        noPadrao: g.some((a) => dentroPadrao({ ...a, empreendimento: empreendimento || a.empreendimento }, r)),
        empreendimento,
        precoEstranho: estranho,
        novo,
        baixou,
        parado,
        particular,
        peso,
        motivos,
      };
    })
    .sort((x, y) => y.peso - x.peso || y.principal.preco - x.principal.preco);
}

/** Custo da coleta na Apify, com os preços publicados em novembro de 2026 */
const APIFY = { zapPorMil: 1.99, olxPorMil: 1.2, gratis: 5, starter: 19, dolar: 5.86 };
export function custoApify(anunciosZap: number, anunciosOlx: number, coletasMes: number) {
  const usd = ((anunciosZap * APIFY.zapPorMil + anunciosOlx * APIFY.olxPorMil) / 1000) * coletasMes;
  const pago = usd <= APIFY.gratis ? 0 : Math.max(APIFY.starter, usd);
  return { uso: usd, pago, reais: pago * APIFY.dolar };
}
