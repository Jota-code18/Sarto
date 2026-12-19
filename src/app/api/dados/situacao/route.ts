import { bancoLigado, lerRegistros } from "@/lib/banco";
import { enderecoDaFonte, lerSituacao, type SituacaoAoVivo } from "@/lib/espelho";
import { naoEntrou, pode, quemPede, semPermissao } from "../../quem";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

/**
 * Situação das unidades de um lançamento, lida do site da incorporadora. O endereço lido é só o que
 * está gravado no cadastro do empreendimento (quem grava é o comercial), nunca um que venha no pedido.
 * A resposta fica guardada 1 minuto: o site é o mesmo para todos.
 */
const GUARDA = 60_000;
const MAX_BYTES = 1_000_000;
const ID = /^[A-Za-z0-9_.:-]{1,60}$/;
const guardadas = new Map<string, { ate: number; dados: SituacaoAoVivo }>();
const recusa = (status: number, erro: string) => Response.json({ erro }, { status });

export async function GET(req: Request) {
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!pode(p, "empreendimentos", false)) return semPermissao();
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!ID.test(id)) return recusa(400, "Empreendimento inválido");
  if (!bancoLigado()) return recusa(503, "A situação ao vivo precisa do banco ligado.");

  let fonte: string | null;
  try {
    const [r] = await lerRegistros(`&colecao=eq.empreendimentos&id=eq.${encodeURIComponent(id)}`);
    if (!r) return recusa(404, "O empreendimento ainda não chegou ao banco. Tente de novo em alguns segundos.");
    fonte = enderecoDaFonte((r.dados as { fonteSituacao?: string }).fonteSituacao);
  } catch {
    return recusa(502, "Não consegui ler o banco");
  }
  if (!fonte) return recusa(400, "O empreendimento não tem endereço da situação válido.");

  const guardada = guardadas.get(fonte);
  if (guardada && guardada.ate > Date.now()) return Response.json(guardada.dados, { headers: { "Cache-Control": "private, no-store" } });
  try {
    // redirect: "error" — o endereço conferido é o que se lê, sem desvio para outro lugar
    const r = await fetch(fonte, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000), headers: { accept: "application/json" } });
    if (!r.ok || Number(r.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("resposta recusada");
    const texto = await r.text();
    if (texto.length > MAX_BYTES) throw new Error("resposta grande demais");
    const dados = lerSituacao(JSON.parse(texto), new Date().toISOString());
    if (!dados) return recusa(502, "O endereço não devolveu a situação das unidades. Confira o endereço no cadastro.");
    if (guardadas.size > 50) guardadas.clear();
    guardadas.set(fonte, { ate: Date.now() + GUARDA, dados });
    return Response.json(dados, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return recusa(502, "O site da incorporadora não respondeu. Tento de novo em alguns minutos.");
  }
}
