/** O endereço por onde a pessoa chegou ao painel: o da IA precisa bater com o que ela digitou */
export function origemDoPainel(req: Request): string {
  const u = new URL(req.url);
  const host = req.headers.get("host") ?? u.host;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? u.protocol.replace(":", "");
  return `${proto === "http" ? "http" : "https"}://${host}`;
}
