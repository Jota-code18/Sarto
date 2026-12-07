/**
 * As ferramentas do ClickUp que a IA do painel vai usar: o que cada uma faz, o que aceita e o
 * corpo que vai à API v2. Sem segredo e sem rede: quem chama a API é src/lib/clickup.ts, no
 * servidor. A entrada vem da IA, então é conferida aqui campo a campo; o resto é descartado.
 */

export type FerramentaClickup = "clickup_listas" | "clickup_tarefas" | "clickup_criar_tarefa" | "clickup_atualizar_tarefa" | "clickup_comentar";

interface Esquema {
  type: "object";
  properties: Record<string, { type: string; description: string; enum?: (string | number)[] }>;
  required: string[];
  additionalProperties: false;
}

const texto = (description: string) => ({ type: "string", description });
const PRIORIDADE = { type: "integer", description: "1 urgente, 2 alta, 3 normal, 4 baixa", enum: [1, 2, 3, 4] };
const PRAZO = texto("Prazo no formato AAAA-MM-DD");

/** O que a IA enxerga de cada ferramenta (nome, descrição e entrada em JSON Schema) */
export const FERRAMENTAS_CLICKUP: { nome: FerramentaClickup; descricao: string; grava: boolean; entrada: Esquema }[] = [
  {
    nome: "clickup_listas",
    descricao: "Lista as listas do ClickUp da Sarto em que a IA pode mexer, com pasta e id.",
    grava: false,
    entrada: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    nome: "clickup_tarefas",
    descricao: "Lista as tarefas abertas de uma lista do ClickUp, com status, prazo e link.",
    grava: false,
    entrada: {
      type: "object",
      properties: { lista: texto("Id da lista, de clickup_listas"), busca: texto("Parte do nome da tarefa, opcional") },
      required: ["lista"],
      additionalProperties: false,
    },
  },
  {
    nome: "clickup_criar_tarefa",
    descricao: "Cria uma tarefa numa lista do ClickUp.",
    grava: true,
    entrada: {
      type: "object",
      properties: {
        lista: texto("Id da lista, de clickup_listas"),
        nome: texto("Nome curto da tarefa"),
        descricao: texto("Detalhes, opcional"),
        status: texto("Status da lista, opcional"),
        prazo: PRAZO,
        prioridade: PRIORIDADE,
      },
      required: ["lista", "nome"],
      additionalProperties: false,
    },
  },
  {
    nome: "clickup_atualizar_tarefa",
    descricao: "Muda nome, descrição, status, prazo ou prioridade de uma tarefa do ClickUp.",
    grava: true,
    entrada: {
      type: "object",
      properties: {
        tarefa: texto("Id da tarefa, de clickup_tarefas"),
        nome: texto("Novo nome, opcional"),
        descricao: texto("Nova descrição, opcional"),
        status: texto("Novo status, opcional"),
        prazo: PRAZO,
        prioridade: PRIORIDADE,
      },
      required: ["tarefa"],
      additionalProperties: false,
    },
  },
  {
    nome: "clickup_comentar",
    descricao: "Comenta numa tarefa do ClickUp.",
    grava: true,
    entrada: {
      type: "object",
      properties: { tarefa: texto("Id da tarefa, de clickup_tarefas"), texto: texto("O comentário") },
      required: ["tarefa", "texto"],
      additionalProperties: false,
    },
  },
];

export interface CamposTarefa {
  nome?: string;
  descricao?: string;
  status?: string;
  prazo?: string;
  prioridade?: 1 | 2 | 3 | 4;
}
export type PedidoClickup =
  | { ferramenta: "clickup_listas" }
  | { ferramenta: "clickup_tarefas"; lista: string; busca?: string }
  | ({ ferramenta: "clickup_criar_tarefa"; lista: string; nome: string } & CamposTarefa)
  | ({ ferramenta: "clickup_atualizar_tarefa"; tarefa: string } & CamposTarefa)
  | { ferramenta: "clickup_comentar"; tarefa: string; texto: string };

/** Ids do ClickUp: listas são números; tarefas, letras e números (ou o id próprio com hífen) */
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const LIMITES = { nome: 200, descricao: 4000, status: 60, texto: 4000, busca: 100 } as const;
const DIA = /^\d{4}-\d{2}-\d{2}$/;

const ehObjeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
function textoOpcional(e: Record<string, unknown>, campo: keyof typeof LIMITES): string | undefined | { erro: string } {
  const v = e[campo];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") return { erro: `${campo} precisa ser texto` };
  const t = v.trim();
  if (t.length > LIMITES[campo]) return { erro: `${campo} passa de ${LIMITES[campo]} caracteres` };
  return t || undefined;
}
const diaValido = (d: string) => DIA.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;

function camposTarefa(e: Record<string, unknown>): CamposTarefa | { erro: string } {
  const out: CamposTarefa = {};
  for (const campo of ["nome", "descricao", "status"] as const) {
    const v = textoOpcional(e, campo);
    if (typeof v === "object") return v;
    if (v) out[campo] = v;
  }
  if (e.prazo !== undefined && e.prazo !== null) {
    if (typeof e.prazo !== "string" || !diaValido(e.prazo)) return { erro: "prazo precisa ser uma data AAAA-MM-DD" };
    out.prazo = e.prazo;
  }
  if (e.prioridade !== undefined && e.prioridade !== null) {
    if (e.prioridade !== 1 && e.prioridade !== 2 && e.prioridade !== 3 && e.prioridade !== 4) return { erro: "prioridade vai de 1 a 4" };
    out.prioridade = e.prioridade;
  }
  return out;
}

/**
 * Confere o pedido da IA: ferramenta conhecida, ids no formato do ClickUp, textos dentro do limite.
 * Campo que a ferramenta não espera é ignorado; nada do que vem da IA vai direto à API.
 */
export function validarPedidoClickup(ferramenta: unknown, entrada: unknown): { pedido: PedidoClickup } | { erro: string } {
  const e = ehObjeto(entrada) ? entrada : {};
  const id = (campo: "lista" | "tarefa") => (typeof e[campo] === "string" && ID.test(e[campo] as string) ? (e[campo] as string) : null);
  switch (ferramenta) {
    case "clickup_listas":
      return { pedido: { ferramenta } };
    case "clickup_tarefas": {
      const lista = id("lista");
      if (!lista) return { erro: "lista inválida" };
      const busca = textoOpcional(e, "busca");
      if (typeof busca === "object") return busca;
      return { pedido: { ferramenta, lista, ...(busca ? { busca } : {}) } };
    }
    case "clickup_criar_tarefa": {
      const lista = id("lista");
      if (!lista) return { erro: "lista inválida" };
      const c = camposTarefa(e);
      if ("erro" in c) return c;
      if (!c.nome) return { erro: "a tarefa precisa de nome" };
      return { pedido: { ferramenta, lista, ...c, nome: c.nome } };
    }
    case "clickup_atualizar_tarefa": {
      const tarefa = id("tarefa");
      if (!tarefa) return { erro: "tarefa inválida" };
      const c = camposTarefa(e);
      if ("erro" in c) return c;
      if (!Object.keys(c).length) return { erro: "nada para mudar" };
      return { pedido: { ferramenta, tarefa, ...c } };
    }
    case "clickup_comentar": {
      const tarefa = id("tarefa");
      if (!tarefa) return { erro: "tarefa inválida" };
      const t = textoOpcional(e, "texto");
      if (typeof t === "object") return t;
      if (!t) return { erro: "o comentário está vazio" };
      return { pedido: { ferramenta, tarefa, texto: t } };
    }
    default:
      return { erro: "ferramenta desconhecida" };
  }
}

/** O prazo vai ao meio-dia de Brasília, para não cair no dia anterior em nenhum fuso */
export const prazoEmMs = (dia: string) => Date.parse(`${dia}T15:00:00Z`);

/** Corpo da API v2 para criar ou mudar uma tarefa; só o que foi pedido */
export function corpoTarefa(c: CamposTarefa): Record<string, unknown> {
  return {
    ...(c.nome ? { name: c.nome } : {}),
    ...(c.descricao ? { description: c.descricao } : {}),
    ...(c.status ? { status: c.status } : {}),
    ...(c.prazo ? { due_date: prazoEmMs(c.prazo), due_date_time: false } : {}),
    ...(c.prioridade ? { priority: c.prioridade } : {}),
  };
}

/** Listas em que a IA pode mexer: as de CLICKUP_LISTAS (ids separados por vírgula) ou, sem ela, todas */
export function listasPermitidas(todas: { id: string }[], config: string | undefined): Set<string> {
  const escolhidas = (config ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const ids = todas.map((l) => l.id);
  return new Set(escolhidas.length ? ids.filter((i) => escolhidas.includes(i)) : ids);
}

/** Link vindo do ClickUp só vira href se for https do próprio ClickUp */
export const linkClickup = (url: unknown) => (typeof url === "string" && /^https:\/\/app\.clickup\.com\//.test(url) ? url : "");

/** O que a IA pede, numa frase, para o histórico (ia_acoes) */
export function resumoPedido(p: PedidoClickup): string {
  switch (p.ferramenta) {
    case "clickup_listas":
      return "leu as listas do ClickUp";
    case "clickup_tarefas":
      return `leu as tarefas da lista ${p.lista}${p.busca ? ` (busca: ${p.busca})` : ""}`;
    case "clickup_criar_tarefa":
      return `criou a tarefa "${p.nome}" na lista ${p.lista}`.slice(0, 500);
    case "clickup_atualizar_tarefa":
      return `mudou ${Object.keys(corpoTarefa(p))
        .filter((k) => k !== "due_date_time")
        .join(", ")} da tarefa ${p.tarefa}`;
    case "clickup_comentar":
      return `comentou na tarefa ${p.tarefa}`;
  }
}
