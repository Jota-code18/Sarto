import { fotoDoMolde, telefone, telefoneNoTexto } from "./contato";
import { centavos, limiteDaBusca, portaisDaBusca, reservaDaBusca } from "./custoVarredura";
import { type Dia, hoje } from "./datas";
import { acharEmpreendimento, empreendimentoDaBusca } from "./empreendimentos";
import {
  AVULSAS,
  buscaDaRodada,
  cicloDaVarredura,
  custoSemanaInteira,
  type IdBusca,
  MARCA_AVULSA,
  orcamentoDaSemana,
  type PedidoAvulso,
  planejarSemana,
  planoAvulso,
  SEMANAIS,
  type Tamanho,
  totalAvulso,
} from "./planoVarredura";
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
const ENTRADA: Record<IdBusca, { ator: string; entrada: (limite: number, inteira: boolean) => object }> = {
  donos: { ator: OLX, entrada: olx([`${OLX_VENDA}?sf=1&f=p`], true) },
  olx: { ator: OLX, entrada: olx([`${OLX_VENDA}?sf=1`], false) },
  aluguel: { ator: OLX, entrada: olx([`${OLX_ALUGUEL}?sf=1`], false) },
  zap: { ator: ZAP, entrada: zap("sale") },
  "zap-aluguel": { ator: ZAP, entrada: zap("rent") },
  vivareal: { ator: VIVA_REAL, entrada: (limite, inteira) => ({ deal_type: "sale", location: "Anápolis", limit: limite, maximize_coverage: inteira }) },
  "vivareal-aluguel": { ator: VIVA_REAL, entrada: (limite, inteira) => ({ deal_type: "rent", location: "Anápolis", limit: limite, maximize_coverage: inteira }) },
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

/**
 * O ciclo de cobrança da Apify. O teto é o menor entre APIFY_TETO_MES e o limite da própria conta (Billing →
 * Limits): rodada acima do limite da conta é recusada pela Apify.
 */
async function cicloDoMes(): Promise<{ gasto: number; inicio: Dia; fim: Dia; teto: number; limiteConta: number }> {
  const j = await api("/users/me/limits");
  const c = j.data?.monthlyUsageCycle;
  const conta = Number(j.data?.limits?.maxMonthlyUsageUsd);
  const limiteConta = Number.isFinite(conta) && conta > 0 ? conta : 0;
  return {
    gasto: Number(j.data?.current?.monthlyUsageUsd ?? 0),
    inicio: diaDoCiclo(c?.startAt, false),
    fim: diaDoCiclo(c?.endAt, true),
    teto: limiteConta ? Math.min(TETO_MES, limiteConta) : TETO_MES,
    limiteConta,
  };
}

const VIVA = new Set(["READY", "RUNNING", "TIMING-OUT", "ABORTING"]);
export const rodando = (r: Rodada) => VIVA.has(r.status);
/** Interrompida por tempo ou teto ainda entrega o que já foi pago */
export const tetoDoMes = () => TETO_MES;
export const entregou = (r: Rodada) => r.status === "SUCCEEDED" || r.status === "TIMED-OUT" || r.status === "ABORTED";

/** Até quantos anúncios cada rodada semanal pediu e o tamanho medido de cada busca */
interface Semana {
  limites: Record<string, number>;
  tamanhos: Partial<Record<IdBusca, Tamanho & { rodada: string }>>;
  /** quando a varredura inteira do rodízio começou */
  rodizio?: Dia;
}
const lerSemana = async (): Promise<Semana> => {
  const s = (await lerRegistro("semana").catch(() => null)) as Partial<Semana> | null;
  return { limites: s?.limites ?? {}, tamanhos: s?.tamanhos ?? {}, ...(typeof s?.rodizio === "string" ? { rodizio: s.rodizio } : {}) };
};

/** Quantos anúncios a rodada entregou; o que veio abaixo do limite pedido é o portal inteiro */
async function medir(s: Semana, rs: Rodada[]) {
  // a avulsa também mede: a rodada mais nova da busca, semanal ou avulsa
  for (const b of [...SEMANAIS, ...AVULSAS.filter((a) => !SEMANAIS.some((x) => x.id === a.id))]) {
    const r = rs.find((x) => (x.busca === b.id || x.busca === `${MARCA_AVULSA}${b.id}`) && entregou(x));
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
const daSemana = (r: Rodada) => SEMANAIS.some((b) => b.id === r.busca) && Date.now() - Date.parse(r.inicio) < 24 * 6 * 36e5;

/** Onde o ciclo está: a parte desta semana, o rodízio e o que fica guardado para as segundas */
async function estado(rs: Rodada[], semana: Semana) {
  const c = await cicloDoMes();
  const gastoNaSemana = rs.filter(daSemana).reduce((s, r) => s + r.custo, 0);
  const v = cicloDaVarredura(
    {
      teto: c.teto,
      inicio: c.inicio,
      fim: c.fim,
      hoje: hoje(),
      gasto: c.gasto,
      gastoNaSemana,
      rodouEstaSemana: rs.some(daSemana),
      ...(semana.rodizio ? { rodizioEm: semana.rodizio } : {}),
    },
    semana.tamanhos,
  );
  return { ...c, ...v, gastoNaSemana, paraBuscas: Math.max(0, c.teto - c.gasto - v.guardado) };
}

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
  const e = await estado(rs, semana);
  // o que já rodou nesta semana saiu da parte dela; o resto vai para as buscas que ainda não rodaram
  const plano = planejarSemana(
    e.orcamento,
    semana.tamanhos,
    e.buscas.filter((b) => livre(b.id)),
    e.pendente,
  );
  if (!plano.length && rs.some(daSemana)) return { ok: false, motivo: jaRodou };
  let reservado = 0;
  let iniciadas = 0;
  let falha: unknown;
  for (const item of plano) {
    if (e.gasto + reservado + item.reserva > e.teto) continue;
    const { ator, entrada } = ENTRADA[item.id];
    reservado += item.reserva; // mesmo se a resposta falhar, a rodada pode ter começado
    try {
      const r = await api(`/acts/${ator}/runs?maxTotalChargeUsd=${item.reserva}&timeout=7200`, {
        method: "POST",
        body: JSON.stringify(entrada(item.limite, item.cobertura >= 1)),
      });
      await anotar(r.data.id, item.id).catch(() => undefined);
      semana.limites[r.data.id] = item.limite;
      if (item.rodizio) semana.rodizio = hoje();
      iniciadas++;
    } catch (x) {
      falha = x;
    }
  }
  // guarda só as 60 mais novas
  semana.limites = Object.fromEntries(Object.entries(semana.limites).slice(-60));
  await guardarRegistro("semana", semana).catch(() => undefined);
  if (iniciadas) return falha ? { ok: true, motivo: "Parte da varredura não iniciou" } : { ok: true };
  if (falha) throw falha;
  return { ok: false, motivo: `Crédito do mês no fim (US$ ${e.gasto.toFixed(2)} de ${e.teto.toFixed(0)}). Volta no próximo ciclo.` };
}

/** O plano desta semana, para a tela mostrar o que a varredura cobre */
export async function planoDaSemana(rs: Rodada[]) {
  const semana = await lerSemana();
  const e = await estado(rs, semana);
  // a semana inteira, mesmo depois de rodar: a tela mostra o que ela cobre
  const orcamento = orcamentoDaSemana(e.teto, e.gasto - e.gastoNaSemana, e.parte);
  return {
    gasto: e.gasto,
    teto: e.teto,
    limiteConta: e.limiteConta,
    orcamento,
    paraBuscas: e.paraBuscas,
    rodizio: { custo: e.rodizio, pendente: e.pendente, em: semana.rodizio ?? null },
    itens: planejarSemana(orcamento, semana.tamanhos, e.buscas, e.pendente),
    tamanhos: Object.fromEntries(Object.entries(semana.tamanhos).map(([id, t]) => [id, { visto: t.visto, completo: t.completo }])),
    livreNoMes: Math.max(0, centavos(e.teto - e.gasto)),
    semanaInteira: custoSemanaInteira(semana.tamanhos),
    limites: semana.limites,
  };
}

/**
 * Busca pedida pela tela, com os filtros de quem pede. No crédito gratuito só a OLX (a mais barata);
 * com o plano pago (APIFY_TETO_MES acima de 5), também o ZAP e o Viva Real. Quem pede escolhe até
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
  // a busca não tira das varreduras que ainda vão rodar no ciclo, nem do rodízio
  const e = await estado(rs, await lerSemana());
  const gasto = e.gasto;
  const limiteGasto = e.teto - e.guardado;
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

/**
 * Varredura avulsa, sem filtro, nos portais e negócios que quem pede escolhe. Nunca passa do crédito do
 * mês; só tira das varreduras de segunda quando quem pede aceita (a tela mostra o custo antes).
 */
export async function iniciarAvulsa(p: PedidoAvulso): Promise<{ ok: boolean; motivo?: string }> {
  if (!PAGO && p.portais.some((x) => x !== "olx")) return { ok: false, motivo: "No crédito gratuito a varredura vai só na OLX." };
  const rs = await rodadas();
  if (rs.some(rodando)) return { ok: false, motivo: "Já há uma varredura em andamento. Tente quando ela terminar." };
  const semana = await lerSemana();
  await medir(semana, rs);
  const e = await estado(rs, semana);
  const plano = planoAvulso(p, semana.tamanhos);
  const { reserva } = totalAvulso(plano);
  const livreNoMes = Math.max(0, centavos(e.teto - e.gasto));
  const usd = (x: number) => `US$ ${x.toFixed(2).replace(".", ",")}`;
  if (reserva > livreNoMes)
    return { ok: false, motivo: `Não cabe: pode custar até ${usd(reserva)} e o crédito do mês tem ${usd(livreNoMes)}. Diminua o tamanho ou tire um portal.` };
  if (reserva > e.paraBuscas && !p.usarSegundas)
    return {
      ok: false,
      motivo: `Pode custar até ${usd(reserva)}, mais que os ${usd(e.paraBuscas)} livres para buscas. Marque que pode usar o dinheiro das varreduras de segunda.`,
    };
  const feitos: string[] = [];
  let falha: unknown;
  for (const item of plano) {
    const entrada =
      item.portal === "olx" ? olx([`${item.negocio === "venda" ? OLX_VENDA : OLX_ALUGUEL}?sf=1`], item.detalhe)(item.limite) : ENTRADA[item.id].entrada(item.limite, item.inteiro);
    try {
      const r = await api(`/acts/${ENTRADA[item.id].ator}/runs?maxTotalChargeUsd=${item.reserva}&timeout=7200`, { method: "POST", body: JSON.stringify(entrada) });
      await anotar(r.data.id, `${MARCA_AVULSA}${item.id}`).catch(() => undefined);
      semana.limites[r.data.id] = item.limite;
      feitos.push(item.nome);
    } catch (x) {
      falha = x;
    }
  }
  semana.limites = Object.fromEntries(Object.entries(semana.limites).slice(-60));
  await guardarRegistro("semana", semana).catch(() => undefined);
  if (feitos.length) return { ok: true, motivo: `Varrendo ${feitos.join("; ")}. Os imóveis entram sozinhos quando cada portal terminar.${falha ? " Parte não iniciou." : ""}` };
  if (falha) throw falha;
  return { ok: false, motivo: "Nada para varrer" };
}

/** Só os campos que o painel usa. Do texto do anúncio sai apenas o telefone; o texto fica no servidor. */
export async function itens({ dataset, ator, busca }: Rodada, offset: number) {
  const negocio = buscaDaRodada(busca)?.negocio === "aluguel" || busca.startsWith("pedida-aluguel") ? "aluguel" : undefined;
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
