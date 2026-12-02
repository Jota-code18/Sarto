import { ACESSOS, administraUsuarios, senhaFraca } from "./permissao";
import { PERFIS } from "./regras";
import type { Perfil } from "./tipos";

/**
 * Contas do painel (login por pessoa, issue #61): o que a tela Usuários pode pedir ao servidor e
 * quem pode pedir. A rota aceita só os campos daqui; o resto do corpo é ignorado.
 */
export interface ContaPedida {
  nome: string;
  email: string;
  tel: string;
  perfil: Perfil;
  acessos: string[];
}
export interface MudancaConta {
  id: string;
  nome?: string;
  tel?: string;
  perfil?: Perfil;
  acessos?: string[];
  ativo?: boolean;
  senha?: string;
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ehPerfil = (p: unknown): p is Perfil => typeof p === "string" && Object.hasOwn(PERFIS, p);
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const lerAcessos = (v: unknown): string[] | null => (Array.isArray(v) && v.every((a) => typeof a === "string" && Object.hasOwn(ACESSOS, a)) ? [...new Set(v as string[])] : null);
const telefone = (v: unknown) => texto(v, 30).replace(/[^\d+() -]/g, "");

export const emailValido = (e: string) => EMAIL.test(e);

/** Uma conta nova. null se faltar nome, e-mail válido ou perfil conhecido. */
function lerConta(v: unknown): ContaPedida | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const nome = texto(o.nome, 80);
  const email = texto(o.email, 254).toLowerCase();
  const acessos = o.acessos === undefined ? [] : lerAcessos(o.acessos);
  if (!nome || !emailValido(email) || !ehPerfil(o.perfil) || !acessos) return null;
  return { nome, email, tel: telefone(o.tel), perfil: o.perfil, acessos };
}

/** Várias contas com a mesma senha inicial: as primeiras da Sarto, de uma vez. */
export function lerContasNovas(v: unknown): { contas: ContaPedida[]; senha: string } | { erro: string } {
  if (!v || typeof v !== "object") return { erro: "Pedido inválido" };
  const o = v as Record<string, unknown>;
  const lista = Array.isArray(o.contas) ? o.contas : [o];
  if (!lista.length || lista.length > 30) return { erro: "Pedido inválido" };
  const contas = lista.map(lerConta);
  if (contas.some((c) => !c)) return { erro: "Confira nome, e-mail e perfil de cada pessoa." };
  const emails = contas.map((c) => c?.email);
  if (new Set(emails).size !== emails.length) return { erro: "Há e-mail repetido na lista." };
  const senha = typeof o.senha === "string" ? o.senha : "";
  const fraca = senhaFraca(senha);
  if (fraca) return { erro: fraca };
  return { contas: contas as ContaPedida[], senha };
}

/** Mudança numa conta: só os campos conhecidos e no formato certo. */
export function lerMudanca(v: unknown): MudancaConta | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== "string" || !UUID.test(o.id)) return null;
  const m: MudancaConta = { id: o.id };
  if (o.nome !== undefined) {
    m.nome = texto(o.nome, 80);
    if (!m.nome) return null;
  }
  if (o.tel !== undefined) m.tel = telefone(o.tel);
  if (o.perfil !== undefined) {
    if (!ehPerfil(o.perfil)) return null;
    m.perfil = o.perfil;
  }
  if (o.acessos !== undefined) {
    const a = lerAcessos(o.acessos);
    if (!a) return null;
    m.acessos = a;
  }
  if (o.ativo !== undefined) {
    if (typeof o.ativo !== "boolean") return null;
    m.ativo = o.ativo;
  }
  if (o.senha !== undefined) {
    if (typeof o.senha !== "string" || senhaFraca(o.senha)) return null;
    m.senha = o.senha;
  }
  return m;
}

/**
 * Quem pode criar ou mudar a conta. Sócios e administrativo administram; só sócio mexe em conta
 * de sócio (ninguém se promove a sócio); ninguém muda o próprio perfil, acesso ou situação.
 * Sem login ligado (ninguém cadastrado ainda), o painel age como sócio para criar as primeiras.
 */
export function podeMexer(eu: { id?: string; perfil: Perfil }, alvo: { id?: string; perfis: (Perfil | undefined)[] }, mudaPermissao: boolean): boolean {
  if (!administraUsuarios(eu.perfil)) return false;
  if (eu.perfil !== "socios" && alvo.perfis.includes("socios")) return false;
  if (mudaPermissao && eu.id && alvo.id === eu.id) return false;
  return true;
}
