import { gravarTitulos, lerComissoes, lerRegistros } from "@/lib/banco";
import type { Dia } from "@/lib/datas";
import { comissaoDa, impedeComissao, regraDa, titulosDaComissao, type VendaLancada } from "@/lib/fin/comissao";
import type { Titulo } from "@/lib/fin/tipos";
import type { Corretor, Empreendimento, ReservaLancamento } from "@/lib/tipos";

const ID = /^[A-Za-z0-9_-]{1,60}$/;

async function lerUm<T>(colecao: string, id: string | undefined): Promise<T | null> {
  if (!id || !ID.test(id)) return null;
  const [r] = await lerRegistros(`&colecao=eq.${colecao}&id=eq.${encodeURIComponent(id)}`);
  return (r?.dados as T) ?? null;
}

/** A reserva, o empreendimento e o corretor como estão no banco: nada disso vem do navegador */
async function lerVenda(reservaId: string): Promise<VendaLancada | null> {
  const reserva = await lerUm<ReservaLancamento>("reservas", reservaId);
  if (!reserva) return null;
  const [empreendimento, corretor] = await Promise.all([lerUm<Empreendimento>("empreendimentos", reserva.empreendimento), lerUm<Corretor>("corretores", reserva.corretorId)]);
  return empreendimento && { reserva, empreendimento, corretor: corretor && { id: corretor.id, nome: corretor.nome } };
}

/** Lança a comissão da venda: os títulos a receber e os repasses entram juntos ou não entram */
export async function lancarComissao(
  reservaId: string,
  vezes: number,
  primeiro: Dia,
  titulos: Titulo[],
  por: string,
): Promise<{ status: number; erro: string } | { texto: string; total: number }> {
  const v = await lerVenda(reservaId);
  if (!v) return { status: 404, erro: "Reserva não encontrada" };
  const impede = impedeComissao(v, titulos);
  if (impede || !v.corretor) return { status: 409, erro: impede ?? "Escolha o corretor da venda na ficha e salve a reserva." };
  try {
    await gravarTitulos(titulosDaComissao({ ...v, corretor: v.corretor }, vezes, primeiro, titulos), por);
  } catch (e) {
    // dois envios juntos: o banco só aceitou o primeiro, e a resposta certa é a de quem chegou depois
    const agora = impedeComissao(v, await lerComissoes());
    if (agora) return { status: 409, erro: agora };
    throw e;
  }
  return { texto: `unidade ${v.reserva.unidade}, ${v.empreendimento.nome}`, total: comissaoDa(v.reserva, regraDa(v.empreendimento)).total };
}
