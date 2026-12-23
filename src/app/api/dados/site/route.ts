import { enderecoDaFonte } from "@/lib/espelho";
import { lerJsonDoSite } from "@/lib/leituraSite";
import { enderecoDaTabela, lerSite } from "@/lib/siteLancamento";
import { cadastroDoPedido, recusa, semGuardar } from "../lancamento";
import { quemPede } from "../../quem";
import { lerTour } from "./tour";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * A tabela, as vagas, as plantas e as condições que a incorporadora publica no tour dela. O endereço é o do
 * cadastro gravado no banco; o da tabela vem do próprio tour e só vale no mesmo site. Não grava nada: quem troca a
 * tabela é a pessoa, na tela, depois de ver o que mudou.
 */
export async function GET(req: Request) {
  const e = await cadastroDoPedido(req, await quemPede());
  if (e instanceof Response) return e;
  const fonte = enderecoDaFonte(e.fonteTour);
  if (!fonte) return recusa(400, "O empreendimento não tem endereço do tour válido.");
  try {
    const tour = await lerTour(fonte);
    const daTabela = enderecoDaTabela(tour, fonte);
    const site = lerSite(tour, daTabela ? await lerJsonDoSite(daTabela, 3_000_000) : undefined, fonte, new Date().toISOString());
    if (!site) return recusa(502, "O endereço não devolveu o tour. Confira o endereço no cadastro.");
    return Response.json(site, { headers: semGuardar });
  } catch {
    return recusa(502, "O site da incorporadora não respondeu. Tento de novo em alguns minutos.");
  }
}
