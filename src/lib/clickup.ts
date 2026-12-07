import { corpoTarefa, linkClickup, listasPermitidas, type PedidoClickup } from "./clickupFerramentas";

/**
 * O ClickUp (API v2), só pelo servidor. A chave pessoal fica na Vercel (CLICKUP_TOKEN) e nunca sai
 * daqui. CLICKUP_LISTAS (ids separados por vírgula) limita as listas em que a IA mexe; sem ela,
 * vale toda lista que a chave enxerga. Toda tarefa pedida pela IA é conferida: só mexe em tarefa
 * de lista permitida, mesmo que a IA mande o id de outra.
 */
const chave = () => process.env.CLICKUP_TOKEN?.trim() ?? "";
const BASE = "https://api.clickup.com/api/v2";
export const clickupLigado = () => chave().length >= 20;

/** Recusa do ClickUp; o detalhe é dele e não leva a chave */
export class RecusaClickup extends Error {
  constructor(
    readonly status: number,
    readonly detalhe: string,
  ) {
    super(`clickup respondeu ${status}`);
  }
}

async function pedir<T>(caminho: string, metodo: "GET" | "POST" | "PUT" = "GET", corpo?: unknown): Promise<T> {
  const r = await fetch(`${BASE}${caminho}`, {
    method: metodo,
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
    headers: { Authorization: chave(), Accept: "application/json", ...(corpo ? { "Content-Type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (!r.ok) {
    const j = (await r.json().catch(() => ({}))) as { err?: unknown };
    throw new RecusaClickup(r.status, typeof j.err === "string" ? j.err.slice(0, 200) : "");
  }
  return (await r.json()) as T;
}

export interface ListaClickup {
  id: string;
  nome: string;
  pasta: string;
  espaco: string;
}
type Cru = { id: string; name: string };

/** Todas as listas que a chave enxerga: espaço, pasta e lista, sem as arquivadas */
export async function listasDoClickup(): Promise<{ equipe: string; listas: ListaClickup[] }> {
  const { teams } = await pedir<{ teams: Cru[] }>("/team");
  const listas: ListaClickup[] = [];
  for (const t of teams) {
    const { spaces } = await pedir<{ spaces: Cru[] }>(`/team/${t.id}/space?archived=false`);
    for (const s of spaces) {
      const [{ folders }, { lists }] = await Promise.all([
        pedir<{ folders: (Cru & { lists?: Cru[] })[] }>(`/space/${s.id}/folder?archived=false`),
        pedir<{ lists: Cru[] }>(`/space/${s.id}/list?archived=false`),
      ]);
      for (const l of lists) listas.push({ id: l.id, nome: l.name, pasta: "", espaco: s.name });
      for (const f of folders) for (const l of f.lists ?? []) listas.push({ id: l.id, nome: l.name, pasta: f.name, espaco: s.name });
    }
  }
  return { equipe: teams.map((t) => t.name).join(", "), listas };
}

type TarefaCrua = { id: string; name: string; url?: string; status?: { status?: string }; due_date?: string | null; priority?: { id?: string } | null; list?: { id?: string } };
const tarefa = (t: TarefaCrua) => ({
  id: t.id,
  nome: t.name,
  status: t.status?.status ?? "",
  // o dia em Brasília (UTC-3), o mesmo que a equipe vê no ClickUp
  prazo: t.due_date ? new Date(Number(t.due_date) - 3 * 3600 * 1000).toISOString().slice(0, 10) : "",
  prioridade: t.priority?.id ? Number(t.priority.id) : null,
  link: linkClickup(t.url),
});

/** Só tarefa de lista permitida: o id vem da IA e não é confiável */
async function tarefaPermitida(id: string, permitidas: Set<string>) {
  const t = await pedir<TarefaCrua>(`/task/${encodeURIComponent(id)}`);
  if (!t.list?.id || !permitidas.has(t.list.id)) throw new RecusaClickup(403, "tarefa fora das listas permitidas");
  return t;
}

/** Executa um pedido já validado (validarPedidoClickup). Devolve só o que a IA precisa ler. */
export async function executarClickup(p: PedidoClickup) {
  const { listas } = await listasDoClickup();
  const permitidas = listasPermitidas(listas, process.env.CLICKUP_LISTAS);
  const listaOk = (id: string) => {
    if (!permitidas.has(id)) throw new RecusaClickup(403, "lista fora das permitidas");
  };
  switch (p.ferramenta) {
    case "clickup_listas":
      return { listas: listas.filter((l) => permitidas.has(l.id)) };
    case "clickup_tarefas": {
      listaOk(p.lista);
      const { tasks } = await pedir<{ tasks: TarefaCrua[] }>(`/list/${p.lista}/task?archived=false&include_closed=false&page=0`);
      const busca = p.busca?.toLowerCase();
      return {
        tarefas: tasks
          .filter((t) => !busca || t.name.toLowerCase().includes(busca))
          .slice(0, 50)
          .map(tarefa),
      };
    }
    case "clickup_criar_tarefa": {
      listaOk(p.lista);
      return { tarefa: tarefa(await pedir<TarefaCrua>(`/list/${p.lista}/task`, "POST", corpoTarefa(p))) };
    }
    case "clickup_atualizar_tarefa": {
      await tarefaPermitida(p.tarefa, permitidas);
      return { tarefa: tarefa(await pedir<TarefaCrua>(`/task/${encodeURIComponent(p.tarefa)}`, "PUT", corpoTarefa(p))) };
    }
    case "clickup_comentar": {
      await tarefaPermitida(p.tarefa, permitidas);
      await pedir(`/task/${encodeURIComponent(p.tarefa)}/comment`, "POST", { comment_text: p.texto, notify_all: false });
      return { comentado: true };
    }
  }
}
