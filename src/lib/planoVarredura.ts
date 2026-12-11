import { centavos, custoDaBusca, PRECO_APIFY, precoAnuncio, reservaDaBusca } from "./custoVarredura";
import type { Dia } from "./datas";
import type { Anuncio } from "./tipos";
import { type PortalBusca, portalCanonico } from "./varredura";

/**
 * Varredura semanal: toda segunda, cada portal inteiro, para saber o que entrou e o que saiu do ar. O
 * dinheiro do mês (APIFY_TETO_MES) é dividido pelas semanas que faltam, guardando uma parte para as buscas
 * com filtro. As buscas entram em ordem de valor para a captação: o que não cabe inteiro entra pela metade,
 * com os anúncios mais novos primeiro, e o que não cabe nada fica para quando houver crédito.
 */
export type IdSemanal = "donos" | "zap" | "olx" | "aluguel" | "zap-aluguel" | "vivareal";
export interface BuscaSemanal {
  id: IdSemanal;
  nome: string;
  portal: PortalBusca;
  negocio: "venda" | "aluguel";
  /** a OLX cobra à parte a descrição, de onde sai o telefone do dono */
  detalhe: boolean;
  /** tamanho que a conta usa até a primeira varredura inteira medir o portal */
  inicial: number;
  /** sem tamanho a cobrir: sempre os N mais novos (os que já vieram guardam o telefone) */
  fixo?: number;
}

/**
 * Na ordem de prioridade: mais anúncios por dólar primeiro. A OLX sai por US$ 1,20 o mil e é onde estão os
 * donos; o ZAP, US$ 1,99. Os tamanhos iniciais são palpites pelo que os portais mostravam em dezembro de
 * 2026 (a OLX dizia 11.189 imóveis em Anápolis, venda e aluguel); a primeira varredura inteira mede.
 */
export const SEMANAIS: BuscaSemanal[] = [
  { id: "donos", nome: "OLX, do próprio dono, com telefone", portal: "olx", negocio: "venda", detalhe: true, inicial: 300, fixo: 300 },
  { id: "olx", nome: "OLX, venda", portal: "olx", negocio: "venda", detalhe: false, inicial: 8500 },
  { id: "zap", nome: "ZAP, venda", portal: "zap", negocio: "venda", detalhe: false, inicial: 8000 },
  { id: "aluguel", nome: "OLX, aluguel", portal: "olx", negocio: "aluguel", detalhe: false, inicial: 2700 },
  { id: "zap-aluguel", nome: "ZAP, aluguel", portal: "zap", negocio: "aluguel", detalhe: false, inicial: 2500 },
  // o Viva Real repete quase tudo do ZAP (as imobiliárias publicam nos dois pelo Canal Pro): por último
  { id: "vivareal", nome: "Viva Real, venda", portal: "vivareal", negocio: "venda", detalhe: false, inicial: 8000 },
];

/** Como o portal aparece no anúncio */
const NOME_NO_ANUNCIO: Record<PortalBusca, string> = { olx: "OLX", zap: "ZAP Imóveis", vivareal: "Viva Real" };

/**
 * Depois de ler uma varredura que trouxe o portal inteiro: o anúncio daquele portal e negócio que não veio
 * saiu do ar. O que volta a aparecer perde a marca na próxima leitura (`mesclar`).
 */
export function marcarSaidos(lista: Anuncio[], portal: PortalBusca, negocio: "venda" | "aluguel", dia: Dia): { lista: Anuncio[]; sairam: number } {
  let sairam = 0;
  const nova = lista.map((a) => {
    if (a.saiuEm || portalCanonico(a.portal) !== NOME_NO_ANUNCIO[portal] || (a.negocio ?? "venda") !== negocio || a.vistoEm >= dia) return a;
    sairam++;
    return { ...a, saiuEm: dia };
  });
  return { lista: nova, sairam };
}

/** Parte do mês guardada para as buscas com filtro pedidas pela tela */
export const PARTE_DAS_BUSCAS = 0.2;
/** Menos que isso não vale a rodada */
const MINIMO_ANUNCIOS = 50;
/** O portal costuma crescer um pouco de uma semana para outra */
const FOLGA = 1.15;

/** A última rodada de cada busca: quantos anúncios vieram e se veio tudo (terminou antes do limite) */
export interface Tamanho {
  visto: number;
  completo: boolean;
}

export interface ItemPlano {
  id: IdSemanal;
  nome: string;
  portal: PortalBusca;
  negocio: "venda" | "aluguel";
  detalhe: boolean;
  /** quantos anúncios o portal tem, medido ou estimado */
  estimado: number;
  medido: boolean;
  /** até quantos a rodada pede */
  limite: number;
  /** o que a rodada deve custar */
  custo: number;
  /** o máximo que ela pode cobrar */
  reserva: number;
  /** parte do portal que a semana cobre, de 0 a 1 */
  cobertura: number;
  /** a varredura inteira do rodízio, uma vez por ciclo */
  rodizio?: boolean;
}

/** Segundas do dia seguinte até o fim do ciclo, mais esta semana */
export function semanasRestantes(hoje: Dia, fim: Dia): number {
  let n = 1;
  const d = new Date(`${hoje}T12:00:00Z`);
  const f = new Date(`${fim}T12:00:00Z`);
  for (d.setUTCDate(d.getUTCDate() + 1); d <= f; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() === 1) n++;
  return n;
}

/** O dinheiro desta semana: o que sobra do mês, tirada a parte das buscas, dividido pelas semanas que faltam */
const abaixo = (x: number) => Math.floor(Math.max(0, x) * 100) / 100;
/** A parte de cada semana do ciclo: tirada a parte das buscas, o resto em partes iguais, para durar o ciclo todo */
export const parteDaSemana = (tetoMes: number, inicio: Dia, fim: Dia) => abaixo((tetoMes * (1 - PARTE_DAS_BUSCAS)) / semanasRestantes(inicio, fim));
/** O dinheiro desta semana: a parte dela, sem passar do que sobra no mês */
export const orcamentoDaSemana = (tetoMes: number, gastoMes: number, parte: number) => abaixo(Math.min(parte, tetoMes - gastoMes));
/**
 * O que fica guardado para as varreduras que ainda vão rodar no ciclo. A busca com filtro só usa o que
 * sobra disso: por mais que se busque, toda segunda ainda tem a parte dela.
 */
export const guardadoParaSemanas = (parte: number, hoje: Dia, fim: Dia, rodouEstaSemana: boolean) => parte * Math.max(0, semanasRestantes(hoje, fim) - (rodouEstaSemana ? 1 : 0));

const estimar = (b: Pick<BuscaSemanal, "fixo" | "inicial">, t?: Tamanho) => (b.fixo ? b.fixo : t?.completo ? t.visto : Math.max(b.inicial, Math.ceil((t?.visto ?? 0) * 1.3)));
/** Pede um pouco mais que o tamanho: se vier menos que o limite, a rodada viu o portal inteiro */
const limiteInteiro = (estimado: number) => Math.ceil(estimado * FOLGA) + 20;

/**
 * Rodízio: quando a parte da semana não paga a OLX venda inteira, ela roda inteira uma vez por ciclo, na
 * primeira varredura dele, e marca o que saiu do ar. As outras semanas ficam com o resto, em partes iguais,
 * e trazem só os anúncios mais novos. A OLX venda é a mais barata por anúncio e a que tem os donos.
 */
const RODIZIO: IdSemanal = "olx";
export interface Ciclo {
  teto: number;
  inicio: Dia;
  fim: Dia;
  hoje: Dia;
  /** gasto do ciclo na Apify */
  gasto: number;
  /** o que as varreduras desta semana já gastaram */
  gastoNaSemana: number;
  rodouEstaSemana: boolean;
  /** quando a última varredura do rodízio começou */
  rodizioEm?: Dia;
}
export function cicloDaVarredura(c: Ciclo, tamanhos: Partial<Record<IdSemanal, Tamanho>>) {
  const verba = c.teto * (1 - PARTE_DAS_BUSCAS);
  const semanas = semanasRestantes(c.inicio, c.fim);
  const b = SEMANAIS.find((x) => x.id === RODIZIO) as BuscaSemanal;
  const inteira = custoDaBusca(b.portal, limiteInteiro(estimar(b, tamanhos[b.id])), b.detalhe);
  const donos = SEMANAIS.filter((x) => x.fixo).reduce((s, x) => s + custoDaBusca(x.portal, x.fixo ?? 0, x.detalhe), 0);
  const igual = abaixo(verba / semanas);
  // a semana já paga a OLX inteira, ou o ciclo todo não paga: sem rodízio
  const comRodizio = igual < inteira + donos && inteira < verba;
  const base = comRodizio ? abaixo((verba - inteira) / semanas) : igual;
  const rodizio = comRodizio ? centavos(inteira) : 0;
  const pendente = comRodizio && !(c.rodizioEm && c.rodizioEm >= c.inicio);
  const parte = base + (pendente ? rodizio : 0);
  // no rodízio, a OLX venda vai primeiro e inteira
  const buscas = pendente ? [b, ...SEMANAIS.filter((x) => x !== b)] : SEMANAIS;
  return {
    base,
    parte,
    rodizio,
    pendente,
    buscas,
    orcamento: orcamentoDaSemana(c.teto, c.gasto, parte - c.gastoNaSemana),
    // o que a busca com filtro não pode usar: as segundas que faltam e o rodízio, se ainda não rodou
    guardado: guardadoParaSemanas(base, c.hoje, c.fim, c.rodouEstaSemana) + (pendente && !c.rodouEstaSemana ? rodizio : 0),
  };
}

/** Quanto a semana cobre com esse dinheiro, busca por busca, na ordem de prioridade */
export function planejarSemana(orcamento: number, tamanhos: Partial<Record<IdSemanal, Tamanho>>, buscas: BuscaSemanal[] = SEMANAIS, rodizio = false): ItemPlano[] {
  let resta = orcamento;
  const plano: ItemPlano[] = [];
  for (const b of buscas) {
    const t = tamanhos[b.id];
    const estimado = estimar(b, t);
    const inteiro = custoDaBusca(b.portal, estimado, b.detalhe);
    let limite: number;
    let custo: number;
    if (resta >= inteiro) {
      limite = b.fixo ?? limiteInteiro(estimado);
      custo = inteiro;
    } else {
      limite = Math.floor((resta - PRECO_APIFY[b.portal].partida) / precoAnuncio(b.portal, b.detalhe));
      if (limite < MINIMO_ANUNCIOS) continue;
      custo = custoDaBusca(b.portal, limite, b.detalhe);
    }
    resta = centavos(resta - custo);
    plano.push({
      id: b.id,
      nome: b.nome,
      portal: b.portal,
      negocio: b.negocio,
      detalhe: b.detalhe,
      estimado,
      medido: !!t?.completo,
      limite,
      custo,
      reserva: reservaDaBusca(b.portal, limite, b.detalhe),
      cobertura: Math.min(1, limite / estimado),
      ...(rodizio && b.id === RODIZIO && limite >= estimado ? { rodizio: true } : {}),
    });
  }
  return plano;
}

/** Quanto custa por semana cobrir tudo, com os tamanhos medidos ou estimados */
/**
 * Varredura avulsa: quem pede escolhe os portais, o negócio e o tamanho, sem filtro (a cidade inteira ou os
 * N anúncios mais novos). A rodada é marcada "avulsa-<id>" para não contar como a varredura da semana, mas
 * mede o portal e, se vier menos que o limite, marca o que saiu do ar como a semanal.
 */
type IdAvulsa = Exclude<IdSemanal, "donos"> | "vivareal-aluguel";
export type IdBusca = IdSemanal | IdAvulsa;
export type BuscaAvulsa = Omit<BuscaSemanal, "id"> & { id: IdAvulsa };
export const AVULSAS: BuscaAvulsa[] = [
  ...SEMANAIS.filter((b) => !b.fixo).map((b) => ({ ...b, id: b.id as IdAvulsa })),
  { id: "vivareal-aluguel", nome: "Viva Real, aluguel", portal: "vivareal", negocio: "aluguel", detalhe: false, inicial: 2500 },
];
export const MARCA_AVULSA = "avulsa-";
/** A busca da rodada, semanal ou avulsa (a dos donos fica de fora: ela nunca vê o portal inteiro) */
export const buscaDaRodada = (busca: string) => AVULSAS.find((b) => b.id === busca || `${MARCA_AVULSA}${b.id}` === busca);
/** Tamanhos da varredura avulsa; 0 é o portal inteiro */
export const TAMANHOS_AVULSA = [0, 5000, 3000, 1000, 500];

type Negocio = "venda" | "aluguel";
export interface PedidoAvulso {
  portais: PortalBusca[];
  negocios: Negocio[];
  tamanho: number;
  /** OLX com a descrição completa, de onde sai o telefone do dono */
  telefone: boolean;
  /** quem pede aceita tirar das próximas varreduras de segunda */
  usarSegundas: boolean;
}
export interface ItemAvulso {
  id: IdAvulsa;
  nome: string;
  portal: PortalBusca;
  negocio: Negocio;
  detalhe: boolean;
  estimado: number;
  medido: boolean;
  limite: number;
  /** o limite cobre o portal inteiro */
  inteiro: boolean;
  custo: number;
  reserva: number;
}

/** O pedido da tela, só com valores conhecidos; null quando falta portal ou negócio */
export function lerAvulso(x: unknown): PedidoAvulso | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const lista = <T extends string>(v: unknown, ok: readonly T[]) => [...new Set(Array.isArray(v) ? v.filter((i): i is T => ok.includes(i as T)) : [])];
  const portais = lista<PortalBusca>(o.portais, ["olx", "zap", "vivareal"]);
  const negocios = lista<Negocio>(o.negocios, ["venda", "aluguel"]);
  const tamanho = TAMANHOS_AVULSA.find((n) => n === o.tamanho);
  if (!portais.length || !negocios.length || tamanho === undefined) return null;
  return { portais, negocios, tamanho, telefone: o.telefone === true, usarSegundas: o.usarSegundas === true };
}

/** O que cada portal e negócio escolhido vai pedir e custar */
export function planoAvulso(p: Omit<PedidoAvulso, "usarSegundas">, tamanhos: Partial<Record<IdBusca, Tamanho>>): ItemAvulso[] {
  return AVULSAS.filter((b) => p.portais.includes(b.portal) && p.negocios.includes(b.negocio)).map((b) => {
    const t = tamanhos[b.id];
    const estimado = estimar(b, t);
    const cheio = limiteInteiro(estimado);
    const limite = p.tamanho > 0 ? Math.min(p.tamanho, cheio) : cheio;
    const detalhe = b.portal === "olx" && p.telefone;
    return {
      id: b.id,
      nome: b.nome,
      portal: b.portal,
      negocio: b.negocio,
      detalhe,
      estimado,
      medido: !!t?.completo,
      limite,
      inteiro: limite === cheio,
      custo: custoDaBusca(b.portal, Math.min(limite, estimado), detalhe),
      reserva: reservaDaBusca(b.portal, limite, detalhe),
    };
  });
}
export const totalAvulso = (itens: ItemAvulso[]) => ({
  custo: centavos(itens.reduce((s, i) => s + i.custo, 0)),
  reserva: centavos(itens.reduce((s, i) => s + i.reserva, 0)),
});

export const custoSemanaInteira = (tamanhos: Partial<Record<IdSemanal, Tamanho>>, buscas: BuscaSemanal[] = SEMANAIS) =>
  centavos(buscas.reduce((s, b) => s + custoDaBusca(b.portal, estimar(b, tamanhos[b.id]), b.detalhe), 0));
