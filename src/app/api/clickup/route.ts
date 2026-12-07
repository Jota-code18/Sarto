import { clickupLigado, listasDoClickup, RecusaClickup } from "@/lib/clickup";
import { listasPermitidas } from "@/lib/clickupFerramentas";
import { naoEntrou, pode, quemPede, semPermissao } from "../quem";

export const dynamic = "force-dynamic";

/**
 * A tela de integrações pergunta se o ClickUp está ligado: confere a chave na API e devolve o
 * nome da equipe e as listas em que a IA pode mexer. Nunca devolve a chave nem o erro interno.
 */
export async function GET() {
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!pode(p, "custos", false)) return semPermissao();
  if (!clickupLigado()) return Response.json({ ligado: false });
  try {
    const { equipe, listas } = await listasDoClickup();
    const ok = listasPermitidas(listas, process.env.CLICKUP_LISTAS);
    return Response.json({
      ligado: true,
      conectado: true,
      equipe,
      listas: listas.filter((l) => ok.has(l.id)).map((l) => [l.espaco, l.pasta, l.nome].filter(Boolean).join(" › ")),
      total: listas.length,
    });
  } catch (e) {
    return Response.json({ ligado: true, conectado: false, erro: e instanceof RecusaClickup && e.status === 401 ? "chave recusada pelo ClickUp" : "ClickUp não respondeu" });
  }
}
