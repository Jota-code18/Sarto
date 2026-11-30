import { bancoLigado, gravar, lerAtividades, lerMudancas, lerRegistros, registrarAtividades } from "@/lib/banco";
import { mesmaOrigem } from "@/lib/protecao";
import { lerDesde, validarPacote } from "@/lib/sincronia";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const LIMITE = 4 * 1024 * 1024;
// a próxima leitura começa um pouco antes desta: relógio e gravação em andamento não deixam buraco
const MARGEM = 2 * 60 * 1000;
const recusa = (status: number, erro: string) => Response.json({ erro }, { status });

/**
 * O que está no banco da Sarto, para o painel. A senha do painel (proxy) protege a rota; a chave do
 * banco fica no servidor. Sem banco configurado, o painel segue só no navegador.
 * Com ?desde=, devolve só o que mudou depois da última leitura daquele navegador.
 */
export async function GET(req: Request) {
  if (!bancoLigado()) return Response.json({ ligado: false });
  const marca = new Date(Date.now() - MARGEM).toISOString();
  const desde = lerDesde(new URL(req.url).searchParams.get("desde"));
  try {
    if (desde) return Response.json({ ligado: true, parcial: true, ...(await lerMudancas(desde)), marca });
    const [registros, atividades] = await Promise.all([lerRegistros(), lerAtividades()]);
    return Response.json({ ligado: true, registros, atividades, marca });
  } catch {
    return recusa(502, "Não consegui ler o banco");
  }
}

export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  if (!bancoLigado()) return recusa(503, "Banco desligado");
  const texto = await req.text();
  if (texto.length > LIMITE) return recusa(413, "Mudança grande demais");
  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return recusa(400, "Pedido inválido");
  }
  const p = validarPacote(corpo);
  if (!p) return recusa(400, "Pedido inválido");
  try {
    await gravar(p.ops, p.quem);
    await registrarAtividades(p.atividades, p.quem);
  } catch {
    return recusa(502, "Não consegui gravar no banco");
  }
  return Response.json({ ok: true });
}
