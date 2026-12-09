/**
 * Banco de senhas: o que a rota aceita e devolve. A senha em si só passa pela rota quando alguém
 * cadastra, muda ou pede para ver uma; a lista nunca leva senha.
 */
export const TIPOS_SENHA = {
  porta: "Porta ou fechadura",
  alarme: "Alarme",
  cameras: "Câmeras",
  cofre: "Cofre",
  email: "E-mail",
  google: "Conta Google",
  icloud: "iCloud / Apple ID",
  celular: "Celular",
  computador: "Computador",
  wifi: "Wi-Fi",
  sistema: "Sistema ou site",
  portal: "Portal de anúncios",
  banco: "Banco",
  governo: "Governo e prefeitura",
  rede_social: "Rede social",
  outro: "Outro",
} as const;
export type TipoSenha = keyof typeof TIPOS_SENHA;

/** De quem é a senha: da Sarto em geral, de um setor (o e-mail do financeiro) ou de uma pessoa (o código dela no alarme) */
export const DONOS_SENHA = { sarto: "Da Sarto", setor: "De um setor", pessoa: "De uma pessoa" } as const;
export type DonoSenha = keyof typeof DONOS_SENHA;
export const SETORES = ["Administrativo", "Comercial", "Financeiro", "Jurídico", "Locação", "Marketing", "Sócios"] as const;

export interface SenhaItem {
  id: string;
  nome: string;
  tipo: TipoSenha;
  donoTipo: DonoSenha;
  dono: string;
  login: string;
  obs: string;
  criadoPor: string;
  criadoEm: string;
  atualizadoPor: string;
  atualizadoEm: string;
}

export const LIMITES = { nome: 120, senha: 500, obs: 2000, login: 200, dono: 80 } as const;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const idValido = (id: unknown): id is string => typeof id === "string" && ID.test(id);

type Erro = { erro: string };
const texto = (v: unknown) => (typeof v === "string" ? v : undefined);

/** Os dados da senha que não são a senha: o que a tela manda no cadastro e na mudança */
export type DadosSenha = { nome: string; tipo: TipoSenha; donoTipo: DonoSenha; dono: string; login: string; obs: string };
const ehTipo = (v: unknown): v is TipoSenha => typeof v === "string" && Object.hasOwn(TIPOS_SENHA, v);
const ehDono = (v: unknown): v is DonoSenha => typeof v === "string" && Object.hasOwn(DONOS_SENHA, v);

function dados(o: Record<string, unknown>): DadosSenha | Erro {
  const nome = texto(o.nome)?.trim() ?? "";
  const obs = texto(o.obs ?? "")?.trim();
  const login = texto(o.login ?? "")?.trim();
  const dono = texto(o.dono ?? "")?.trim();
  if (!nome) return { erro: "Diga a que a senha se refere." };
  if (nome.length > LIMITES.nome) return { erro: `Nome com até ${LIMITES.nome} caracteres.` };
  if (!ehTipo(o.tipo)) return { erro: "Escolha o tipo da senha." };
  if (!ehDono(o.donoTipo)) return { erro: "Diga de quem é a senha." };
  if (obs === undefined || login === undefined || dono === undefined) return { erro: "Pedido inválido" };
  if (o.donoTipo === "setor" && !(SETORES as readonly string[]).includes(dono)) return { erro: "Escolha o setor." };
  if (o.donoTipo === "pessoa" && !dono) return { erro: "Diga de quem é a senha." };
  if (dono.length > LIMITES.dono) return { erro: `Nome da pessoa com até ${LIMITES.dono} caracteres.` };
  if (login.length > LIMITES.login) return { erro: `Login com até ${LIMITES.login} caracteres.` };
  if (obs.length > LIMITES.obs) return { erro: `Observações com até ${LIMITES.obs} caracteres.` };
  return { nome, tipo: o.tipo, donoTipo: o.donoTipo, dono: o.donoTipo === "sarto" ? "" : dono, login, obs };
}

function senhaDe(v: unknown): string | Erro {
  // a senha vai como foi digitada: espaço pode fazer parte dela
  if (typeof v !== "string" || !v.length) return { erro: "Preencha a senha." };
  if (v.length > LIMITES.senha) return { erro: `Senha com até ${LIMITES.senha} caracteres.` };
  return v;
}

const objeto = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);

/** Cadastro: os dados e a senha; qualquer outro campo é ignorado */
export function lerSenhaNova(x: unknown): (DadosSenha & { senha: string }) | Erro {
  const o = objeto(x);
  if (!o) return { erro: "Pedido inválido" };
  const b = dados(o);
  if ("erro" in b) return b;
  const senha = senhaDe(o.senha);
  if (typeof senha !== "string") return senha;
  return { ...b, senha };
}

/** Mudança: id e os dados; senha só se veio (sem ela, fica a de antes) */
export function lerMudancaSenha(x: unknown): (DadosSenha & { id: string; senha: string | null }) | Erro {
  const o = objeto(x);
  if (!o || !idValido(o.id)) return { erro: "Pedido inválido" };
  const b = dados(o);
  if ("erro" in b) return b;
  if (o.senha === undefined || o.senha === "") return { id: o.id, ...b, senha: null };
  const senha = senhaDe(o.senha);
  if (typeof senha !== "string") return senha;
  return { id: o.id, ...b, senha };
}

/** "Da Sarto", "Financeiro", "Igor": o que a lista mostra em "de quem" */
export const deQuem = (s: Pick<SenhaItem, "donoTipo" | "dono">) => (s.donoTipo === "sarto" ? "Sarto" : s.dono);

export interface FiltroSenhas {
  q: string;
  tipo?: TipoSenha | "";
  /** "sarto", "setor:Financeiro" ou "pessoa:Igor" */
  dono?: string;
}
const chaveDono = (s: Pick<SenhaItem, "donoTipo" | "dono">) => (s.donoTipo === "sarto" ? "sarto" : `${s.donoTipo}:${s.dono}`);

/** Busca por nome, login, de quem e observação, sem acento e sem diferença de maiúscula; filtra por tipo e por dono */
export function filtrarSenhas(l: SenhaItem[], f: FiltroSenhas): SenhaItem[] {
  const n = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const t = n(f.q.trim());
  return [...l]
    .filter((s) => !f.tipo || s.tipo === f.tipo)
    .filter((s) => !f.dono || chaveDono(s) === f.dono)
    .filter((s) => !t || n(`${s.nome} ${s.login} ${deQuem(s)} ${TIPOS_SENHA[s.tipo] ?? ""} ${s.obs}`).includes(t))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** As opções do filtro "de quem", só com o que existe na lista */
export function donosNaLista(l: SenhaItem[]): { id: string; nome: string }[] {
  const m = new Map<string, string>();
  for (const s of l) m.set(chaveDono(s), s.donoTipo === "sarto" ? "Sarto em geral" : s.donoTipo === "setor" ? `Setor ${s.dono}` : s.dono);
  return [...m].map(([id, nome]) => ({ id, nome })).sort((a, b) => (a.id === "sarto" ? -1 : b.id === "sarto" ? 1 : a.nome.localeCompare(b.nome, "pt-BR")));
}
