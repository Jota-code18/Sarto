import { lerLeituras } from "@/lib/banco";
import { hojeNoBrasil, maisDias } from "@/lib/datas";
import { cadastroDoPedido, recusa, semGuardar } from "../lancamento";
import { quemPede } from "../../quem";

export const dynamic = "force-dynamic";

/** As leituras diárias dos últimos 90 dias. A conta do ritmo é da tela, que tem a situação de agora */
export async function GET(req: Request) {
  const e = await cadastroDoPedido(req, await quemPede());
  if (e instanceof Response) return e;
  try {
    return Response.json({ leituras: await lerLeituras(e.id, maisDias(hojeNoBrasil(), -90)) }, { headers: semGuardar });
  } catch {
    return recusa(502, "Não consegui ler o histórico de vendas");
  }
}
