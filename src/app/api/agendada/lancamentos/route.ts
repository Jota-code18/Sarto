import { bancoLigado, guardarLeitura, lerLeituras, lerRegistros } from "@/lib/banco";
import { hojeNoBrasil } from "@/lib/datas";
import { enderecoDaFonte, lerSituacao } from "@/lib/espelho";
import { lerJsonDoSite } from "@/lib/leituraSite";
import { ocupadasDe } from "@/lib/ritmo";
import type { Empreendimento } from "@/lib/tipos";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Chamada pela Vercel toda noite: guarda uma leitura por dia da situação de cada lançamento com endereço no
 * cadastro, para o ritmo de vendas. Fica fora da senha, mas não devolve nada e lê o site uma vez por dia só:
 * chamada repetida não faz nada.
 */
export async function GET(req: Request) {
  // a Vercel envia o segredo sozinha quando CRON_SECRET existe
  const segredo = process.env.CRON_SECRET;
  if (segredo && req.headers.get("authorization") !== `Bearer ${segredo}`) return new Response(null, { status: 401 });
  if (!bancoLigado()) return new Response(null, { status: 204 });
  try {
    const dia = hojeNoBrasil();
    const cadastros = await lerRegistros("&colecao=eq.empreendimentos");
    const feitas = await Promise.allSettled(
      cadastros.map(async ({ id, dados }) => {
        const fonte = enderecoDaFonte((dados as Partial<Empreendimento>).fonteSituacao);
        if (!fonte || (await lerLeituras(id, dia)).length) return;
        const s = lerSituacao(await lerJsonDoSite(fonte), new Date().toISOString());
        if (!s) throw new Error("situação não reconhecida");
        await guardarLeitura(id, { dia, ocupadas: ocupadasDe(s), vagas: s.vagasOcupadas.length });
      }),
    );
    // um site fora do ar não impede os outros; a Vercel mostra a falha no histórico da rotina
    return new Response(null, { status: feitas.some((f) => f.status === "rejected") ? 502 : 204 });
  } catch {
    return new Response(null, { status: 502 });
  }
}
