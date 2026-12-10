import { lerRegistro, guardarRegistro } from "@/lib/apify";
import { baixarPagina, paginasDoMes, unlockerLigado } from "@/lib/brightdata";
import { ANUNCIOS_POR_PAGINA_OLX, lerPaginaOlx, mesDoContador, type NegocioOlx, paginasPermitidas, urlPaginaOlx } from "@/lib/olxPagina";
import { mesmaOrigem } from "@/lib/protecao";
import { naoEntrou, pode, quemPede, semPermissao } from "../quem";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Teste da varredura da OLX pelo Web Unlocker da Bright Data. Devolve os anúncios no formato do coletor
 * da Apify; a tela compara com o que já tem e junta se quiser. As páginas do mês são contadas no
 * armazenamento da Apify, para não passar do teto.
 */
const CHAVE = "unlocker";
const LOTE = 5;

async function usadas(): Promise<number> {
  const r = (await lerRegistro(CHAVE)) as { mes?: string; paginas?: number } | null;
  return r?.mes === mesDoContador(new Date()) ? Number(r.paginas) || 0 : 0;
}

export async function GET() {
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!pode(p, "anuncios", true)) return semPermissao();
  if (!unlockerLigado()) return Response.json({ ligado: false });
  try {
    return Response.json({ ligado: true, usadas: await usadas(), teto: paginasDoMes() });
  } catch {
    return Response.json({ erro: "Não consegui ler o contador de páginas" }, { status: 502 });
  }
}

export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return Response.json({ erro: "Pedido recusado" }, { status: 403 });
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!pode(p, "anuncios", true)) return semPermissao();
  if (!unlockerLigado()) return Response.json({ erro: "Bright Data desligada" }, { status: 503 });
  const corpo = (await req.json().catch(() => null)) as { negocio?: unknown; paginas?: unknown } | null;
  const negocio: NegocioOlx | null = corpo?.negocio === "venda" || corpo?.negocio === "aluguel" ? corpo.negocio : null;
  if (!negocio || typeof corpo?.paginas !== "number") return Response.json({ erro: "Pedido inválido" }, { status: 400 });
  try {
    const antes = await usadas();
    const teto = paginasDoMes();
    const cabem = paginasPermitidas(corpo.paginas, antes, teto);
    if (!cabem) return Response.json({ erro: `As ${teto} páginas do mês já foram usadas` }, { status: 429 });
    const itens: object[] = [];
    let lidas = 0;
    let falhas = 0;
    let total = 0;
    let fim = false;
    for (let i = 1; i <= cabem && !fim; i += LOTE) {
      const paginas = Array.from({ length: Math.min(LOTE, cabem - i + 1) }, (_, k) => i + k);
      const r = await Promise.allSettled(paginas.map((n) => baixarPagina(urlPaginaOlx(negocio, n))));
      for (const x of r) {
        const pg = x.status === "fulfilled" ? lerPaginaOlx(x.value, negocio) : null;
        if (x.status === "fulfilled") lidas++;
        if (!pg) {
          falhas++;
          continue;
        }
        total = Math.max(total, pg.total);
        itens.push(...pg.itens);
        if (!pg.itens.length) fim = true;
      }
      if (total && i + LOTE - 1 >= Math.ceil(total / ANUNCIOS_POR_PAGINA_OLX)) fim = true;
    }
    // a Bright Data cobra as páginas que deram certo
    await guardarRegistro(CHAVE, { mes: mesDoContador(new Date()), paginas: antes + lidas });
    return Response.json({ itens, lidas, falhas, total, usadas: antes + lidas, teto });
  } catch {
    return Response.json({ erro: "Falha no teste com a Bright Data" }, { status: 502 });
  }
}
