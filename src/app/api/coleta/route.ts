import { mesmaOrigem } from "@/lib/protecao";
import { entregou, iniciar, iniciarAvulsa, iniciarBusca, itens, planoDaSemana, planoPago, rodadas, rodando, tetoDoMes } from "@/lib/apify";
import { buscaDaRodada, lerAvulso } from "@/lib/planoVarredura";
import { lerPedido } from "@/lib/varredura";
import { naoEntrou, pode, quemPede, semPermissao } from "../quem";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Varredura dos portais. A sessão é conferida aqui: o proxy só olha a validade escrita no token, e um
 * token inventado passaria. Lê quem vê os anúncios; dispara quem pode mudá-los (gasta crédito da Apify).
 */
const falta = () => [!process.env.APIFY_TOKEN && "APIFY_TOKEN"].filter(Boolean);
const erro = (e: unknown) => Response.json({ erro: e instanceof Error ? e.message : "Falha na Apify" }, { status: 502 });

export async function GET(req: Request) {
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!pode(p, "anuncios", false)) return semPermissao();
  const f = falta();
  if (f.length) return Response.json({ ligada: false, falta: f });
  try {
    const q = new URL(req.url).searchParams;
    const rs = await rodadas();
    const pedida = q.get("rodada");
    if (pedida) {
      const r = rs.find((x) => x.id === pedida);
      if (!r) return Response.json({ erro: "Varredura não encontrada" }, { status: 404 });
      return Response.json({ itens: await itens(r, Math.min(20000, Math.max(0, Math.trunc(Number(q.get("offset")) || 0)))) });
    }
    const semana = await planoDaSemana(rs);
    // últimos 35 dias, da mais antiga para a mais nova: o painel traz as que ainda não leu
    const prontas = rs.filter((r) => entregou(r) && Date.now() - Date.parse(r.inicio) < 35 * 864e5).reverse();
    const falhou = [...new Set(rs.map((r) => r.ator))].some((c) => {
      const r = rs.find((x) => x.ator === c);
      return !!r && !rodando(r) && !entregou(r);
    });
    return Response.json({
      ligada: true,
      rodando: rs.some(rodando),
      // "pedida": busca feita pela tela; os imóveis novos dela aparecem primeiro
      prontas: prontas.map((r) => {
        // rodada semanal que pediu o portal inteiro: o que não vier dela saiu do ar
        const b = buscaDaRodada(r.busca);
        const limite = semana.limites[r.id];
        const inteira = b && limite && r.status === "SUCCEEDED" ? { portal: b.portal, negocio: b.negocio, limite } : undefined;
        return { id: r.id, inicio: r.inicio, pedida: r.busca.startsWith("pedida"), ...(inteira ? { inteira } : {}) };
      }),
      falhou,
      gasto: semana.gasto,
      paraBuscas: semana.paraBuscas,
      livreNoMes: semana.livreNoMes,
      tamanhos: semana.tamanhos,
      // limite da conta na Apify abaixo do APIFY_TETO_MES: a tela avisa
      ...(semana.limiteConta && semana.limiteConta < tetoDoMes() ? { limiteConta: semana.limiteConta, tetoPedido: tetoDoMes() } : {}),
      semana: {
        orcamento: semana.orcamento,
        rodizio: semana.rodizio,
        inteira: semana.semanaInteira,
        itens: semana.itens.map((i) => ({
          id: i.id,
          nome: i.nome,
          estimado: i.estimado,
          medido: i.medido,
          limite: i.limite,
          custo: i.custo,
          cobertura: i.cobertura,
          ...(i.rodizio ? { rodizio: true } : {}),
        })),
      },
      teto: semana.teto,
      pago: planoPago(),
    });
  } catch (e) {
    return erro(e);
  }
}

export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return Response.json({ erro: "Pedido recusado" }, { status: 403 });
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!pode(p, "anuncios", true)) return semPermissao();
  if (falta().length) return Response.json({ erro: "Varredura desligada" }, { status: 503 });
  try {
    // corpo vazio: a varredura da cidade; com "pedido": a busca com os filtros da tela
    const corpo = await req.json().catch(() => null);
    // "avulsa": a cidade inteira (ou os N mais novos) nos portais e negócios escolhidos
    if (corpo && typeof corpo === "object" && "avulsa" in corpo) {
      const a = lerAvulso((corpo as { avulsa: unknown }).avulsa);
      if (!a) return Response.json({ erro: "Escolha pelo menos um portal e um negócio" }, { status: 400 });
      return Response.json(await iniciarAvulsa(a));
    }
    if (corpo && typeof corpo === "object" && "pedido" in corpo) {
      const p = lerPedido((corpo as { pedido: unknown }).pedido);
      if (!p) return Response.json({ erro: "Filtros inválidos" }, { status: 400 });
      return Response.json(await iniciarBusca(p));
    }
    return Response.json(await iniciar());
  } catch (e) {
    return erro(e);
  }
}
