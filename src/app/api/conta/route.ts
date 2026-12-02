import { naoEntrou, quemPede } from "../quem";

export const dynamic = "force-dynamic";

/** Quem está usando o painel. Sem login ligado, diz só isso; com login, os dados da própria conta. */
export async function GET() {
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!p.login) return Response.json({ login: false }, { headers: { "Cache-Control": "no-store" } });
  const { nome, email, perfil, acessos, trocarSenha } = p.eu;
  return Response.json({ login: true, eu: { nome, email, perfil, acessos, trocarSenha } }, { headers: { "Cache-Control": "no-store" } });
}
