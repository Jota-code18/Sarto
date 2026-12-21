import { dadosVazios } from "./base";
import type { Colecao, Dados, Regras } from "./tipos";

/**
 * O que vai para o banco da Sarto e em que forma. Serve ao navegador (para montar o pacote) e à
 * rota do servidor (para conferir o que chegou). Leads ficam de fora: moram no JetImob.
 * O histórico (logs) vai para a tabela de atividades, que só cresce.
 */
const FORA: Colecao[] = ["leads", "logs"];
export const COLECOES_BANCO = (Object.keys(dadosVazios()) as Colecao[]).filter((c) => !FORA.includes(c));
const NO_BANCO = new Set<string>([...COLECOES_BANCO, "config"]);
export const vaiProBanco = (c: string) => NO_BANCO.has(c);

const ID = /^[A-Za-z0-9_.:-]{1,60}$/;
const MAX_OPS = 3000;
export const MAX_ITEM = 400_000;
const MAX_ATIVIDADES = 200;

export type Op = { colecao: string; op: "salvar"; id: string; dados: Record<string, unknown> } | { colecao: string; op: "remover"; id: string };
export interface AtividadeNova {
  area: string;
  texto: string;
}
export interface Pacote {
  ops: Op[];
  atividades: AtividadeNova[];
  quem: string;
}
export interface Registro {
  colecao: string;
  id: string;
  dados: unknown;
}
export interface Atividade {
  id: number;
  em: string;
  origem: string;
  quem: string;
  area: string;
  texto: string;
}

const objeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const texto = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : "");

/** Confere o pacote que o navegador mandou: só coleções conhecidas, ids limpos, tamanhos com teto */
export function validarPacote(x: unknown): Pacote | null {
  if (!objeto(x) || !Array.isArray(x.ops) || x.ops.length > MAX_OPS) return null;
  const ops: Op[] = [];
  for (const o of x.ops) {
    if (!objeto(o) || typeof o.colecao !== "string" || !vaiProBanco(o.colecao) || typeof o.id !== "string" || !ID.test(o.id)) return null;
    if (o.op === "remover") ops.push({ colecao: o.colecao, op: "remover", id: o.id });
    else if (o.op === "salvar" && objeto(o.dados)) {
      // o id de dentro precisa bater com o de fora: ninguém grava um item no lugar de outro
      if (o.colecao !== "config" && o.dados.id !== o.id) return null;
      if (JSON.stringify(o.dados).length > MAX_ITEM) return null;
      ops.push({ colecao: o.colecao, op: "salvar", id: o.id, dados: o.dados });
    } else return null;
  }
  const brutas = Array.isArray(x.atividades) ? x.atividades.slice(0, MAX_ATIVIDADES) : [];
  const atividades = brutas
    .filter(objeto)
    .map((a) => ({ area: texto(a.area, 40), texto: texto(a.texto, 500) }))
    .filter((a) => a.area && a.texto);
  return { ops, atividades, quem: texto(x.quem, 120) };
}

/** O que dizer quando o banco não grava, pela resposta da rota */
export function motivoDaFalha(status: number | null): string {
  if (status === 401) return "Sua sessão acabou. Entre de novo: o que você mudou fica neste navegador e sobe depois.";
  if (status === 403) return "Troque a senha inicial em Configurações para gravar. O que você mudou fica neste navegador.";
  if (status === 413 || status === 400) return "Uma mudança não foi aceita pelo banco. Recarregue a página; se continuar, avise o suporte.";
  if (status && status >= 500) return "O banco não respondeu. O que você mudar fica neste navegador e sobe sozinho em instantes.";
  return "Sem internet. O que você mudar fica neste navegador e sobe quando a conexão voltar.";
}

/** Separa o que a pessoa pode gravar do que não pode: o permitido sobe, o resto é recusado sem travar a fila */
export function separarPermitidas(ops: Op[], grava: (colecao: string) => boolean): { vao: Op[]; recusadas: Op[] } {
  const vao: Op[] = [];
  const recusadas: Op[] = [];
  for (const o of ops) (grava(o.colecao) ? vao : recusadas).push(o);
  return { vao, recusadas };
}

/** Várias mudanças no mesmo item viram uma: vale a última */
export function ultimaVersao(ops: Op[]): Op[] {
  const m = new Map<string, Op>();
  for (const o of ops) {
    const k = `${o.colecao}|${o.id}`;
    m.delete(k);
    m.set(k, o);
  }
  return [...m.values()];
}

/** Do banco para a forma do painel */
export function montarDados(registros: Registro[], atividades: Atividade[]): { dados: Partial<Dados>; regras: Partial<Regras> | null } {
  const dados: Record<string, unknown[]> = {};
  let regras: Partial<Regras> | null = null;
  for (const r of registros) {
    if (r.colecao === "config") {
      if (r.id === "regras" && objeto(r.dados)) regras = r.dados as Partial<Regras>;
    } else if (vaiProBanco(r.colecao)) {
      const l = dados[r.colecao] ?? [];
      l.push(r.dados);
      dados[r.colecao] = l;
    }
  }
  const logs = atividades.map((a) => ({
    id: `at_${a.id}`,
    em: a.em,
    quem: a.quem || (a.origem === "painel" ? "" : (NOME_ORIGEM[a.origem] ?? a.origem)),
    area: a.area,
    texto: a.texto,
  }));
  return { dados: { ...(dados as Partial<Dados>), logs }, regras };
}
const NOME_ORIGEM: Record<string, string> = { ia: "IA", whatsapp: "WhatsApp", robo: "Robô", asaas: "Asaas", sistema: "Sistema" };

export interface Mudancas {
  registros: Registro[];
  removidos: { colecao: string; id: string }[];
  atividades: Atividade[];
}

/** Marca da última leitura que o navegador mandou. Velha demais, no futuro ou estranha: lê tudo. */
export function lerDesde(x: string | null, agora = Date.now()): string | null {
  if (!x || x.length > 40) return null;
  const t = Date.parse(x);
  if (Number.isNaN(t) || t < agora - 30 * 864e5 || t > agora + 60_000) return null;
  return new Date(t).toISOString();
}

type Log = Dados["logs"][number];
/** Grava vários de uma vez: o que já existe (mesmo id) é trocado, o novo entra no topo. Nunca duplica. */
export function juntarPorId<T extends { id: string }>(lista: T[], itens: T[]): T[] {
  const ids = new Set(itens.map((x) => x.id));
  return [...itens, ...lista.filter((x) => !ids.has(x.id))];
}

/**
 * Aplica sobre a cópia do navegador só o que mudou no banco: o que chegou entra no lugar (ou no
 * topo, se é novo) e o que foi apagado sai. Apagado e recriado na mesma janela fica.
 */
export function aplicarMudancas(local: Dados, m: Mudancas): { dados: Dados; regras: Partial<Regras> | null } {
  const { dados: novos, regras } = montarDados(m.registros, m.atividades);
  const n = { ...local } as unknown as Record<string, { id: string }[]>;
  const fora = new Map<string, Set<string>>();
  for (const r of m.removidos) fora.set(r.colecao, (fora.get(r.colecao) ?? new Set()).add(r.id));
  for (const c of COLECOES_BANCO) {
    const chegam = (novos[c] ?? []) as { id: string }[];
    const tirar = fora.get(c);
    if (!chegam.length && !tirar) continue;
    const porId = new Map(chegam.map((x) => [x.id, x]));
    const atual = (n[c] ?? []).filter((x) => porId.has(x.id) || !tirar?.has(x.id)).map((x) => porId.get(x.id) ?? x);
    const ja = new Set(atual.map((x) => x.id));
    n[c] = [...chegam.filter((x) => !ja.has(x.id)), ...atual];
  }
  const chegaram = (novos.logs ?? []).filter((l) => !local.logs.some((x) => x.id === l.id));
  if (chegaram.length) {
    // o que este navegador registrou e acabou de voltar do banco não aparece duas vezes
    const mesmas = new Set(chegaram.map((l) => `${l.area}|${l.texto}`));
    const ficam = local.logs.filter((l: Log) => l.id.startsWith("at_") || !mesmas.has(`${l.area}|${l.texto}`));
    (n as unknown as Dados).logs = [...chegaram, ...ficam].slice(0, 400);
  }
  return { dados: n as unknown as Dados, regras };
}

/**
 * Na primeira vez que um navegador encontra o banco: o que só existe aqui sobe, o que já está lá
 * não é sobrescrito. Depois disso, o banco manda.
 */
export function soNoNavegador(local: Partial<Dados>, banco: Partial<Dados>, grava: (colecao: string) => boolean = () => true): Op[] {
  const ops: Op[] = [];
  // o que o perfil não grava fica de fora: um item recusado não pode travar a fila inteira
  for (const c of COLECOES_BANCO.filter(grava)) {
    const la = new Set(((banco[c] ?? []) as { id: string }[]).map((x) => x.id));
    for (const it of (local[c] ?? []) as { id: string }[])
      if (it?.id && ID.test(it.id) && !la.has(it.id)) ops.push({ colecao: c, op: "salvar", id: it.id, dados: it as unknown as Record<string, unknown> });
  }
  return ops;
}
