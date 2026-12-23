import { bancoLigado, lerUm } from "@/lib/banco";
import { mesmaOrigem } from "@/lib/protecao";
import { ambienteSicoob, pdfDoBoleto, RecusaSicoob, sicoobLigado } from "@/lib/sicoob";
import type { Boleto } from "@/lib/tipos";
import { naoEntrou, pode, quemPede, semPermissao } from "../quem";
import { baixar, conferir, emitir, Recusa } from "./servico";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ID = /^[A-Za-z0-9_.:-]{1,60}$/;
const recusa = (status: number, erro: string) => Response.json({ erro }, { status });
const falha = (e: unknown, padrao: string) => (e instanceof Recusa ? recusa(e.status, e.message) : recusa(502, e instanceof RecusaSicoob ? e.message : padrao));

/** Sem parâmetro, diz se o Sicoob está ligado. Com ?pdf=, devolve o boleto em PDF, gerado pelo banco na hora. */
export async function GET(req: Request) {
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!pode(p, "boletos", false)) return semPermissao();
  const id = new URL(req.url).searchParams.get("pdf") ?? "";
  const ligado = bancoLigado() && sicoobLigado();
  if (!id) return Response.json({ ligado, ambiente: ambienteSicoob() });
  if (!ID.test(id) || !ligado) return recusa(400, "Pedido inválido");
  try {
    const b = await lerUm<Boleto>("boletos", id);
    if (!b?.nossoNumero) return recusa(404, "Boleto não encontrado");
    const pdf = await pdfDoBoleto(b.nossoNumero);
    if (!pdf) return recusa(502, "O Sicoob não entregou o PDF agora");
    return new Response(pdf as unknown as BodyInit, {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="boleto-${b.nossoNumero}.pdf"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    return falha(e, "Não consegui baixar o boleto");
  }
}

/** Emite, confere ou dá baixa. O valor, o vencimento e o pagador vêm do banco da Sarto, nunca do pedido. */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  const quem = await quemPede();
  if (!quem) return naoEntrou();
  if (!pode(quem, "cobrancas", true) || !pode(quem, "boletos", false)) return semPermissao();
  if (!bancoLigado() || !sicoobLigado()) return recusa(503, "O Sicoob ainda não está ligado ao painel");
  const texto = await req.text();
  if (texto.length > 4096) return recusa(413, "Pedido grande demais");
  let corpo: Record<string, unknown>;
  try {
    corpo = JSON.parse(texto) ?? {};
  } catch {
    return recusa(400, "Pedido inválido");
  }
  const { acao, id } = corpo;
  if (typeof id !== "string" || !ID.test(id)) return recusa(400, "Pedido inválido");
  const nome = quem.login ? quem.eu.nome : typeof corpo.quem === "string" && corpo.quem.trim() ? corpo.quem.trim().slice(0, 120) : "Painel";
  try {
    if (acao === "emitir") return Response.json({ boleto: await emitir(id, nome) });
    if (acao !== "conferir" && acao !== "baixar") return recusa(400, "Pedido inválido");
    const b = await lerUm<Boleto>("boletos", id);
    if (!b) return recusa(404, "Boleto não encontrado");
    const motivo = typeof corpo.motivo === "string" ? corpo.motivo.trim().slice(0, 200) : "";
    return Response.json({ boleto: acao === "conferir" ? await conferir(b, nome) : await baixar(b, nome, motivo) });
  } catch (e) {
    return falha(e, "Não tive resposta. Tente de novo: o painel confere no Sicoob antes de repetir.");
  }
}
