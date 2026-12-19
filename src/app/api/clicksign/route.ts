import { NOMES_DOC, validarEnvio } from "@/lib/assinaturas";
import { bancoLigado, lerArquivo } from "@/lib/banco";
import { clicksignLigado, enviarParaAssinatura, RecusaClicksign } from "@/lib/clicksign";
import { AGUARDA_MINUTA, minutaAprovada } from "@/lib/contratacao";
import { agora } from "@/lib/datas";
import { mesmaOrigem } from "@/lib/protecao";
import { tipoReal } from "@/lib/tipoArquivo";
import type { Assinatura } from "@/lib/tipos";
import { naoEntrou, pode, quemPede, semPermissao } from "../quem";
import { conferirEnvios, documentosDoCard, enviosPendentes, guardarEnvio, lerCard } from "./envios";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const LIMITE = 64 * 1024;
const recusa = (status: number, erro: string) => Response.json({ erro }, { status });

/** A tela pergunta se o ClickSign está ligado, para mostrar o botão ou o passo que falta */
export async function GET() {
  const p = await quemPede();
  if (!p) return naoEntrou();
  return Response.json({ ligado: clicksignLigado() && bancoLigado(), webhook: !!process.env.CLICKSIGN_WEBHOOK_SECRET });
}

/**
 * acao "enviar": manda um PDF do card para assinatura. acao "conferir": pergunta ao ClickSign como
 * estão os envios pendentes do card. Quem grava o envio é este servidor; a tela só lê.
 */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  if (!bancoLigado() || !clicksignLigado()) return recusa(503, "ClickSign ainda não configurado");
  const texto = await req.text();
  if (texto.length > LIMITE) return recusa(413, "Pedido grande demais");
  let corpo: Record<string, unknown>;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return recusa(400, "Pedido inválido");
  }
  const quem = await quemPede();
  if (!quem) return naoEntrou();
  if (!pode(quem, "contratacoes", true) || !pode(quem, "documentos", false)) return semPermissao();
  const nome = quem.login ? quem.eu.nome : typeof corpo.quem === "string" && corpo.quem.trim() ? corpo.quem.trim().slice(0, 120) : "Painel";

  if (corpo?.acao === "conferir") {
    const id = typeof corpo.contratacaoId === "string" ? corpo.contratacaoId : "";
    try {
      return Response.json(await conferirEnvios(await enviosPendentes(id)));
    } catch {
      return recusa(502, "Não consegui conferir no ClickSign");
    }
  }
  if (corpo?.acao !== "enviar") return recusa(400, "Pedido inválido");

  const v = validarEnvio(corpo);
  if ("erro" in v) return recusa(400, v.erro);
  const { pedido } = v;
  let pdf: Uint8Array;
  let imovel: string;
  try {
    const card = await lerCard(pedido.contratacaoId);
    if (!card) return recusa(404, "Card não encontrado");
    if (pedido.doc === "contrato" && !minutaAprovada(card.checklist ?? {})) return recusa(409, AGUARDA_MINUTA);
    // só PDF guardado neste card: ninguém manda para assinatura o arquivo de outro contrato
    if (!(await documentosDoCard(card.id)).some((d) => d.arquivo?.chave === pedido.arquivo)) return recusa(400, "O PDF não é deste card");
    imovel = card.imovel;
    pdf = await lerArquivo(pedido.arquivo.slice("nuvem:".length));
  } catch {
    return recusa(502, "Não consegui ler o PDF no banco");
  }
  if (tipoReal(pdf) !== "pdf") return recusa(415, "O arquivo não é PDF");

  let r: Awaited<ReturnType<typeof enviarParaAssinatura>>;
  try {
    r = await enviarParaAssinatura(`${NOMES_DOC[pedido.doc]} · ${imovel}`, pedido.nomeArquivo, pdf, pedido.assinantes);
  } catch (e) {
    if (e instanceof RecusaClicksign && e.status === 401) return recusa(502, "O ClickSign recusou a chave de acesso. Confira a chave na Vercel.");
    if (e instanceof RecusaClicksign && e.status === 429) return recusa(429, "O ClickSign pediu uma pausa. Tente de novo em um minuto.");
    if (e instanceof RecusaClicksign && e.status < 500 && e.detalhe) return recusa(400, `O ClickSign recusou: ${e.detalhe}`);
    return recusa(502, "Não consegui enviar ao ClickSign");
  }
  const envio: Assinatura = {
    id: r.envelopeId,
    documentoId: r.documentoId,
    contratacaoId: pedido.contratacaoId,
    doc: pedido.doc,
    arquivo: { chave: pedido.arquivo, nome: pedido.nomeArquivo },
    assinantes: pedido.assinantes.map((a) => ({ nome: a.nome, papel: a.papel, canal: a.canal })),
    status: "enviado",
    enviado: { por: nome, em: agora() },
    ...(r.semAviso ? { semAviso: true } : {}),
  };
  try {
    await guardarEnvio(envio, nome, `enviou ${NOMES_DOC[pedido.doc].toLowerCase()} de ${imovel} para assinatura no ClickSign`);
  } catch {
    // o envelope já está no ClickSign: a tela mostra o aviso para conferir lá
    return Response.json({ ok: true, envelope: r.envelopeId, naoGuardou: true });
  }
  return Response.json({ ok: true, envelope: r.envelopeId, semAviso: !!r.semAviso });
}
