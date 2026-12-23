import { mesmosDescontos } from "./descontos";
import { enderecoDaFonte, numeroDaUnidade } from "./espelho";
import { brlInteiro, lerValor } from "./formato";
import { mesmaVaga } from "./reservas";
import type { BlocoPreco, DescontosLancamento, Empreendimento, TabelaVendas, UnidadeVenda } from "./tipos";

/**
 * O que a incorporadora publica no tour dela: a tabela de vendas, as vagas, a planta de cada andar com o lugar das
 * unidades e as condições de pagamento. O arquivo do tour (tour.json) aponta para o da tabela. Tudo vem de fora:
 * o que não tem a forma esperada fica de fora, e tabela que não fecha com as próprias condições é recusada.
 */

/* ---------- o que a tela recebe ---------- */

export interface PlantaNoSite {
  /** a posição no arquivo do site: é por ela que a tela pede a imagem */
  i: number;
  nome: string;
  largura: number;
  altura: number;
  andares: number[];
  /** final da unidade (1, 2...) → lugar na imagem, em % da largura e da altura */
  finais: Record<string, [number, number]>;
}
export interface VagaNoSite {
  n: string;
  lugar: string;
  /** a planta em que ela está (PlantaNoSite.i) */
  planta: number;
  x: number;
  y: number;
}
export interface SiteDoLancamento {
  tabela: TabelaVendas | null;
  /** por que a tabela não pôde ser lida */
  erroTabela?: string;
  /** null: o site não publica condições de pagamento */
  descontos: DescontosLancamento | null;
  /** o que o site diz da correção: em geral e por condição ("Opção 3") */
  correcao: string;
  notas: Record<string, string>;
  plantas: PlantaNoSite[];
  /** só as privativas; de visitante e de loja não entram */
  vagas: VagaNoSite[];
  /** o aviso legal curto do site */
  aviso: string;
  tour: string | null;
  mapa: string | null;
  em: string;
}

/* ---------- leitura do que vem de fora ---------- */

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {});
const lista = (x: unknown): unknown[] => (Array.isArray(x) ? x.slice(0, 5_000) : []);
const texto = (x: unknown, max = 200) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "");
const numero = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const CHAVE = /^[\w .\-/]{1,20}$/;

/** Endereço que o tour cita, resolvido a partir dele: só vale no mesmo site */
export function enderecoNoSite(src: unknown, fonte: string): string | null {
  if (typeof src !== "string" || !src.trim()) return null;
  try {
    const u = new URL(src, fonte);
    return u.origin === new URL(fonte).origin ? enderecoDaFonte(u.href) : null;
  } catch {
    return null;
  }
}
export const enderecoDaTabela = (tour: unknown, fonte: string) => enderecoNoSite(obj(obj(tour).salesTable).src, fonte);
export const enderecoDaPlanta = (tour: unknown, fonte: string, i: number) => enderecoNoSite(obj(lista(obj(obj(tour).plans).tabs)[i]).src, fonte);

/** A página do tour para abrir no navegador, a partir do endereço do arquivo dele */
export function paginaDoTour(fonte: string): string | null {
  const x = /^(https:\/\/[^?#]+\/)tours\/([\w-]+)\/tour\.json$/.exec(fonte);
  return x ? `${x[1]}?tour=${x[2]}` : null;
}

/* ---------- tabela ---------- */

/** Uma parte do pagamento: % do preço em n vezes, ou as parcelas com juros que vêm depois das primeiras */
type Parte = { pct: number; vezes: number; depois?: number; juros?: number };
const PARTES = ["entrada", "op1", "op2", "baloes", "saldo", "op3", "op3b"] as const;
type NomeParte = (typeof PARTES)[number];

function lerParte(x: unknown): Parte | null {
  const price = lista(obj(x).price);
  const [pct, vezes, depois, juros] = (price.length ? price : lista(x)).map(numero);
  if (!(pct > 0) || !(vezes >= 1)) return null;
  if (!price.length) return { pct, vezes };
  return depois > 0 && depois < vezes && juros > 0 ? { pct, vezes, depois, juros } : null;
}
/** O valor de cada parcela, em reais inteiros como a tabela publica */
function valorDaParte(preco: number, p: Parte): number {
  const total = (preco * p.pct) / 100;
  if (!p.depois || !p.juros) return Math.round(total / p.vezes);
  const faltam = p.vezes - p.depois;
  const i = p.juros / 100;
  return Math.round((((total * faltam) / p.vezes) * i) / (1 - (1 + i) ** -faltam));
}
/** Os mesmos nomes de coluna da planilha: a reserva e o contrato leem a condição por eles */
function nomeDaParte(k: NomeParte, p: Parte, price: Parte | undefined): string {
  if (k === "entrada") return `Entrada ${p.pct}%`;
  if (k === "op1") return `Opção 1 · ${p.vezes}x`;
  if (k === "op2") return `Opção 2 · ${p.vezes}x`;
  if (k === "baloes") return `Opção 2 · ${p.vezes} balões`;
  if (k === "saldo") return `Saldo ${p.pct}% entrega`;
  if (k === "op3") return price?.depois ? `Opção 3 · 1 a ${price.depois}` : `Opção 3 · ${p.vezes}x`;
  return `Opção 3 · ${(p.depois ?? 0) + 1} a ${p.vezes}`;
}

const NAO_LI = "Não reconheci a tabela do site. Suba a planilha que a incorporadora mandou.";

/**
 * A tabela publicada, no mesmo formato da que vem da planilha. O site traz os preços sem vaga e quanto a vaga soma;
 * o bloco com vaga é calculado com as condições que ele publica. Antes disso a conta é conferida com os preços sem
 * vaga: se não fechar, a tabela não entra.
 */
export function tabelaDoSite(j: unknown, nota: string, em: string): TabelaVendas | { erro: string } {
  const o = obj(j);
  const publicadas = obj(obj(o.flow).parts);
  const chaves = Object.keys(publicadas);
  const partes = PARTES.flatMap((k) => (k in publicadas ? [{ k, p: lerParte(publicadas[k]) }] : []));
  if (!partes.length || partes.length !== chaves.length || partes.some((x) => !x.p)) return { erro: NAO_LI };
  const certas = partes as { k: NomeParte; p: Parte }[];
  const price = certas.find((x) => x.k === "op3b")?.p;
  const colunas = ["Valor final", ...certas.map((x) => nomeDaParte(x.k, x.p, price))];

  const versoes = lista(obj(o.versions).items).map((v) => ({ nome: texto(obj(v).label, 40), soma: numero(obj(v).add) }));
  if (!versoes.some((v) => v.soma === 0)) versoes.unshift({ nome: "Valores", soma: 0 });
  const blocos: BlocoPreco[] = versoes.map((v) => ({
    nome: v.soma ? `${v.nome} (+ ${brlInteiro(v.soma).replace(/\s/g, " ")})` : v.nome,
    vaga: v.soma > 0,
    colunas,
  }));

  const vistas = new Map(lista(o.legend).map((l) => [texto(obj(l).id, 40), texto(obj(l).label, 60)]));
  const unidades: UnidadeVenda[] = [];
  const valor = (x: unknown) => lerValor(texto(x, 40));
  for (const f of lista(o.floors)) {
    const pavimento = Number.parseInt(String(obj(f).id ?? ""), 10) || 0;
    for (const bruta of lista(obj(f).units)) {
      const u = obj(bruta);
      const n = numeroDaUnidade(texto(u.n, 20));
      const preco = valor(u.final);
      if (!CHAVE.test(n) || !(preco > 0) || unidades.some((x) => x.n === n)) return { erro: NAO_LI };
      if (certas.some(({ k, p }) => Math.abs(valorDaParte(preco, p) - valor(u[k])) > 1))
        return { erro: `Na tabela do site, os valores da unidade ${n} não fecham com as condições de pagamento. Confirme com a incorporadora ou suba a planilha.` };
      const vista = texto(u.vista, 60);
      unidades.push({
        n,
        pavimento,
        tipologia: texto(u.tipo, 60),
        area: valor(u.area),
        varanda: valor(u.varanda),
        vista: vistas.get(vista) || vista,
        precos: versoes.map(({ soma }) => (soma ? [preco + soma, ...certas.map(({ p }) => valorDaParte(preco + soma, p))] : [preco, ...certas.map(({ k }) => valor(u[k]))])),
      });
    }
  }
  if (!unidades.length) return { erro: NAO_LI };
  const versao = /vers[aã]o\s*([\w.]{1,10})/i.exec(nota)?.[1];
  return { versao: versao ? `V${versao}` : "", titulo: nota, arquivo: "site da incorporadora", importadaEm: em, blocos, unidades };
}

/* ---------- condições de pagamento ---------- */

/** Os cartões "12% de desconto" da página de vendas. Null: o site não publica condições */
export function descontosDoSite(tour: unknown): DescontosLancamento | null {
  const cartoes = lista(obj(obj(tour).salesPage).plans).flatMap((p) => lista(obj(p).cards).map(obj));
  if (!cartoes.length) return null;
  const d: DescontosLancamento = {};
  for (const c of cartoes) {
    const pct = /^(\d{1,2}(?:[.,]\d{1,2})?)\s*%$/.exec(texto(c.big, 10))?.[1];
    if (!pct || !/desconto/i.test(texto(c.bigUnit))) continue;
    const desconto = lerValor(pct);
    const nome = texto(c.tag);
    const parte = /(\d{1,2})\s*%/.exec(nome)?.[1];
    const vezes = /(\d{1,3})\s*(?:x|vezes|parcelas)/i.exec(nome)?.[1];
    if (parte) Object.assign(d, { fluxo: desconto, parte: Number(parte) });
    else if (vezes) Object.assign(d, { parcelas: desconto, vezes: Number(vezes), semCorrecao: lista(c.lines).some((l) => /sem corre[cç]/i.test(texto(l))) });
    else if (/^[àa] vista$/i.test(nome)) d.vista = desconto;
  }
  return d;
}

const COM_CORRECAO = /corre[cç]|corrigid/i;
/** O que o site diz da correção em cada condição e no rodapé */
function correcoes(tour: unknown): Pick<SiteDoLancamento, "correcao" | "notas"> {
  const pagina = obj(obj(tour).salesPage);
  const daLista = (x: unknown) =>
    lista(x)
      .map((l) => texto(l))
      .find((l) => COM_CORRECAO.test(l)) ?? "";
  const notas: Record<string, string> = {};
  for (const c of lista(pagina.plans).flatMap((p) => lista(obj(p).cards).map(obj))) {
    const nota = daLista(c.lines);
    if (nota && texto(c.tag)) notas[texto(c.tag)] = nota;
  }
  return { correcao: daLista(pagina.footer), notas };
}

/* ---------- plantas e vagas ---------- */

const dentro = (v: unknown) => typeof v === "number" && v >= 0 && v <= 100;
function plantasDoSite(tour: unknown): Pick<SiteDoLancamento, "plantas" | "vagas"> {
  const plantas: PlantaNoSite[] = [];
  const vagas: VagaNoSite[] = [];
  lista(obj(obj(tour).plans).tabs).forEach((bruta, i) => {
    const t = obj(bruta);
    const nome = texto(t.label, 60);
    const finais: PlantaNoSite["finais"] = {};
    for (const u of lista(t.units).map(obj)) if (Number.isInteger(u.f) && dentro(u.x) && dentro(u.y)) finais[String(u.f)] = [u.x as number, u.y as number];
    const daqui = lista(t.parking)
      .map(obj)
      .filter((v) => v.kind === "est" && CHAVE.test(texto(v.label, 20)) && dentro(v.x) && dentro(v.y))
      .map((v) => ({ n: texto(v.label, 20), lugar: nome, planta: i, x: v.x as number, y: v.y as number }));
    vagas.push(...daqui);
    if ((Object.keys(finais).length || daqui.length) && numero(t.w) > 0 && numero(t.h) > 0)
      plantas.push({ i, nome, largura: numero(t.w), altura: numero(t.h), andares: lista(t.floors).filter((a): a is number => Number.isInteger(a)), finais });
  });
  return { plantas, vagas };
}

/** O lugar da unidade na planta do andar dela: "702" é o final 2 do 7º */
export function lugarDaUnidade(plantas: readonly PlantaNoSite[], u: Pick<UnidadeVenda, "n" | "pavimento">): { planta: PlantaNoSite; x: number; y: number } | null {
  const final = Number(u.n) - u.pavimento * 100;
  for (const planta of plantas) {
    const p = planta.andares.includes(u.pavimento) ? planta.finais[String(final)] : undefined;
    if (p) return { planta, x: p[0], y: p[1] };
  }
  return null;
}

/** As vagas que dá para escolher: fora as ocupadas no site e as de outras reservas da Sarto. A da própria reserva fica */
export function vagasLivres(vagas: readonly VagaNoSite[], ocupadas: readonly string[], atual: string): VagaNoSite[] {
  return vagas
    .filter((v) => mesmaVaga(v.n, atual) || !ocupadas.some((o) => mesmaVaga(o, v.n)))
    .sort((a, b) => a.planta - b.planta || a.n.localeCompare(b.n, "pt-BR", { numeric: true }));
}

/* ---------- tudo junto ---------- */

export function lerSite(tour: unknown, tabela: unknown, fonte: string, em: string): SiteDoLancamento | null {
  const o = obj(tour);
  if (!Object.keys(o).length) return null;
  const venda = obj(o.salesTable);
  const lida = tabela === undefined ? null : tabelaDoSite(tabela, texto(venda.note), em);
  const { lat, lng } = obj(o.location);
  const legal = obj(o.legal);
  const lugar = typeof lat === "number" && typeof lng === "number" && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return {
    tabela: lida && !("erro" in lida) ? lida : null,
    ...(lida && "erro" in lida ? { erroTabela: lida.erro } : {}),
    descontos: descontosDoSite(tour),
    ...correcoes(tour),
    ...plantasDoSite(tour),
    aviso: texto(legal.short, 300) || texto(legal.text, 300),
    tour: paginaDoTour(fonte),
    mapa: lugar ? `https://www.google.com/maps?q=${lat},${lng}` : null,
    em,
  };
}

/* ---------- o que mudou ---------- */

export interface NovidadesDoSite {
  /** de qual versão para qual; null quando é a mesma */
  versao: { antes: string; depois: string } | null;
  precos: { n: string; antes: number; depois: number }[];
  /** preço igual, mas parcela, área ou tipologia diferente */
  outras: string[];
  entram: string[];
  saem: string[];
  descontos: boolean;
  /** o painel ainda não tem tabela */
  primeira: boolean;
}

const resto = (t: TabelaVendas, u: UnidadeVenda) =>
  JSON.stringify([u.pavimento, u.tipologia, u.area, u.varanda, u.vista, t.blocos.map((b, i) => [b.nome, b.vaga, b.colunas.map((c, k) => [c, u.precos[i]?.[k] ?? 0])])]);

/** O que o site tem de diferente do painel; null quando está tudo igual */
export function novidadesDoSite(e: Pick<Empreendimento, "tabela" | "descontos">, site: Pick<SiteDoLancamento, "tabela" | "descontos">): NovidadesDoSite | null {
  const descontos = !!site.descontos && !mesmosDescontos(e.descontos, site.descontos);
  const { tabela: antes } = e;
  const { tabela: depois } = site;
  const nada: NovidadesDoSite = { versao: null, precos: [], outras: [], entram: [], saem: [], descontos, primeira: false };
  if (!depois) return descontos ? nada : null;
  if (!antes) return { ...nada, primeira: true };
  const velhas = new Map(antes.unidades.map((u) => [u.n, u]));
  const novas = new Set(depois.unidades.map((u) => u.n));
  const x: NovidadesDoSite = {
    ...nada,
    versao: antes.versao !== depois.versao ? { antes: antes.versao, depois: depois.versao } : null,
    saem: antes.unidades.filter((u) => !novas.has(u.n)).map((u) => u.n),
  };
  for (const u of depois.unidades) {
    const v = velhas.get(u.n);
    const de = v?.precos[0]?.[0] ?? 0;
    const para = u.precos[0]?.[0] ?? 0;
    if (!v) x.entram.push(u.n);
    else if (de !== para) x.precos.push({ n: u.n, antes: de, depois: para });
    else if (resto(antes, v) !== resto(depois, u)) x.outras.push(u.n);
  }
  return x.versao || x.descontos || x.precos.length || x.outras.length || x.entram.length || x.saem.length ? x : null;
}

/** Quanto a tabela subiu ou caiu, em média, nas unidades com preço novo (%) */
export function variacaoMedia(precos: NovidadesDoSite["precos"]): number {
  const antes = precos.reduce((s, p) => s + p.antes, 0);
  return antes ? (precos.reduce((s, p) => s + p.depois, 0) / antes - 1) * 100 : 0;
}

/** O cadastro com o que veio do site. Reservas já feitas guardam os próprios valores e não mudam */
export function comOSite(e: Empreendimento, site: Pick<SiteDoLancamento, "tabela" | "descontos" | "vagas">): Empreendimento {
  return {
    ...e,
    ...(site.tabela ? { tabela: site.tabela, planta: undefined } : {}),
    ...(site.descontos ? { descontos: site.descontos } : {}),
    totalVagas: e.totalVagas || site.vagas.length || undefined,
  };
}
