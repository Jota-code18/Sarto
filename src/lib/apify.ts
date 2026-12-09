import { fotoDoMolde, telefone, telefoneNoTexto } from "./contato";
import { limiteDaBusca, portaisDaBusca, reservaDaBusca } from "./custoVarredura";
import { type Dia, hoje } from "./datas";
import { acharEmpreendimento, empreendimentoDaBusca } from "./empreendimentos";
import { custoSemanaInteira, guardadoParaSemanas, type IdSemanal, orcamentoDaSemana, parteDaSemana, planejarSemana, SEMANAIS, type Tamanho } from "./planoVarredura";
import { chaveDoPedido, entradaZap, type PedidoBusca, type PortalBusca, urlOlx } from "./varredura";

/** Só roda no servidor: a chave da Apify nunca chega ao navegador. */
const BASE = process.env.APIFY_BASE ?? "https://api.apify.com/v2";
const ZAP = "fatihtahta~zap-imoveis-scraper";
const VIVA_REAL = "fatihtahta~vivareal-scraper";
const OLX = "solidcode~olx-brazil-scraper";
const ATORES = [ZAP, VIVA_REAL, OLX];
/** Crédito gratuito por padrão. Com plano pago, APIFY_TETO_MES sobe o teto e a varredura passa a cobrir a cidade inteira. */
const TETO_MES = Math.max(1, Number(process.env.APIFY_TETO_MES) || 4.95);
/** Acima do crédito gratuito, há plano pago (o Starter, de US$ 19, já conta): os três portais na busca com filtro */
const PAGO = TETO_MES > 5;
const OLX_VENDA = "https://www.olx.com.br/imoveis/venda/estado-go/anapolis";
const OLX_ALUGUEL = "https://www.olx.com.br/imoveis/aluguel/estado-go/anapolis";

const olx = (urls: string[], detalhes: boolean) => (limite: number) => ({ searchUrls: urls, searchQueries: [], maxResults: limite, sortBy: "newest", enrichDetails: detalhes });
const zap = (negocio: "sale" | "rent") => (limite: number, inteira: boolean) => ({
  deal_type: negocio,
  location: "Anápolis",
  sort: "MOST_RECENT",
  limit: limite,
  maximize_coverage: inteira,
});

/**
 * Varredura aberta: a cidade inteira, sem preço mínimo nem lista de empreendimentos (lote e anúncio só com
 * o ágio também entram). Quem usa filtra na tela ou pede uma busca com os próprios filtros (`iniciarBusca`).
 * Toda semana, cada portal inteiro, até onde o dinheiro da semana alcança (`planoVarredura`).
 */
const ENTRADA: Record<IdSemanal, { ator: string; entrada: (limite: number, inteira: boolean) => object }> = {
  donos: { ator: OLX, entrada: olx([`${OLX_VENDA}?sf=1&f=p`], true) },
  olx: { ator: OLX, entrada: olx([`${OLX_VENDA}?sf=1`], false) },
  aluguel: { ator: OLX, entrada: olx([`${OLX_ALUGUEL}?sf=1`], false) },
  zap: { ator: ZAP, entrada: zap("sale") },
  "zap-aluguel": { ator: ZAP, entrada: zap("rent") },
  vivareal: { ator: VIVA_REAL, entrada: (limite, inteira) => ({ deal_type: "sale", location: "Anápolis", limit: limite, maximize_coverage: inteira }) },
};

export interface Rodada {
  id: string;
  ator: string;
  status: string;
  inicio: string;
  dataset: string;
  custo: number;
  /** qual busca, guardada no nome da rodada da Apify */
  busca: string;
}

async function api(caminho: string, init?: RequestInit) {
  const r = await fetch(`${BASE}${caminho}`, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
    headers: { Authorization: `Bearer ${process.env.APIFY_TOKEN}`, "Content-Type": "application/json" },
  });
  if (!r.ok) throw new Error(r.status === 401 ? "A Apify recusou a chave" : `A Apify respondeu ${r.status}`);
  return r.json();
}

const rodada =
  (ator: string) =>
  (d: {
    id: string;
    status: string;
    startedAt: string;
    defaultDatasetId: string;
    usageTotalUsd?: number;
    options?: { build?: string };
    meta?: { userAgent?: string };
    generalAccess?: string;
    buildNumber?: string;
    title?: string;
  }): Rodada => ({
    id: d.id,
    ator,
    status: d.status,
    inicio: d.startedAt,
    dataset: d.defaultDatasetId,
    custo: d.usageTotalUsd ?? 0,
    busca: "",
  });

/** A Apify não guarda qual busca gerou a rodada: o painel anota num armazenamento da própria conta */
const ANOTACOES = "sarto-varredura";
async function anotacoes(): Promise<{ loja: string; buscas: Record<string, string> }> {
  const loja = (await api(`/key-value-stores?name=${ANOTACOES}`, { method: "POST" })).data.id as string;
  const r = await fetch(`${BASE}/key-value-stores/${loja}/records/buscas`, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${process.env.APIFY_TOKEN}` },
  });
  const buscas = r.ok ? await r.json().catch(() => ({})) : {};
  return { loja, buscas: buscas && typeof buscas === "object" ? buscas : {} };
}
/** Guarda e lê um registro no mesmo armazenamento (ex.: a leitura do Canal Pro) */
export async function guardarRegistro(chave: string, valor: unknown) {
  const { loja } = await anotacoes();
  await api(`/key-value-stores/${loja}/records/${encodeURIComponent(chave)}`, { method: "PUT", body: JSON.stringify(valor) });
}
export async function lerRegistro(chave: string): Promise<unknown> {
  const { loja } = await anotacoes();
  const r = await fetch(`${BASE}/key-value-stores/${loja}/records/${encodeURIComponent(chave)}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${process.env.APIFY_TOKEN}` },
  });
  return r.ok ? r.json().catch(() => null) : null;
}

async function anotar(id: string, busca: string) {
  const { loja, buscas } = await anotacoes();
  // guarda só as 200 mais novas
  const novas = Object.fromEntries([...Object.entries({ ...buscas, [id]: busca })].slice(-200));
  await api(`/key-value-stores/${loja}/records/buscas`, { method: "PUT", body: JSON.stringify(novas) });
}

/** De todos os coletores, da mais nova para a mais antiga */
export async function rodadas(): Promise<Rodada[]> {
  const [l, { buscas }] = await Promise.all([
    Promise.all(ATORES.map(async (c) => (await api(`/acts/${c}/runs?desc=1&limit=30`)).data.items.map(rodada(c)) as Rodada[])),
    anotacoes(),
  ]);
  return l
    .flat()
    .map((r) => ({ ...r, busca: buscas[r.id] ?? "" }))
    .sort((x, y) => y.inicio.localeCompare(x.inicio));
}

async function cicloDoMes(): Promise<{ gasto: number; inicio: Dia; fim: Dia }> {
  const j = await api("/users/me/limits");
  const c = j.data?.monthlyUsageCycle;
  return { gasto: Number(j.data?.current?.monthlyUsageUsd ?? 0), inicio: diaDoCiclo(c?.startAt, false), fim: diaDoCiclo(c?.endAt, true) };
}

const VIVA = new Set(["READY", "RUNNING", "TIMING-OUT", "ABORTING"]);
export const rodando = (r: Rodada) => VIVA.has(r.status);
/** Interrompida por tempo ou teto ainda entrega o que já foi pago */
export const tetoDoMes = () => TETO_MES;
export const entregou = (r: Rodada) => r.status === "SUCCEEDED" || r.status === "TIMED-OUT" || r.status === "ABORTED";

/** Até quantos anúncios cada rodada semanal pediu e o tamanho medido de cada busca */
interface Semana {
  limites: Record<string, number>;
  tamanhos: Partial<Record<IdSemanal, Tamanho & { rodada: string }>>;
}
const lerSemana = async (): Promise<Semana> => {
  const s = (await lerRegistro("semana").catch(() => null)) as Partial<Semana> | null;
  return { limites: s?.limites ?? {}, tamanhos: s?.tamanhos ?? {} };
};

/** Quantos anúncios a rodada entregou; o que veio abaixo do limite pedido é o portal inteiro */
async function medir(s: Semana, rs: Rodada[]) {
  for (const b of SEMANAIS) {
    const r = rs.find((x) => x.busca === b.id && entregou(x));
    if (!r || s.tamanhos[b.id]?.rodada === r.id || !s.limites[r.id]) continue;
    const n = Number((await api(`/datasets/${encodeURIComponent(r.dataset)}`).catch(() => null))?.data?.itemCount);
    if (Number.isFinite(n)) s.tamanhos[b.id] = { visto: n, completo: r.status === "SUCCEEDED" && n < s.limites[r.id], rodada: r.id };
  }
}

/** Início e fim do ciclo de cobrança da Apify; sem eles, o mês do calendário */
const diaDoCiclo = (iso: unknown, fim: boolean): Dia => {
  if (typeof iso === "string" && /^\d{4}-\d{2}-\d{2}/.test(iso)) return iso.slice(0, 10);
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + (fim ? 1 : 0), fim ? 0 : 1)).toISOString().slice(0, 10);
};
/** A varredura desta semana já rodou (ou está rodando) */
const rodouEstaSemana = (rs: Rodada[]) => rs.some((r) => SEMANAIS.some((b) => b.id === r.busca) && Date.now() - Date.parse(r.inicio) < 24 * 6 * 36e5);

/** A semana de cada busca: uma rodada a cada 6 dias. Nunca passa do teto do mês. */
export async function iniciar(): Promise<{ ok: boolean; motivo?: string }> {
  const rs = await rodadas();
  if (rs.some(rodando)) return { ok: true, motivo: "Já há uma varredura em andamento" };
  // conta também a que falhou, para não gastar em repetição
  const livre = (id: string) => {
    const r = rs.find((x) => x.busca === id);
    return !r || Date.now() - Date.parse(r.inicio) >= (entregou(r) ? 24 * 6 : 1) * 36e5;
  };
  const jaRodou = "A varredura da semana já rodou. Para buscar agora, use os filtros.";
  if (!SEMANAIS.some((b) => livre(b.id))) return { ok: false, motivo: jaRodou };
  const semana = await lerSemana();
  await medir(semana, rs);
  const { gasto, inicio, fim } = await cicloDoMes();
  // o que já rodou nesta semana sai da parte dela; o resto vai para as buscas que ainda não rodaram
  const gastoNaSemana = rs.filter((r) => SEMANAIS.some((b) => b.id === r.busca) && !livre(r.busca)).reduce((s, r) => s + r.custo, 0);
  const orcamento = orcamentoDaSemana(TETO_MES, gasto, parteDaSemana(TETO_MES, inicio, fim) - gastoNaSemana);
  const plano = planejarSemana(
    orcamento,
    semana.tamanhos,
    SEMANAIS.filter((b) => livre(b.id)),
  );
  if (!plano.length && rodouEstaSemana(rs)) return { ok: false, motivo: jaRodou };
  let reservado = 0;
  let iniciadas = 0;
  let falha: unknown;
  for (const item of plano) {
    if (!livre(item.id) || gasto + reservado + item.reserva > TETO_MES) continue;
    const { ator, entrada } = ENTRADA[item.id];
    reservado += item.reserva; // mesmo se a resposta falhar, a rodada pode ter começado
    try {
      const r = await api(`/acts/${ator}/runs?maxTotalChargeUsd=${item.reserva}&timeout=7200`, {
        method: "POST",
        body: JSON.stringify(entrada(item.limite, item.cobertura >= 1)),
      });
      await anotar(r.data.id, item.id).catch(() => undefined);
      semana.limites[r.data.id] = item.limite;
      iniciadas++;
    } catch (e) {
      falha = e;
    }
  }
  // guarda só as 60 mais novas
  semana.limites = Object.fromEntries(Object.entries(semana.limites).slice(-60));
  await guardarRegistro("semana", semana).catch(() => undefined);
  if (iniciadas) return falha ? { ok: true, motivo: "Parte da varredura não iniciou" } : { ok: true };
  if (falha) throw falha;
  return { ok: false, motivo: `Crédito do mês no fim (US$ ${gasto.toFixed(2)} de ${TETO_MES.toFixed(0)}). Volta no próximo ciclo.` };
}

/** O plano desta semana, para a tela mostrar o que a varredura cobre */
export async function planoDaSemana(rs: Rodada[]) {
  const [semana, { gasto, inicio, fim }] = await Promise.all([lerSemana(), cicloDoMes()]);
  const parte = parteDaSemana(TETO_MES, inicio, fim);
  const orcamento = orcamentoDaSemana(TETO_MES, gasto, parte);
  // o que a busca com filtro pode usar sem tirar das segundas que faltam
  const paraBuscas = Math.max(0, TETO_MES - gasto - guardadoParaSemanas(parte, hoje(), fim, rodouEstaSemana(rs)));
  return { gasto, orcamento, paraBuscas, itens: planejarSemana(orcamento, semana.tamanhos), semanaInteira: custoSemanaInteira(semana.tamanhos), limites: semana.limites };
}

/**
 * Busca pedida pela tela, com os filtros de quem pede. No crédito gratuito só a OLX (a mais barata);
 * com o plano pago (APIFY_TETO_MES de 25 para cima), também o ZAP e o Viva Real. Quem pede escolhe até
 * quantos anúncios por portal, e a reserva de cada rodada sai do preço do coletor (`custoVarredura`).
 * A mesma busca não roda de novo em 24 horas: o que ela trouxe já está na lista.
 */
const ATOR_DO_PORTAL: Record<PortalBusca, string> = { olx: OLX, zap: ZAP, vivareal: VIVA_REAL };
const REPETE_EM_HORAS = 24;
export const planoPago = () => PAGO;
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export async function iniciarBusca(p: PedidoBusca): Promise<{ ok: boolean; motivo?: string }> {
  const rs = await rodadas();
  if (rs.some(rodando)) return { ok: false, motivo: "Já há uma varredura em andamento. Tente quando ela terminar." };
  const limite = limiteDaBusca(p, PAGO);
  const marca = `pedida-${p.negocio}|${chaveDoPedido({ ...p, limite })}`;
  const igual = rs.find((r) => r.busca === marca && entregou(r) && Date.now() - Date.parse(r.inicio) < REPETE_EM_HORAS * 36e5);
  if (igual) return { ok: false, motivo: `Essa mesma busca rodou às ${hora(igual.inicio)}. O que ela trouxe já está na lista; mude um filtro para buscar outros imóveis.` };
  const { gasto, inicio, fim } = await cicloDoMes();
  // a busca não tira das varreduras que ainda vão rodar no ciclo
  const limiteGasto = TETO_MES - guardadoParaSemanas(parteDaSemana(TETO_MES, inicio, fim), hoje(), fim, rodouEstaSemana(rs));
  let reservado = 0;
  const feitos: string[] = [];
  let falha: unknown;
  const fora: string[] = [];
  for (const portal of portaisDaBusca(p, PAGO)) {
    const ator = ATOR_DO_PORTAL[portal];
    const teto = reservaDaBusca(portal, limite);
    const nome = portal === "olx" ? "OLX" : portal === "zap" ? "ZAP" : "Viva Real";
    if (gasto + reservado + teto > limiteGasto) {
      fora.push(nome);
      continue;
    }
    reservado += teto;
    try {
      const entrada = portal === "olx" ? olx([urlOlx(p)], true)(limite) : entradaZap(p, limite);
      const r = await api(`/acts/${ator}/runs?maxTotalChargeUsd=${teto}&timeout=3600`, { method: "POST", body: JSON.stringify(entrada) });
      await anotar(r.data.id, marca).catch(() => undefined);
      feitos.push(nome);
    } catch (e) {
      falha = e;
    }
  }
  const semCredito = fora.length ? ` ${fora.join(" e ")} ficou de fora: o resto do crédito é das varreduras de segunda.` : "";
  if (feitos.length) return { ok: true, motivo: `Buscando no ${feitos.join(", ")} com esses filtros. Os imóveis novos entram sozinhos em alguns minutos.${semCredito}` };
  if (falha) throw falha;
  return {
    ok: false,
    motivo: `Essa busca não cabe: o que sobra do crédito (US$ ${Math.max(0, limiteGasto - gasto).toFixed(2)}) fica para as varreduras de segunda. Peça menos anúncios ou um portal só.`,
  };
}

/** Só os campos que o painel usa. Do texto do anúncio sai apenas o telefone; o texto fica no servidor. */
export async function itens({ dataset, ator, busca }: Rodada, offset: number) {
  const negocio = busca === "aluguel" || busca === "zap-aluguel" || busca.startsWith("pedida-aluguel") ? "aluguel" : undefined;
  const campos =
    ator === OLX
      ? "listingId,url,title,description,categoryName,neighborhood,city,price,oldPrice,priceDisplay,properties,seller,isBusiness,postedAt,thumbnailUrl,photos,searchUrl"
      : "identity,source_context,timestamps,content,pricing,location,attributes,entities,media,contact";
  // biome-ignore lint/suspicious/noExplicitAny: formato muda conforme o coletor
  const l: Record<string, any>[] = await api(`/datasets/${encodeURIComponent(dataset)}/items?clean=1&offset=${offset}&limit=400&fields=${campos}`);
  if (ator === OLX)
    return l.map((o) => ({
      listingId: o.listingId,
      url: o.url,
      title: o.title,
      categoryName: o.categoryName,
      neighborhood: o.neighborhood,
      city: o.city,
      price: o.price,
      oldPrice: o.oldPrice,
      priceDisplay: o.priceDisplay ?? "",
      properties: o.properties,
      seller: { name: o.seller?.name, type: o.seller?.type, id: o.seller?.id },
      isBusiness: o.isBusiness,
      postedAt: o.postedAt,
      foto: fotoDoMolde(o.photos?.[0] ?? o.thumbnailUrl),
      telefone: telefoneNoTexto(`${o.title ?? ""} ${o.description ?? ""}`),
      // achado pela busca de um prédio: vale o prédio, mesmo que o título não diga
      empreendimento: acharEmpreendimento(`${o.title ?? ""} ${o.neighborhood ?? ""} ${o.description ?? ""}`) || empreendimentoDaBusca(o.searchUrl),
      negocio,
    }));
  return l.map((o) => ({
    identity: { external_id: o.identity?.external_id },
    source_context: { url: o.source_context?.url },
    timestamps: { created_at: o.timestamps?.created_at },
    content: { title: o.content?.title },
    pricing: { amount: o.pricing?.amount, offers: o.pricing?.offers },
    location: { neighborhood: o.location?.neighborhood, city: o.location?.city },
    attributes: {
      unit_types: o.attributes?.unit_types,
      property_type: o.attributes?.property_type,
      rooms: o.attributes?.rooms,
      area: o.attributes?.area,
      publisher_type: o.attributes?.publisher_type,
    },
    entities: {
      seller: {
        name: o.entities?.seller?.name,
        license_number: o.entities?.seller?.license_number,
        account_id: o.entities?.seller?.account_id ?? o.entities?.seller?.advertiser_id,
      },
    },
    foto: fotoDoMolde(o.media?.images?.[0]?.url),
    telefone: telefone(o.contact?.whatsapp) || (o.contact?.phones ?? []).map(telefone).find(Boolean) || "",
    empreendimento: acharEmpreendimento(`${o.content?.title ?? ""} ${o.location?.neighborhood ?? ""} ${o.content?.description ?? ""}`),
  }));
}
