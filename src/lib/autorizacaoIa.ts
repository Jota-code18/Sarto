/** Quais IAs podem se conectar e para onde a pessoa volta depois de entrar. Leve: o proxy também usa. */

/**
 * O registro de aplicativo no Supabase é aberto: qualquer um pode se registrar com o nome "Claude". Por isso
 * o que vale é para onde o código volta, e só estes endereços recebem.
 */
const VOLTAS: Record<string, string> = { "claude.ai": "Claude", "claude.com": "Claude", "chatgpt.com": "ChatGPT" };
const LOCAIS = new Set(["localhost", "127.0.0.1"]);
/** O nome confiável de quem pede, pelo endereço de volta, ou null se não for um dos conhecidos */
export function aplicativoDaVolta(endereco: unknown): string | null {
  if (typeof endereco !== "string" || !URL.canParse(endereco)) return null;
  const u = new URL(endereco);
  if (u.username || u.password) return null;
  if (LOCAIS.has(u.hostname) && u.protocol === "http:") return "um programa neste computador (como o Claude Code)";
  return u.protocol === "https:" && !u.port && Object.hasOwn(VOLTAS, u.hostname) ? VOLTAS[u.hostname] : null;
}
export const AUTORIZACAO = /^[A-Za-z0-9_-]{8,128}$/;
/** Depois de entrar, a pessoa volta só para a autorização, nunca para um endereço livre */
export const voltaDaEntrada = (id: unknown) => (typeof id === "string" && AUTORIZACAO.test(id) ? `/autorizar?authorization_id=${id}` : "/");
