import { origemDoPainel } from "@/app/api/mcp/origem";
import { servidorDeAutorizacao } from "@/lib/sessao";

export const dynamic = "force-dynamic";

/** Por onde a IA descobre onde a pessoa faz login (RFC 9728). Aberto: só diz o endereço do Supabase Auth. */
export function GET(req: Request) {
  const auth = servidorDeAutorizacao();
  if (!auth) return Response.json({ erro: "Login desligado" }, { status: 404 });
  return Response.json({
    resource: `${origemDoPainel(req)}/api/mcp`,
    resource_name: "Painel Sarto",
    authorization_servers: [auth],
    bearer_methods_supported: ["header"],
    scopes_supported: ["email"],
  });
}
