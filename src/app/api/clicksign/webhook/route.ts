import { after } from "next/server";
import { eventoDoWebhook } from "@/lib/assinaturas";
import { bancoLigado } from "@/lib/banco";
import { clicksignLigado, hmacConfere } from "@/lib/clicksign";
import { conferirEnvios, enviosPendentes } from "../envios";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const LIMITE = 1024 * 1024;
const MAX_CONFERIR = 25;

/**
 * Aviso do ClickSign. Fica fora do login (proxy) e confere a assinatura HMAC com o segredo do
 * webhook. O corpo só diz "algo mudou": o painel reconsulta cada envelope na API antes de marcar.
 * Responde logo (o ClickSign espera 5 s) e confere depois.
 */
export async function POST(req: Request) {
  const segredo = process.env.CLICKSIGN_WEBHOOK_SECRET ?? "";
  if (!segredo || !clicksignLigado() || !bancoLigado()) return new Response(null, { status: 503 });
  const texto = await req.text();
  if (texto.length > LIMITE) return new Response(null, { status: 413 });
  if (!hmacConfere(segredo, texto, req.headers.get("content-hmac"))) return new Response(null, { status: 401 });
  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return new Response(null, { status: 400 });
  }
  const ev = eventoDoWebhook(corpo);
  if (!ev?.fim) return new Response(null, { status: 200 });
  after(async () => {
    try {
      const pendentes = await enviosPendentes();
      // o aviso aponta o documento ou o envelope; sem achar, confere os pendentes mais recentes
      const daChave = pendentes.filter((a) => ev.chaves.includes(a.id) || ev.chaves.includes(a.documentoId));
      const alvo = daChave.length ? daChave : pendentes.sort((x, y) => y.enviado.em.localeCompare(x.enviado.em)).slice(0, MAX_CONFERIR);
      await conferirEnvios(alvo);
    } catch {
      // o próximo aviso ou o "Conferir agora" do card tenta de novo
    }
  });
  return new Response(null, { status: 200 });
}
