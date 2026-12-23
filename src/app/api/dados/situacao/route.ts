import { enderecoDaFonte, lerSituacao, type SituacaoAoVivo } from "@/lib/espelho";
import { lerJsonDoSite } from "@/lib/leituraSite";
import { cadastroDoPedido, recusa, semGuardar } from "../lancamento";
import { quemPede } from "../../quem";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

/**
 * Situação das unidades de um lançamento, lida do site da incorporadora. O endereço lido é só o que
 * está gravado no cadastro do empreendimento (quem grava é o comercial), nunca um que venha no pedido.
 * A resposta fica guardada 1 minuto: o site é o mesmo para todos.
 */
const GUARDA = 60_000;
const guardadas = new Map<string, { ate: number; dados: SituacaoAoVivo }>();

export async function GET(req: Request) {
  const e = await cadastroDoPedido(req, await quemPede());
  if (e instanceof Response) return e;
  const fonte = enderecoDaFonte(e.fonteSituacao);
  if (!fonte) return recusa(400, "O empreendimento não tem endereço da situação válido.");

  const guardada = guardadas.get(fonte);
  if (guardada && guardada.ate > Date.now()) return Response.json(guardada.dados, { headers: semGuardar });
  try {
    const dados = lerSituacao(await lerJsonDoSite(fonte), new Date().toISOString());
    if (!dados) return recusa(502, "O endereço não devolveu a situação das unidades. Confira o endereço no cadastro.");
    if (guardadas.size > 50) guardadas.clear();
    guardadas.set(fonte, { ate: Date.now() + GUARDA, dados });
    return Response.json(dados, { headers: semGuardar });
  } catch {
    return recusa(502, "O site da incorporadora não respondeu. Tento de novo em alguns minutos.");
  }
}
