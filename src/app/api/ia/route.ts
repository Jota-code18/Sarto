import { cookies } from "next/headers";
import { aplicativoDaVolta, AUTORIZACAO } from "@/lib/autorizacaoIa";
import { mesmaOrigem } from "@/lib/protecao";
import { COOKIE_ACESSO, desligarConexao, lerAutorizacao, listarConexoes, responderAutorizacao } from "@/lib/sessao";
import { naoEntrou, quemPede, semPermissao } from "../quem";

export const dynamic = "force-dynamic";
const recusa = (status: number, erro: string) => Response.json({ erro }, { status });
const acesso = async () => (await cookies()).get(COOKIE_ACESSO)?.value ?? "";
const APLICATIVO = /^[A-Za-z0-9-]{8,80}$/;

/** As IAs que a própria pessoa conectou. Sem login por pessoa, não há o que conectar. */
export async function GET() {
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!p.login) return Response.json({ conexoes: [] });
  try {
    return Response.json({ conexoes: await listarConexoes(await acesso()) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return recusa(502, "Não consegui ler as conexões");
  }
}

/** A resposta da pessoa ao pedido de uma IA. O endereço de volta é conferido de novo aqui, não o que a tela mostrou. */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!p.login || p.eu.trocarSenha) return semPermissao();
  const { autorizacao, aceita } = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (typeof autorizacao !== "string" || !AUTORIZACAO.test(autorizacao) || typeof aceita !== "boolean") return recusa(400, "Pedido inválido");
  try {
    const token = await acesso();
    const a = await lerAutorizacao(token, autorizacao);
    if (!a) return recusa(410, "Este pedido venceu. Comece de novo pela IA");
    if (!aplicativoDaVolta("destino" in a ? a.destino : a.volta)) return recusa(403, "Este aplicativo não pode se conectar ao painel");
    const destino = "destino" in a ? a.destino : await responderAutorizacao(token, autorizacao, aceita);
    return destino && aplicativoDaVolta(destino) ? Response.json({ destino }) : recusa(502, "Não consegui concluir. Tente de novo");
  } catch {
    return recusa(502, "Não consegui concluir. Tente de novo");
  }
}

/** Desliga uma IA: ela perde o acesso e precisa pedir de novo */
export async function DELETE(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!p.login) return semPermissao();
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!APLICATIVO.test(id)) return recusa(400, "Pedido inválido");
  const ok = await desligarConexao(await acesso(), id).catch(() => false);
  return ok ? Response.json({ ok: true }) : recusa(502, "Não consegui desligar. Tente de novo");
}
