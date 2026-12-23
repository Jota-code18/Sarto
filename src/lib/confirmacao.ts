import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Confirmação de identidade: antes de mudar para onde vai o dinheiro, quem está logado digita a senha de novo.
 * O servidor entrega um selo de 10 minutos, preso à conta e assinado; a tela não consegue fazer um. Só servidor.
 */
export const COOKIE_CONFIRMA = "sarto_confirma";
export const CONFIRMA_SEGUNDOS = 600;

const assinar = (usuarioId: string, ate: number) =>
  createHmac("sha256", `confirma|${process.env.SUPABASE_SECRET_KEY ?? ""}`)
    .update(`${usuarioId}|${ate}`)
    .digest("base64url");

export function fazerSelo(usuarioId: string, agoraMs = Date.now()): string {
  const ate = agoraMs + CONFIRMA_SEGUNDOS * 1000;
  return `${ate}.${assinar(usuarioId, ate)}`;
}
export function seloVale(usuarioId: string, selo: string, agoraMs = Date.now()): boolean {
  const [t, a] = selo.split(".");
  const ate = Number(t);
  if (!a || !/^\d+$/.test(t) || ate < agoraMs) return false;
  const certa = Buffer.from(assinar(usuarioId, ate));
  const veio = Buffer.from(a);
  return certa.length === veio.length && timingSafeEqual(certa, veio);
}
