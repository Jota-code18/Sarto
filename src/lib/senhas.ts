/**
 * Banco de senhas: o que a rota aceita e devolve. A senha em si só passa pela rota quando alguém
 * cadastra, muda ou pede para ver uma; a lista nunca leva senha.
 */
export interface SenhaItem {
  id: string;
  nome: string;
  obs: string;
  criadoPor: string;
  criadoEm: string;
  atualizadoPor: string;
  atualizadoEm: string;
}

export const LIMITES = { nome: 120, senha: 500, obs: 2000 } as const;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const idValido = (id: unknown): id is string => typeof id === "string" && ID.test(id);

type Erro = { erro: string };
const texto = (v: unknown) => (typeof v === "string" ? v : undefined);

function nomeEObs(o: Record<string, unknown>): { nome: string; obs: string } | Erro {
  const nome = texto(o.nome)?.trim() ?? "";
  const obs = texto(o.obs ?? "")?.trim();
  if (!nome) return { erro: "Diga a que a senha se refere." };
  if (nome.length > LIMITES.nome) return { erro: `Nome com até ${LIMITES.nome} caracteres.` };
  if (obs === undefined) return { erro: "Pedido inválido" };
  if (obs.length > LIMITES.obs) return { erro: `Observações com até ${LIMITES.obs} caracteres.` };
  return { nome, obs };
}

function senhaDe(v: unknown): string | Erro {
  // a senha vai como foi digitada: espaço pode fazer parte dela
  if (typeof v !== "string" || !v.length) return { erro: "Preencha a senha." };
  if (v.length > LIMITES.senha) return { erro: `Senha com até ${LIMITES.senha} caracteres.` };
  return v;
}

const objeto = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);

/** Cadastro: nome, senha e observação; qualquer outro campo é ignorado */
export function lerSenhaNova(x: unknown): { nome: string; senha: string; obs: string } | Erro {
  const o = objeto(x);
  if (!o) return { erro: "Pedido inválido" };
  const b = nomeEObs(o);
  if ("erro" in b) return b;
  const senha = senhaDe(o.senha);
  if (typeof senha !== "string") return senha;
  return { ...b, senha };
}

/** Mudança: id, nome e observação; senha só se veio (sem ela, fica a de antes) */
export function lerMudancaSenha(x: unknown): { id: string; nome: string; obs: string; senha: string | null } | Erro {
  const o = objeto(x);
  if (!o || !idValido(o.id)) return { erro: "Pedido inválido" };
  const b = nomeEObs(o);
  if ("erro" in b) return b;
  if (o.senha === undefined || o.senha === "") return { id: o.id, ...b, senha: null };
  const senha = senhaDe(o.senha);
  if (typeof senha !== "string") return senha;
  return { id: o.id, ...b, senha };
}

/** Busca por nome e observação, sem acento e sem diferença de maiúscula */
export function filtrarSenhas(l: SenhaItem[], q: string): SenhaItem[] {
  const n = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const t = n(q.trim());
  return [...l].filter((s) => !t || n(`${s.nome} ${s.obs}`).includes(t)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
