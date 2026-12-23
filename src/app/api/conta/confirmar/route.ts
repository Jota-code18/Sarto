import { cookies } from "next/headers";
import { COOKIE_CONFIRMA, CONFIRMA_SEGUNDOS, fazerSelo } from "@/lib/confirmacao";
import { mesmaOrigem } from "@/lib/protecao";
import { opcoesCookie, senhaConfere } from "@/lib/sessao";
import { naoEntrou, quemPede } from "../../quem";

export const dynamic = "force-dynamic";
const recusa = (status: number, erro: string) => Response.json({ erro }, { status });

/** Quem está logado digita a própria senha de novo: libera por 10 minutos a mudança do destino do repasse */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  const p = await quemPede();
  if (!p) return naoEntrou();
  // sem login por pessoa não há identidade a confirmar
  if (!p.login) return Response.json({ ok: true });
  const corpo = (await req.json().catch(() => null)) as { senha?: unknown } | null;
  if (typeof corpo?.senha !== "string" || !corpo.senha || corpo.senha.length > 200) return recusa(400, "Digite a sua senha");
  const certa = await senhaConfere(p.eu, corpo.senha).catch(() => null);
  if (certa === null) return recusa(502, "Não consegui conferir a senha. Tente de novo.");
  if (!certa) return recusa(400, "A senha não confere.");
  (await cookies()).set(COOKIE_CONFIRMA, fazerSelo(p.eu.id), opcoesCookie(CONFIRMA_SEGUNDOS));
  return Response.json({ ok: true });
}
