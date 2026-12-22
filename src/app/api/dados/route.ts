import { bancoLigado, gravar, lerAtividades, lerMudancas, lerRegistros, registrarAtividades } from "@/lib/banco";
import { liberaSemRevisao } from "@/lib/juridico";
import { mesmaOrigem } from "@/lib/protecao";
import { pode as podeAgir } from "@/lib/regras";
import { lerDesde, type Op, separarPermitidas, validarPacote } from "@/lib/sincronia";
import type { Minuta } from "@/lib/tipos";
import { naoEntrou, type Pedido, pode, quemPede, semPermissao } from "../quem";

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
  const p = await quemPede();
  if (!p) return naoEntrou();
  const marca = new Date(Date.now() - MARGEM).toISOString();
  const desde = lerDesde(new URL(req.url).searchParams.get("desde"));
  // cada pessoa recebe só as coleções que o perfil e os acessos dela leem
  const ve = <T extends { colecao: string }>(l: T[]) => l.filter((r) => pode(p, r.colecao, false));
  try {
    if (desde) {
      const m = await lerMudancas(desde);
      return Response.json({ ligado: true, parcial: true, ...m, registros: ve(m.registros), removidos: ve(m.removidos), marca });
    }
    const [registros, atividades] = await Promise.all([lerRegistros(), lerAtividades()]);
    return Response.json({ ligado: true, registros: ve(registros), atividades, marca });
  } catch {
    return recusa(502, "Não consegui ler o banco");
  }
}

/**
 * Minuta liberada é a que o jurídico revisou, e é ela que vai para assinatura. De outro perfil, a mudança
 * que libera (ou mexe no que já foi revisado) não entra.
 */
async function liberacoesIndevidas(p: Pedido, ops: Op[]): Promise<Set<string>> {
  if (podeAgir(p.quem.perfil, "minuta") || p.quem.perfil === "socios") return new Set();
  const liberadas = ops.flatMap((o) => (o.colecao === "minutas" && o.op === "salvar" && o.dados.status === "liberada" ? [o.dados as unknown as Minuta] : []));
  if (!liberadas.length) return new Set();
  const ids = encodeURIComponent(`(${liberadas.map((m) => `"${m.id}"`).join(",")})`);
  const guardadas = new Map((await lerRegistros(`&colecao=eq.minutas&id=in.${ids}`)).map((r) => [r.id, r.dados as Minuta]));
  return new Set(liberadas.filter((m) => liberaSemRevisao(m, guardadas.get(m.id))).map((m) => m.id));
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
  const quem = await quemPede();
  if (!quem) return naoEntrou();
  // primeiro acesso sem trocar a senha: nada passa
  if (quem.login && quem.eu.trocarSenha) return semPermissao();
  // grava o que o perfil pode e recusa o resto: um item sem permissão não trava as outras mudanças
  const { vao, recusadas } = separarPermitidas(p.ops, (c) => pode(quem, c, true));
  // com login, o nome vem da sessão; o que o navegador mandar não conta
  const nome = quem.login ? quem.eu.nome : p.quem;
  let indevidas = new Set<string>();
  try {
    indevidas = await liberacoesIndevidas(quem, vao);
    const entram = vao.filter((o) => !(o.colecao === "minutas" && indevidas.has(o.id)));
    if (entram.length) await gravar(entram, nome);
    await registrarAtividades(p.atividades, nome);
  } catch {
    return recusa(502, "Não consegui gravar no banco");
  }
  return Response.json({ ok: true, recusadas: recusadas.length + indevidas.size });
}
