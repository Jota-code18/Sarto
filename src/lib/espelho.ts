import type { Dia } from "./datas";
import { erroDosDescontos } from "./descontos";
import { arred, lerValor, novoId, semAcento } from "./formato";
import { linkSeguro } from "./protecao";
import { MAX_ITEM } from "./sincronia";
import type { BlocoPreco, Empreendimento, SituacaoUnidade, TabelaVendas, UnidadeVenda } from "./tipos";

/**
 * Espelho de vendas de um lançamento: a tabela da incorporadora (subida em Excel) e a situação de
 * cada unidade, lida do site da incorporadora quando ela publica, ou marcada à mão.
 */

/** "sem-leitura": o empreendimento tem endereço da situação, mas a leitura ainda não chegou ou falhou */
export type SituacaoNoEspelho = SituacaoUnidade | "sem-leitura";
export const SITUACOES: Record<SituacaoNoEspelho, string> = {
  livre: "Livre",
  reservada: "Reservada",
  vendida: "Vendida",
  indisponivel: "Indisponível",
  "sem-leitura": "Sem leitura",
};
export const MARCAVEIS: SituacaoUnidade[] = ["livre", "reservada", "vendida", "indisponivel"];

export function novoEmpreendimento(dia: Dia): Empreendimento {
  return { id: novoId(), nome: "", incorporadora: "", obs: "", criadoEm: dia };
}

/* ---------- tabela de vendas ---------- */

const texto = (t: string | undefined) =>
  semAcento(t ?? "")
    .replace(/\s+/g, " ")
    .trim();
/** Número da célula: o Excel guarda "30.77"; digitado à mão pode vir "30,77" ou "R$ 266.513" */
const numero = (t: string | undefined) => {
  const s = (t ?? "").trim();
  return arred(/^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? Number(s) : lerValor(s));
};
/** "101" e "101.0" são a mesma unidade */
export const numeroDaUnidade = (t: string) => (/^\d+(\.0+)?$/.test(t) ? String(Number.parseInt(t, 10)) : t.trim());

const UNIDADE = /^(n[º°o.]?|numero|unidade|apto\.?|apartamento|studio|sala|lote)$/;
const PRECO = /^(valor|preco)( (final|total|de venda|de tabela))?( \(.*\))?$/;
/** Título em maiúsculas vira frase: "COM VAGA (+ R$ 30.000)" → "Com vaga (+ R$ 30.000)" */
const frase = (t: string) => (t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase().replace(/r\$/g, "R$") : t);

interface Leitura {
  tabela: TabelaVendas;
  avisos: string[];
}

/** Lê uma aba: acha o cabeçalho (coluna da unidade e do preço), os blocos de preço e as unidades */
function lerAba(linhas: string[][]): Leitura | null {
  const h = linhas.findIndex((l) => l.some((c) => UNIDADE.test(texto(c))) && l.some((c) => PRECO.test(texto(c))));
  if (h < 0) return null;
  const cab = linhas[h].map(texto);
  const col = (re: RegExp, nao?: RegExp) => cab.findIndex((c) => re.test(c) && !nao?.test(c));
  const iN = col(UNIDADE);
  const inicios = cab.flatMap((c, i) => (PRECO.test(c) ? [i] : []));
  const fim = cab.length;
  const acima = linhas[h - 1] ?? [];
  const blocos: (BlocoPreco & { de: number })[] = inicios.map((de, b) => {
    const ate = (inicios[b + 1] ?? fim) - 1;
    // o nome do bloco fica na linha de cima, em cima da 1ª coluna (ou de alguma do bloco)
    const rotulo = acima.slice(de, ate + 1).find((c) => c?.trim()) ?? "";
    const nome = rotulo.trim() ? frase(rotulo.trim()) : inicios.length > 1 ? `Valores ${b + 1}` : "Valores";
    const colunas = linhas[h].slice(de, ate + 1).map((c) => c?.trim() ?? "");
    while (colunas.length > 1 && !colunas[colunas.length - 1]) colunas.pop();
    return { nome, vaga: /\bcom vaga\b/.test(texto(rotulo)), colunas, de };
  });
  const iPav = col(/pavimento|andar/);
  const iTipo = col(/tipolog|^tipo\b/);
  const iArea = col(/area/, /varanda/);
  const iVar = col(/varanda/);
  const iVista = col(/vista|posicao/);

  const unidades: UnidadeVenda[] = [];
  const vistas = new Set<string>();
  let repetidas = 0;
  for (const l of linhas.slice(h + 1)) {
    const n = numeroDaUnidade(l[iN] ?? "");
    const precos = blocos.map((b) => b.colunas.map((_, k) => numero(l[b.de + k])));
    if (!n || !((precos[0]?.[0] ?? 0) > 0)) continue;
    if (vistas.has(n)) {
      repetidas++;
      continue;
    }
    vistas.add(n);
    const pav = iPav >= 0 ? numero(l[iPav]) : 0;
    unidades.push({
      n,
      // sem coluna de andar, o andar vem do número: 2301 fica no 23º
      pavimento: pav || (/^\d{3,5}$/.test(n) ? Math.floor(Number(n) / 100) : 0),
      tipologia: iTipo >= 0 ? (l[iTipo] ?? "").trim() : "",
      area: iArea >= 0 ? numero(l[iArea]) : 0,
      varanda: iVar >= 0 ? numero(l[iVar]) : 0,
      vista: iVista >= 0 ? (l[iVista] ?? "").trim() : "",
      precos,
    });
  }
  if (!unidades.length) return null;
  const titulo =
    linhas
      .slice(0, h)
      .flatMap((l) => l.map((c) => c?.trim() ?? ""))
      .find((c) => c.length > 3) ?? "";
  const versao = /\bv(?:ers[aã]o)?\s?(\d{1,3})\b/i.exec(titulo)?.[1];
  const avisos: string[] = [];
  if (repetidas) avisos.push(`${repetidas} ${repetidas === 1 ? "linha repetia uma unidade e ficou" : "linhas repetiam unidades e ficaram"} de fora.`);
  if (blocos.length > 1 && !blocos.some((b) => b.vaga)) avisos.push("Não achei qual bloco de preços é com vaga: confira os nomes dos blocos.");
  return {
    tabela: {
      versao: versao ? `V${versao}` : "",
      titulo,
      arquivo: "",
      importadaEm: "",
      blocos: blocos.map(({ nome, vaga, colunas }) => ({ nome, vaga, colunas })),
      unidades,
    },
    avisos,
  };
}

/**
 * A tabela de vendas a partir das abas do Excel. Usa a aba com mais unidades; a 1ª coluna de cada
 * bloco de preços é o preço total ("Valor final"), e o nome do bloco vem da linha de cima ("Com vaga").
 */
export function tabelaDasAbas(abas: string[][][], arquivo: string, em: string): Leitura | { erro: string } {
  const lidas = abas.map(lerAba).filter((x): x is Leitura => !!x);
  const melhor = lidas.sort((a, b) => b.tabela.unidades.length - a.tabela.unidades.length)[0];
  if (!melhor) return { erro: "Não achei a tabela no arquivo. Ela precisa de uma coluna com o número da unidade (Nº ou Unidade) e uma de preço (Valor final)." };
  return { tabela: { ...melhor.tabela, arquivo, importadaEm: em }, avisos: melhor.avisos };
}

/* ---------- situação ao vivo ---------- */

export interface SituacaoAoVivo {
  unidades: Record<string, SituacaoUnidade>;
  vagasOcupadas: string[];
  em: string;
}

/** Texto do site da incorporadora → situação. O que não for reconhecido não aparece como livre. */
export function situacaoDoTexto(t: unknown): SituacaoUnidade {
  const s = texto(String(t ?? ""));
  if (/^(dispon|livre)/.test(s)) return "livre";
  if (/^reserv/.test(s)) return "reservada";
  if (/^vend/.test(s)) return "vendida";
  return "indisponivel";
}

const CHAVE = /^[\w .\-/]{1,20}$/;
const MAX = 10_000;

/**
 * Lê a resposta do site: `{ unidades: { "101": "reservada" }, vagas_ocupadas: ["001"] }`, ou unidades
 * em lista (`[{ unidade, situacao }]`). Unidade que não vem está livre. Formato estranho devolve null.
 */
export function lerSituacao(j: unknown, em: string): SituacaoAoVivo | null {
  if (!j || typeof j !== "object") return null;
  const o = j as Record<string, unknown>;
  const bruto = o.unidades;
  if (!bruto || typeof bruto !== "object") return null;
  const pares: [unknown, unknown][] = Array.isArray(bruto)
    ? bruto.map((x) => {
        const u = (x ?? {}) as Record<string, unknown>;
        return [u.unidade ?? u.numero ?? u.n, u.situacao ?? u.status];
      })
    : Object.entries(bruto);
  const unidades: Record<string, SituacaoUnidade> = {};
  for (const [k, v] of pares.slice(0, MAX)) {
    const n = numeroDaUnidade(String(k ?? ""));
    if (CHAVE.test(n)) unidades[n] = situacaoDoTexto(v);
  }
  const vagas = Array.isArray(o.vagas_ocupadas) ? o.vagas_ocupadas : [];
  const vagasOcupadas = vagas
    .slice(0, MAX)
    .map((v) => String(v ?? "").trim())
    .filter((v) => CHAVE.test(v));
  return { unidades, vagasOcupadas, em };
}

/**
 * Endereço que o servidor aceita ler: https, sem usuário e senha, sem porta, e nunca um endereço
 * de rede interna (IP escrito, localhost, .local, .internal).
 */
export function enderecoDaFonte(u: string | undefined): string | null {
  const href = linkSeguro(u?.trim());
  if (!href) return null;
  const x = new URL(href);
  const host = x.hostname.toLowerCase();
  if (x.port || host.startsWith("[") || /^\d+(\.\d+){3}$/.test(host) || !host.includes(".")) return null;
  if (/(^|\.)(localhost|local|internal|home|lan)$/.test(host)) return null;
  return href;
}

/* ---------- espelho ---------- */

type Base = Pick<Empreendimento, "fonteSituacao" | "situacaoManual">;

/** Com endereço da situação, vale o site (a unidade que ele não cita está livre); sem endereço, a marcação à mão */
export function situacaoDa(e: Base, n: string, aoVivo: SituacaoAoVivo | null): SituacaoNoEspelho {
  if (e.fonteSituacao) return aoVivo ? (aoVivo.unidades[n] ?? "livre") : "sem-leitura";
  return e.situacaoManual?.[n] ?? "livre";
}

/** Marca à mão; "livre" sai da lista, que guarda só o que não está livre */
export function marcarSituacao(e: Empreendimento, n: string, s: SituacaoUnidade): Empreendimento {
  const { [n]: _, ...resto } = e.situacaoManual ?? {};
  return { ...e, situacaoManual: s === "livre" ? resto : { ...resto, [n]: s } };
}

/** Preço total do primeiro bloco da tabela (em geral, sem vaga) */
const precoBase = (u: UnidadeVenda) => u.precos[0]?.[0] ?? 0;

export function resumoDoEspelho(e: Empreendimento, aoVivo: SituacaoAoVivo | null) {
  const conta: Record<SituacaoNoEspelho, number> = { livre: 0, reservada: 0, vendida: 0, indisponivel: 0, "sem-leitura": 0 };
  let vgv = 0;
  let vgvLivre = 0;
  for (const u of e.tabela?.unidades ?? []) {
    const s = situacaoDa(e, u.n, aoVivo);
    conta[s]++;
    vgv += precoBase(u);
    if (s === "livre") vgvLivre += precoBase(u);
  }
  const ocupadas = e.fonteSituacao && aoVivo ? aoVivo.vagasOcupadas.length : null;
  return {
    total: e.tabela?.unidades.length ?? 0,
    conta,
    vgv: arred(vgv),
    vgvLivre: arred(vgvLivre),
    vagasOcupadas: ocupadas,
    vagasLivres: ocupadas !== null && e.totalVagas ? Math.max(0, e.totalVagas - ocupadas) : null,
  };
}

export interface FiltroEspelho {
  tipologia: string;
  vista: string;
  situacao: SituacaoNoEspelho | "";
  /** área privativa em m²; 0 é sem limite */
  areaDe: number;
  areaAte: number;
  /** o térreo é o andar 0, por isso "sem limite" aqui é null */
  andarDe: number | null;
  andarAte: number | null;
  varanda: "" | "com" | "sem";
  /** qual valor da tabela conta: o bloco (sem ou com vaga) e a coluna dele (valor final, entrada, parcela) */
  bloco: number;
  coluna: number;
  /** 0 é sem limite */
  valorDe: number;
  valorAte: number;
}
export const FILTRO_VAZIO: FiltroEspelho = {
  tipologia: "",
  vista: "",
  situacao: "",
  areaDe: 0,
  areaAte: 0,
  andarDe: null,
  andarAte: null,
  varanda: "",
  bloco: 0,
  coluna: 0,
  valorDe: 0,
  valorAte: 0,
};
export const temFiltro = (f: FiltroEspelho) => (Object.keys(FILTRO_VAZIO) as (keyof FiltroEspelho)[]).some((k) => f[k] !== FILTRO_VAZIO[k]);
/** Quantos dos filtros guardados em "Mais filtros" estão em uso ("só livres" fica fora, à vista) */
export const filtrosAMais = (f: FiltroEspelho) =>
  [f.andarDe !== null || f.andarAte !== null, f.varanda, f.situacao && f.situacao !== "livre", f.bloco || f.coluna, f.valorDe].filter(Boolean).length;

/** Dentro da faixa, com os limites incluídos; quem digita os dois trocados quis dizer a mesma faixa */
function naFaixa(v: number, a: number | null, b: number | null) {
  const [de, ate] = a !== null && b !== null && a > b ? [b, a] : [a, b];
  return (de === null || v >= de) && (ate === null || v <= ate);
}
/** Área e valor: 0 no filtro é sem limite, e a unidade sem o dado na tabela não entra na faixa */
const naMedida = (v: number, de: number, ate: number) => (!de && !ate) || (v > 0 && naFaixa(v, de || null, ate || null));
const valorDoFiltro = (u: UnidadeVenda, f: FiltroEspelho) => u.precos[f.bloco]?.[f.coluna] ?? 0;

/** Andares de cima para baixo, como o prédio; no andar, as unidades em ordem */
export function andares(e: Empreendimento, aoVivo: SituacaoAoVivo | null, f: FiltroEspelho): { pavimento: number; unidades: UnidadeVenda[] }[] {
  const ok = (u: UnidadeVenda) =>
    (!f.tipologia || u.tipologia === f.tipologia) &&
    (!f.vista || u.vista === f.vista) &&
    (!f.situacao || situacaoDa(e, u.n, aoVivo) === f.situacao) &&
    (!f.varanda || (f.varanda === "com") === u.varanda > 0) &&
    naFaixa(u.pavimento, f.andarDe, f.andarAte) &&
    naMedida(u.area, f.areaDe, f.areaAte) &&
    naMedida(valorDoFiltro(u, f), f.valorDe, f.valorAte);
  const por = new Map<number, UnidadeVenda[]>();
  for (const u of (e.tabela?.unidades ?? []).filter(ok)) por.set(u.pavimento, [...(por.get(u.pavimento) ?? []), u]);
  return [...por.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([pavimento, us]) => ({ pavimento, unidades: us.sort((a, b) => a.n.localeCompare(b.n, undefined, { numeric: true })) }));
}

/** O menor valor entre as unidades mostradas, na coluna que o filtro usa; 0 quando nenhuma tem esse valor */
export const menorValor = (us: UnidadeVenda[], f: FiltroEspelho) => us.map((u) => valorDoFiltro(u, f)).reduce((m, v) => (v > 0 && (!m || v < m) ? v : m), 0);

/** O que a tabela tem para filtrar: os andares e a menor e a maior área. Filtro que não separa nada não aparece */
export function alcanceDosFiltros(e: Empreendimento) {
  const us = e.tabela?.unidades ?? [];
  const areas = us.map((u) => u.area).filter((a) => a > 0);
  return {
    andares: [...new Set(us.map((u) => u.pavimento))].sort((a, b) => a - b),
    areaMin: areas.length ? Math.min(...areas) : 0,
    areaMax: areas.length ? Math.max(...areas) : 0,
    varanda: us.some((u) => u.varanda > 0) && us.some((u) => !(u.varanda > 0)),
  };
}

/** Valores distintos de um campo, para os filtros */
export const opcoes = (e: Empreendimento, campo: "tipologia" | "vista") =>
  [...new Set((e.tabela?.unidades ?? []).map((u) => u[campo]).filter(Boolean))].sort((a, b) => a.localeCompare(b));

/** O que falta para salvar o cadastro */
export function faltaNoEmpreendimento(e: Empreendimento): string | null {
  if (!e.nome.trim()) return "Escreva o nome do empreendimento.";
  if (e.fonteSituacao?.trim() && !enderecoDaFonte(e.fonteSituacao)) return "O endereço da situação precisa começar com https:// e ser de um site público.";
  if (e.fonteTour?.trim() && !enderecoDaFonte(e.fonteTour)) return "O endereço do tour precisa começar com https:// e ser de um site público.";
  if (e.totalVagas !== undefined && (e.totalVagas < 0 || !Number.isInteger(e.totalVagas))) return "O total de vagas precisa ser um número inteiro.";
  return erroDosDescontos(e.descontos);
}

/** O painel grava cada cadastro inteiro de uma vez; tabela grande demais não sobe para o banco */
export const grandeDemais = (e: Empreendimento) => JSON.stringify(e).length > MAX_ITEM;
