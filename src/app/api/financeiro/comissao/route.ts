import { lerComissoes } from "@/lib/banco";
import { type Comissoes, comissoesLancadas } from "@/lib/fin/comissao";
import { quemPede, semPermissao } from "../../quem";
import { ok, quemE, recusa } from "../quem";

export const dynamic = "force-dynamic";

/** As comissões dos lançamentos que já estão no financeiro, por reserva: o que entrou, o que falta e os repasses */
export async function GET() {
  const q = quemE(await quemPede());
  if (q instanceof Response) return q;
  if (!q.vendeLancamento) return semPermissao();
  try {
    const corpo: Comissoes = { reservas: comissoesLancadas(await lerComissoes()), podeCancelar: q.aprova("vendas") };
    return ok(corpo);
  } catch {
    return recusa(502, "Não consegui ler as comissões");
  }
}
