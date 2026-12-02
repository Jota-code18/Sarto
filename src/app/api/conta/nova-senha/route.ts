import { criarTrava } from "@/lib/acesso";
import { senhaFraca } from "@/lib/permissao";
import { mesmaOrigem } from "@/lib/protecao";
import { definirSenha, donoDoToken } from "@/lib/sessao";

export const dynamic = "force-dynamic";
const trava = criarTrava();
const recusa = (status: number, erro: string) => Response.json({ erro }, { status });
const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/** Senha nova pelo link do "esqueci minha senha". Abre sem login: o token do link é a prova. */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  const ip = req.headers.get("x-real-ip") ?? "local";
  if (trava.travado(ip)) return recusa(429, "Muitas tentativas. Espere 15 minutos.");
  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return recusa(400, "Pedido inválido");
  }
  const { token, senha } = (corpo ?? {}) as Record<string, unknown>;
  if (typeof token !== "string" || token.length > 4000 || !JWT.test(token) || typeof senha !== "string") return recusa(400, "Pedido inválido");
  const dono = await donoDoToken(token).catch(() => null);
  if (!dono) {
    trava.errou(ip);
    return recusa(400, "O link venceu ou já foi usado. Peça outro em “Esqueci minha senha”.");
  }
  const fraca = senhaFraca(senha, dono.email);
  if (fraca) return recusa(400, fraca);
  const r = await definirSenha(dono.id, token, senha).catch(() => "erro" as const);
  if (r !== "ok") return recusa(502, "Não consegui salvar a senha. Tente de novo.");
  trava.acertou(ip);
  return Response.json({ ok: true });
}
