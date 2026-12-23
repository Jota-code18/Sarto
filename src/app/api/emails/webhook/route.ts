import { bancoLigado, emailEvento } from "@/lib/banco";
import { assinaturaConfere } from "@/lib/correio";
import { eventoDoProvedor } from "@/lib/emails";

export const dynamic = "force-dynamic";
const LIMITE = 256 * 1024;

/** Aviso do provedor: entregue, aberto, devolvido. Fica fora do login (proxy) e só vale com a assinatura certa. */
export async function POST(req: Request) {
  const segredo = process.env.RESEND_WEBHOOK_SECRET ?? "";
  if (!segredo || !bancoLigado()) return new Response(null, { status: 503 });
  const texto = await req.text();
  if (texto.length > LIMITE) return new Response(null, { status: 413 });
  if (!assinaturaConfere(segredo, req.headers, texto)) return new Response(null, { status: 401 });
  let ev: ReturnType<typeof eventoDoProvedor>;
  try {
    ev = eventoDoProvedor(JSON.parse(texto));
  } catch {
    return new Response(null, { status: 400 });
  }
  // evento que não interessa, ou e-mail que não saiu daqui: recebido e pronto
  if (!ev) return new Response(null, { status: 200 });
  try {
    await emailEvento(ev.id, ev.situacao, ev.em, ev.provedorId ?? null, ev.motivo ?? null);
    return new Response(null, { status: 200 });
  } catch {
    // o provedor tenta de novo
    return new Response(null, { status: 502 });
  }
}
