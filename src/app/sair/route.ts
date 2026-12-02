import { cookies } from "next/headers";
import { COOKIE } from "@/lib/acesso";
import { mesmaOrigem } from "@/lib/protecao";
import { COOKIE_ACESSO, COOKIE_RENOVA, sair } from "@/lib/sessao";

/**
 * Sai deste aparelho: encerra a sessão no Supabase (com login por pessoa) e apaga os cookies.
 * Para derrubar todos os aparelhos de alguém, troque a senha da pessoa.
 */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return new Response(null, { status: 403 });
  const acesso = (await cookies()).get(COOKIE_ACESSO)?.value;
  if (acesso) await sair(acesso).catch(() => undefined);
  const r = new Response(null, { status: 303, headers: { Location: "/entrar" } });
  const seguro = process.env.NODE_ENV === "production" ? "; Secure" : "";
  for (const c of [COOKIE, COOKIE_ACESSO, COOKIE_RENOVA]) r.headers.append("Set-Cookie", `${c}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${seguro}`);
  return r;
}
