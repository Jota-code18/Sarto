import { cookies } from "next/headers";
import { senhaFraca } from "@/lib/permissao";
import { mesmaOrigem } from "@/lib/protecao";
import { COOKIE_ACESSO, trocarSenha } from "@/lib/sessao";
import { naoEntrou, quemPede } from "../../quem";

export const dynamic = "force-dynamic";
const recusa = (status: number, erro: string) => Response.json({ erro }, { status });

/** Trocar a própria senha: pede a atual, derruba as outras sessões e libera o primeiro acesso */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!p.login) return recusa(400, "O login por pessoa ainda não está ligado");
  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return recusa(400, "Pedido inválido");
  }
  const { atual, nova } = (corpo ?? {}) as Record<string, unknown>;
  if (typeof atual !== "string" || typeof nova !== "string" || atual.length > 200) return recusa(400, "Pedido inválido");
  const fraca = senhaFraca(nova, p.eu.email);
  if (fraca) return recusa(400, fraca);
  if (nova === atual) return recusa(400, "A senha nova precisa ser diferente da atual.");
  const acesso = (await cookies()).get(COOKIE_ACESSO)?.value ?? "";
  const r = await trocarSenha(p.eu, acesso, atual, nova).catch(() => "erro" as const);
  // errar a senha atual não trava a troca: só quem já entrou chega aqui
  if (r === "atual") return recusa(400, "A senha atual não confere.");
  if (r === "erro") return recusa(502, "Não consegui trocar a senha. Tente de novo.");
  return Response.json({ ok: true });
}
