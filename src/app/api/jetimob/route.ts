import { type CorretorJetimob, type ImovelJetimob, lerCorretores, lerImoveis } from "@/lib/jetimob";
import { naoEntrou, pode, quemPede, semPermissao } from "../quem";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Corretores e imóveis do JetImob (issue #62), lidos com a chave do webservice, que fica só aqui no
 * servidor. A resposta fica guardada 10 minutos: o JetImob é lento e às vezes devolve 502.
 */
const base = () => (process.env.JETIMOB_BASE ?? "https://api.jetimob.com").replace(/\/+$/, "");
const GUARDA = 10 * 60_000;
let memoria: { ate: number; dados: { corretores: CorretorJetimob[]; imoveis: ImovelJetimob[]; em: string } } | null = null;

async function buscar(chave: string, caminho: string): Promise<unknown> {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const r = await fetch(`${base()}/webservice/${encodeURIComponent(chave)}/${caminho}`, { cache: "no-store", signal: AbortSignal.timeout(25000) });
    if (r.ok) return r.json();
    if (r.status < 500) break;
  }
  throw new Error("JetImob sem resposta");
}

export async function GET() {
  const p = await quemPede();
  if (!p) return naoEntrou();
  // corretores para quem cuida deles; os imóveis também para quem monta o contrato de locação
  const veCorretores = pode(p, "corretores", false);
  if (!veCorretores && !pode(p, "contratacoes", false) && !pode(p, "funil", false)) return semPermissao();
  const chave = process.env.WEBSERVICE_JETIMOB_KEY;
  if (!chave) return Response.json({ erro: "A chave do JetImob não está configurada" }, { status: 503 });
  if (!memoria || memoria.ate < Date.now()) {
    try {
      const corretores = lerCorretores(await buscar(chave, "corretores"));
      const primeira = lerImoveis(await buscar(chave, "imoveis?v=4&page=1&pageSize=100"));
      const resto = await Promise.all(
        Array.from({ length: primeira.paginas - 1 }, (_, i) => buscar(chave, `imoveis?v=4&page=${i + 2}&pageSize=100`).then((j) => lerImoveis(j).imoveis)),
      );
      memoria = { ate: Date.now() + GUARDA, dados: { corretores, imoveis: [...primeira.imoveis, ...resto.flat()], em: new Date().toISOString() } };
    } catch {
      return Response.json({ erro: "O JetImob não respondeu. Tente de novo em alguns minutos." }, { status: 502 });
    }
  }
  const { corretores, ...resto } = memoria.dados;
  return Response.json({ ...resto, corretores: veCorretores ? corretores : [] }, { headers: { "Cache-Control": "private, no-store" } });
}
