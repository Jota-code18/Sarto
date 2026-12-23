import { bancoLigado, lerUm, registrarAtividades } from "@/lib/banco";
import { avisoDoCorreioLigado, correioLigado } from "@/lib/correio";
import { mesmaOrigem } from "@/lib/protecao";
import type { Cobranca, Contrato, Repasse } from "@/lib/tipos";
import { naoEntrou, pode, quemPede, semPermissao } from "../quem";
import { mandarAviso, mandarExtrato, type Resultado } from "./servico";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ID = /^[A-Za-z0-9_.:-]{1,60}$/;
const MAX = 50;
const recusa = (status: number, erro: string) => Response.json({ erro }, { status });

/** Ligado: tem chave e remetente. Confirma: o provedor avisa quando o e-mail chega e é aberto. */
export async function GET() {
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!pode(p, "emails", false)) return semPermissao();
  return Response.json({ ligado: bancoLigado() && correioLigado(), confirma: avisoDoCorreioLigado() });
}

/** Manda agora o aviso de faturas ou o extrato de repasses. O texto, o valor e o destinatário saem do banco. */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  const quem = await quemPede();
  if (!quem) return naoEntrou();
  if (!pode(quem, "cobrancas", true) || !pode(quem, "emails", false)) return semPermissao();
  if (!bancoLigado() || !correioLigado()) return recusa(503, "O envio de e-mail ainda não está ligado");
  const texto = await req.text();
  if (texto.length > 8192) return recusa(413, "Pedido grande demais");
  let corpo: Record<string, unknown>;
  try {
    corpo = JSON.parse(texto) ?? {};
  } catch {
    return recusa(400, "Pedido inválido");
  }
  const { tipo, ids } = corpo;
  if ((tipo !== "aviso" && tipo !== "repasse") || !Array.isArray(ids) || !ids.length || ids.length > MAX || !ids.every((i) => typeof i === "string" && ID.test(i)))
    return recusa(400, "Pedido inválido");
  const nome = quem.login ? quem.eu.nome : typeof corpo.quem === "string" && corpo.quem.trim() ? corpo.quem.trim().slice(0, 120) : "Painel";
  const resultados: Resultado[] = [];
  try {
    for (const id of new Set(ids as string[])) {
      const item = await lerUm<Cobranca & Repasse>(tipo === "aviso" ? "cobrancas" : "repasses", id);
      const k = item ? await lerUm<Contrato>("contratos", item.contratoId) : null;
      if (!item || !k) resultados.push({ id, r: "recusado", motivo: "Ainda não chegou ao banco. Tente de novo em instantes." });
      else resultados.push(tipo === "aviso" ? await mandarAviso(item, k, nome) : await mandarExtrato(item, k, nome));
    }
  } catch {
    // o que já saiu fica registrado com a situação; repetir hoje não manda de novo
    if (!resultados.length) return recusa(502, "Não consegui mandar agora. Tente de novo.");
  }
  const n = resultados.filter((r) => r.r === "enviado").length;
  if (n)
    await registrarAtividades([{ area: "Locação", texto: `mandou ${n} ${n === 1 ? "e-mail" : "e-mails"} de ${tipo === "aviso" ? "cobrança" : "repasse"}` }], nome, "email").catch(
      () => undefined,
    );
  return Response.json({ resultados });
}
