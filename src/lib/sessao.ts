import { ENVIO } from "./protecao";
import type { Perfil } from "./tipos";

/**
 * Login por pessoa (issue #61) pelo Supabase Auth, só no servidor. A sessão fica em dois cookies
 * httpOnly: o de acesso (curto) e o de renovação. Perfil e acessos vêm da tabela usuarios, nunca do
 * navegador. Erro do Supabase não volta para a tela.
 */
export const COOKIE_ACESSO = "sarto_sessao";
export const COOKIE_RENOVA = "sarto_renova";
const RENOVA_DIAS = 30;

const base = () => process.env.SUPABASE_URL?.replace(/\/+$/, "");
const chave = () => process.env.SUPABASE_SECRET_KEY ?? "";
const ligado = () => !!(base() && chave());
/** Por onde o navegador manda arquivo grande: entra na política de conexão da página */
export const origemDeEnvio = () => (ligado() ? `${base()}${ENVIO}` : undefined);

export interface Eu {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  acessos: string[];
  trocarSenha: boolean;
}
export interface Tokens {
  acesso: string;
  renova: string;
  expira: number;
}

async function auth(caminho: string, init: RequestInit & { token?: string } = {}) {
  const { token, ...resto } = init;
  return fetch(`${base()}/auth/v1${caminho}`, {
    ...resto,
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: { apikey: chave(), "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...resto.headers },
  });
}
async function rest(caminho: string, init: RequestInit = {}) {
  const r = await fetch(`${base()}/rest/v1${caminho}`, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: { apikey: chave(), "Content-Type": "application/json", ...init.headers },
  });
  if (!r.ok) throw new Error(`banco respondeu ${r.status}`);
  return r;
}

const tokens = (j: { access_token?: string; refresh_token?: string; expires_in?: number }): Tokens | null =>
  j.access_token && j.refresh_token ? { acesso: j.access_token, renova: j.refresh_token, expira: Date.now() + (j.expires_in ?? 3600) * 1000 } : null;

/** E-mail e senha certos e conta ativa: devolve a sessão. Qualquer outro caso: null, sem dizer o porquê. */
export async function entrar(email: string, senha: string): Promise<Tokens | null> {
  if (!ligado()) return null;
  const r = await auth("/token?grant_type=password", { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase(), password: senha }) });
  if (!r.ok) return null;
  const t = tokens(await r.json());
  if (!t || !(await quemE(t.acesso))) return null;
  return t;
}

export async function renovar(renova: string): Promise<Tokens | null> {
  if (!ligado() || !renova) return null;
  const r = await auth("/token?grant_type=refresh_token", { method: "POST", body: JSON.stringify({ refresh_token: renova }) });
  return r.ok ? tokens(await r.json()) : null;
}

/**
 * O token dado a uma IA (OAuth do Supabase) leva o client_id do aplicativo. Ele serve só para /api/mcp: não abre
 * o painel, não troca senha e não grava. A assinatura quem confere é o Supabase, em quemE.
 */
function aplicativoDoToken(acesso: string): string | null {
  const id = lerToken(acesso)?.client_id;
  return typeof id === "string" && id ? id : null;
}

/** A pessoa por trás do token de uma IA. Token do próprio painel não entra por aqui */
export const quemEPelaIa = async (acesso: string): Promise<Eu | null> => (aplicativoDoToken(acesso) && expiraEm(acesso) > Date.now() ? perguntar(acesso) : null);
/** Quem é a sessão do painel. O token de uma IA não vale como sessão */
export const quemE = async (acesso: string): Promise<Eu | null> => (aplicativoDoToken(acesso) ? null : perguntar(acesso));

// quem é cada token, por um minuto: evita perguntar ao Supabase a cada clique
const memoria = new Map<string, { eu: Eu | null; ate: number }>();
async function perguntar(acesso: string): Promise<Eu | null> {
  if (!ligado() || !acesso) return null;
  const m = memoria.get(acesso);
  if (m && m.ate > Date.now()) return m.eu;
  const r = await auth("/user", { token: acesso });
  let eu: Eu | null = null;
  if (r.ok) {
    const u = (await r.json()) as { id?: string };
    if (u.id && /^[0-9a-f-]{36}$/.test(u.id)) eu = await usuario(u.id);
  }
  if (memoria.size > 500) memoria.clear();
  memoria.set(acesso, { eu, ate: Date.now() + 60_000 });
  return eu;
}

async function usuario(id: string): Promise<Eu | null> {
  const [u] = (await (await rest(`/usuarios?id=eq.${id}&select=id,nome,email,perfil,ativo,acessos,trocar_senha`)).json()) as {
    id: string;
    nome: string;
    email: string;
    perfil: Perfil;
    ativo: boolean;
    acessos: string[];
    trocar_senha: boolean;
  }[];
  return u?.ativo ? { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil, acessos: u.acessos ?? [], trocarSenha: u.trocar_senha } : null;
}

// há alguém cadastrado? Sem ninguém, o painel segue aberto para criar a primeira conta de sócio
let temGente: { sim: boolean; ate: number } | null = null;
export async function loginLigado(): Promise<boolean> {
  if (!ligado()) return false;
  if (temGente && temGente.ate > Date.now()) return temGente.sim;
  try {
    const l = (await (await rest("/usuarios?select=id&ativo=eq.true&limit=1")).json()) as unknown[];
    temGente = { sim: l.length > 0, ate: Date.now() + (l.length ? 300_000 : 10_000) };
  } catch {
    // sem resposta do banco, fica fechado: melhor pedir login do que abrir
    return true;
  }
  return temGente.sim;
}

export async function sair(acesso: string, escopo: "local" | "others" | "global" = "local") {
  memoria.delete(acesso);
  if (acesso) await auth(`/logout?scope=${escopo}`, { method: "POST", token: acesso }).catch(() => undefined);
}

/** A senha é a de quem está logado? A sessão que a conferência abre é fechada na hora. */
export async function senhaConfere(eu: Eu, senha: string): Promise<boolean> {
  const r = await auth("/token?grant_type=password", { method: "POST", body: JSON.stringify({ email: eu.email, password: senha }) });
  if (!r.ok) return false;
  const t = tokens(await r.json());
  if (t) await sair(t.acesso);
  return !!t;
}

/** Troca a senha de quem está logado e derruba as outras sessões */
export async function trocarSenha(eu: Eu, acesso: string, atual: string, nova: string): Promise<"ok" | "atual" | "erro"> {
  const confere = await auth("/token?grant_type=password", { method: "POST", body: JSON.stringify({ email: eu.email, password: atual }) });
  if (!confere.ok) return "atual";
  return definirSenha(eu.id, acesso, nova);
}

/** Com o token do link de "esqueci minha senha" ou da própria sessão */
export async function definirSenha(id: string, acesso: string, nova: string): Promise<"ok" | "erro"> {
  const r = await auth("/user", { method: "PUT", token: acesso, body: JSON.stringify({ password: nova }) });
  if (!r.ok) return "erro";
  await rest(`/usuarios?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ trocar_senha: false }) }).catch(() => undefined);
  await sair(acesso, "others");
  memoria.clear();
  return "ok";
}

/** Dono do token do link de recuperação */
export async function donoDoToken(acesso: string): Promise<{ id: string; email: string } | null> {
  if (!ligado() || !acesso || aplicativoDoToken(acesso)) return null;
  const r = await auth("/user", { token: acesso });
  if (!r.ok) return null;
  const u = (await r.json()) as { id?: string; email?: string };
  return u.id && /^[0-9a-f-]{36}$/.test(u.id) ? { id: u.id, email: u.email ?? "" } : null;
}

export async function pedirNovaSenha(email: string, voltaPara: string) {
  if (!ligado()) return;
  await auth(`/recover?redirect_to=${encodeURIComponent(voltaPara)}`, { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase() }) }).catch(() => undefined);
}

// ---- contas, pela tela Usuários (sócios e administrativo) ----
export interface ContaNova {
  nome: string;
  email: string;
  tel: string;
  perfil: Perfil;
  acessos: string[];
  senha: string;
}
export interface Conta {
  id: string;
  nome: string;
  email: string;
  tel: string;
  perfil: Perfil;
  acessos: string[];
  ativo: boolean;
  trocar_senha: boolean;
}

const CAMPOS_CONTA = "id,nome,email,tel,perfil,acessos,ativo,trocar_senha";
export async function listarContas(): Promise<Conta[]> {
  return (await rest(`/usuarios?select=${CAMPOS_CONTA}&order=nome`)).json();
}
export async function buscarConta(id: string): Promise<Conta | null> {
  const [c] = (await (await rest(`/usuarios?id=eq.${encodeURIComponent(id)}&select=${CAMPOS_CONTA}`)).json()) as Conta[];
  return c ?? null;
}

export async function criarConta(c: ContaNova): Promise<"ok" | "repetido" | "erro"> {
  const r = await auth("/admin/users", { method: "POST", body: JSON.stringify({ email: c.email, password: c.senha, email_confirm: true }) });
  if (r.status === 422 || r.status === 409) return "repetido";
  if (!r.ok) return "erro";
  const u = (await r.json()) as { id?: string };
  if (!u.id) return "erro";
  try {
    await rest("/usuarios", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ id: u.id, nome: c.nome, email: c.email, tel: c.tel, perfil: c.perfil, acessos: c.acessos, ativo: true, trocar_senha: true }),
    });
  } catch {
    // sem a linha em usuarios a conta não entra; apaga a do Auth para dar para tentar de novo
    await auth(`/admin/users/${u.id}`, { method: "DELETE" }).catch(() => undefined);
    return "erro";
  }
  temGente = null;
  return "ok";
}

export async function mudarConta(id: string, p: { nome?: string; tel?: string; perfil?: Perfil; acessos?: string[]; ativo?: boolean; senha?: string }) {
  const { senha, ...dados } = p;
  // senha nova dada por outra pessoa volta a ser "inicial": quem entra troca no primeiro acesso
  const linha = senha ? { ...dados, trocar_senha: true } : dados;
  if (Object.keys(linha).length) await rest(`/usuarios?id=eq.${id}`, { method: "PATCH", body: JSON.stringify(linha) });
  const authMuda: Record<string, unknown> = {};
  if (senha) authMuda.password = senha;
  // conta desativada fica bloqueada no Supabase: nem a sessão aberta renova
  if (p.ativo !== undefined) authMuda.ban_duration = p.ativo ? "none" : "876000h";
  if (Object.keys(authMuda).length) {
    const r = await auth(`/admin/users/${id}`, { method: "PUT", body: JSON.stringify(authMuda) });
    if (!r.ok) throw new Error("auth recusou");
  }
  memoria.clear();
  temGente = null;
}

/** Cookies da sessão, com as mesmas opções em todo lugar */
export const opcoesCookie = (maxAge: number) => ({ httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge });
export const COOKIE_RENOVA_IDADE = RENOVA_DIAS * 86400;

/** O miolo do token, sem conferir a assinatura (quem confere é o Supabase) */
function lerToken(acesso: string): { exp?: number; client_id?: unknown } | null {
  try {
    return JSON.parse(atob(acesso.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return null;
  }
}
/** Validade gravada no próprio token de acesso */
export const expiraEm = (acesso: string): number => (lerToken(acesso)?.exp ?? 0) * 1000;

// ---- IAs conectadas: o OAuth do Supabase, sempre em nome de quem está logado ----
/** O endereço do servidor de autorização, que a IA descobre pelo painel */
export const servidorDeAutorizacao = () => (ligado() ? `${base()}/auth/v1` : null);

export type Autorizacao = { volta: string } | { destino: string };
/** O pedido de uma IA: para onde o código volta ou, se a pessoa já autorizou antes, o destino pronto */
export async function lerAutorizacao(acesso: string, id: string): Promise<Autorizacao | null> {
  const r = await auth(`/oauth/authorizations/${encodeURIComponent(id)}`, { token: acesso });
  if (!r.ok) return null;
  const j = (await r.json()) as { redirect_uri?: string; redirect_url?: string };
  if (j.redirect_url) return { destino: j.redirect_url };
  return j.redirect_uri ? { volta: j.redirect_uri } : null;
}
export async function responderAutorizacao(acesso: string, id: string, aceita: boolean): Promise<string | null> {
  const r = await auth(`/oauth/authorizations/${encodeURIComponent(id)}/consent`, { method: "POST", token: acesso, body: JSON.stringify({ action: aceita ? "approve" : "deny" }) });
  return r.ok ? (((await r.json()) as { redirect_url?: string }).redirect_url ?? null) : null;
}

export interface Conexao {
  id: string;
  nome: string;
  desde: string;
}
export async function listarConexoes(acesso: string): Promise<Conexao[]> {
  const r = await auth("/user/oauth/grants", { token: acesso });
  // com o OAuth desligado no Supabase, o endereço não existe
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`auth respondeu ${r.status}`);
  const l = (await r.json()) as { client?: { id?: string; name?: string }; granted_at?: string }[];
  return l.flatMap((g) => (g.client?.id ? [{ id: g.client.id, nome: (g.client.name || "Aplicativo").slice(0, 80), desde: g.granted_at ?? "" }] : []));
}
export async function desligarConexao(acesso: string, aplicativo: string): Promise<boolean> {
  const r = await auth(`/user/oauth/grants?client_id=${encodeURIComponent(aplicativo)}`, { method: "DELETE", token: acesso });
  memoria.clear();
  return r.ok;
}
