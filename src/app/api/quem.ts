import { cookies } from "next/headers";
import { type Quem, posso } from "@/lib/permissao";
import { COOKIE_ACESSO, type Eu, loginLigado, quemE } from "@/lib/sessao";

/**
 * Quem faz o pedido, para as rotas. Com login ligado, só vale a sessão conferida no Supabase.
 * Sem contas cadastradas, o painel segue aberto (ou na senha única) e todos agem como sócio.
 */
export type Pedido = { login: false; eu: null; quem: Quem } | { login: true; eu: Eu; quem: Quem };

export async function quemPede(): Promise<Pedido | null> {
  if (!(await loginLigado())) return { login: false, eu: null, quem: { perfil: "socios", acessos: [] } };
  const acesso = (await cookies()).get(COOKIE_ACESSO)?.value ?? "";
  const eu = await quemE(acesso);
  return eu ? { login: true, eu, quem: { perfil: eu.perfil, acessos: eu.acessos } } : null;
}

/** Primeiro acesso: enquanto a pessoa não trocar a senha inicial, não lê nem grava nada */
export const pode = (p: Pedido, colecao: string, gravar: boolean) => !(p.login && p.eu.trocarSenha) && posso(p.quem, colecao, gravar);
export const naoEntrou = () => Response.json({ erro: "Entre de novo no painel" }, { status: 401 });
export const semPermissao = () => Response.json({ erro: "Sem permissão" }, { status: 403 });
