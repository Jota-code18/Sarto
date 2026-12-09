import { diasEntre, type Dia } from "./datas";
import { semAcento } from "./formato";
import type { Anuncio } from "./tipos";
import { type PedidoBusca, PORTAIS_BUSCA, type PortalBusca } from "./varredura";

/**
 * Quanto custa buscar nos portais pela Apify. Preços conferidos em 09/12/2026 na página pública de cada
 * coletor, na faixa do crédito gratuito (a mais cara; no plano pago sai um pouco mais barato, então a
 * estimativa erra para cima). Todos cobram por anúncio entregue. A OLX cobra à parte a descrição completa,
 * de onde sai o telefone do dono, e um centavo de partida; o ZAP e o Viva Real exigem reservar pelo menos
 * US$ 1 por rodada, mas só cobram o que entregam.
 */
export const PRECO_APIFY: Record<PortalBusca, { anuncio: number; detalhe: number; partida: number; reservaMinima: number }> = {
  olx: { anuncio: 0.0012, detalhe: 0.00215, partida: 0.01, reservaMinima: 0 },
  zap: { anuncio: 0.00199, detalhe: 0, partida: 0, reservaMinima: 1 },
  vivareal: { anuncio: 0.002, detalhe: 0, partida: 0, reservaMinima: 1 },
};
/** Preço de um anúncio; a busca pedida na OLX sempre leva a descrição, para achar o telefone do dono */
export const precoAnuncio = (portal: PortalBusca, detalhe = portal === "olx") => PRECO_APIFY[portal].anuncio + (detalhe ? PRECO_APIFY[portal].detalhe : 0);

/** Até quantos anúncios cada portal entrega numa busca pedida pela tela */
const LIMITES_BUSCA = [100, 300, 500, 1000, 3000] as const;
/** No crédito gratuito, só a OLX e até 300 anúncios; com o plano pago, os três portais e até 3.000 */
const LIMITE_GRATIS = 300;
export const limitesPermitidos = (pago: boolean) => LIMITES_BUSCA.filter((n) => pago || n <= LIMITE_GRATIS);
const limitePadrao = (pago: boolean) => (pago ? 300 : 100);
/** O limite pedido, se o plano permite; senão, o padrão */
export const limiteDaBusca = (p: PedidoBusca, pago: boolean): number => (p.limite && limitesPermitidos(pago).some((n) => n === p.limite) ? p.limite : limitePadrao(pago));

/** Os portais que a busca alcança: no gratuito só a OLX, a mais barata */
export const portaisDaBusca = (p: PedidoBusca, pago: boolean): PortalBusca[] => (pago ? (p.portais?.length ? p.portais : PORTAIS_BUSCA.map((x) => x.id)) : ["olx"]);

export const centavos = (x: number) => Math.ceil(x * 100) / 100;
/** O que a rodada reserva na Apify: o teto que ela nunca passa */
export const reservaDaBusca = (portal: PortalBusca, limite: number, detalhe = portal === "olx") =>
  centavos(Math.max(limite * precoAnuncio(portal, detalhe) + PRECO_APIFY[portal].partida, PRECO_APIFY[portal].reservaMinima));
/** O que a rodada cobra se entregar tantos anúncios */
export const custoDaBusca = (portal: PortalBusca, anuncios: number, detalhe = portal === "olx") => centavos(anuncios * precoAnuncio(portal, detalhe) + PRECO_APIFY[portal].partida);
const custo = (portal: PortalBusca, anuncios: number) => custoDaBusca(portal, anuncios);

/** O anúncio bate com os filtros da busca (os mesmos que vão ao portal) */
export function batePedido(a: Anuncio, p: PedidoBusca): boolean {
  if ((a.negocio ?? "venda") !== p.negocio) return false;
  if (p.modelo && a.tipo !== p.modelo) return false;
  if (p.empreendimento && a.empreendimento !== p.empreendimento) return false;
  if (p.bairro && !semAcento(a.bairro).includes(semAcento(p.bairro))) return false;
  if ((p.min && a.preco < p.min) || (p.max && a.preco > p.max)) return false;
  if (p.quartos && a.quartos < p.quartos) return false;
  if ((p.areaMin && a.area < p.areaMin) || (p.areaMax && !(a.area > 0 && a.area <= p.areaMax))) return false;
  return true;
}

interface EstimativaPortal {
  id: PortalBusca;
  nome: string;
  /** anúncios desse portal que bateram com os filtros nas varreduras recentes */
  parecidos: number;
  /** o portal apareceu nas varreduras recentes; sem isso, a conta usa o limite inteiro */
  temHistorico: boolean;
  previstos: number;
  provavel: number;
  reserva: number;
}
export interface Estimativa {
  limite: number;
  portais: EstimativaPortal[];
  provavel: number;
  reserva: number;
}

/** Anúncios vistos nesses dias contam como o retrato atual do portal */
const RECENTE_DIAS = 45;
/** O portal costuma ter um pouco mais do que a varredura trouxe */
const FOLGA = 1.25;

/**
 * Estimativa da busca antes de rodar: pelo que as varreduras recentes trouxeram com esses mesmos filtros,
 * quantos anúncios cada portal deve entregar e quanto isso custa. A reserva é o máximo: a Apify para ali.
 */
export function estimarBusca(p: PedidoBusca, pago: boolean, anuncios: Anuncio[], hoje: Dia): Estimativa {
  const limite = limiteDaBusca(p, pago);
  const recentes = anuncios.filter((a) => diasEntre(a.vistoEm, hoje) <= RECENTE_DIAS);
  const portais = portaisDaBusca(p, pago).map((id): EstimativaPortal => {
    const nome = PORTAIS_BUSCA.find((x) => x.id === id)?.nome ?? id;
    const doPortal = recentes.filter((a) => a.portal === nome);
    const parecidos = doPortal.filter((a) => batePedido(a, p)).length;
    const temHistorico = doPortal.length > 0;
    const previstos = temHistorico ? Math.min(limite, Math.ceil(parecidos * FOLGA)) : limite;
    return { id, nome, parecidos, temHistorico, previstos, provavel: custo(id, previstos), reserva: reservaDaBusca(id, limite) };
  });
  const soma = (k: "provavel" | "reserva") => centavos(portais.reduce((t, x) => t + x[k], 0));
  return { limite, portais, provavel: soma("provavel"), reserva: soma("reserva") };
}
