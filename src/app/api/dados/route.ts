import { bancoLigado, gravar, lerAtividades, lerMudancas, lerRegistros, registrarAtividades } from "@/lib/banco";
import { cookies } from "next/headers";
import { COOKIE_CONFIRMA, seloVale } from "@/lib/confirmacao";
import { agora } from "@/lib/datas";
import { mudouDestino } from "@/lib/donos";
import { liberaSemRevisao } from "@/lib/juridico";
import { colecaoDaLinha, possoMudar } from "@/lib/permissao";
import { mesmaOrigem } from "@/lib/protecao";
import { pode as podeAgir } from "@/lib/regras";
import { lerDesde, type Op, separarPermitidas, validarPacote } from "@/lib/sincronia";
import type { Contrato, Minuta } from "@/lib/tipos";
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
  // cada pessoa recebe só as coleções que o perfil e os acessos dela leem; o texto de um caso de despejo segue o caso
  const ve = <T extends { colecao: string; dados?: unknown }>(l: T[]) => l.filter((r) => pode(p, colecaoDaLinha(r.colecao, r.dados), false));
  // do que foi apagado só vêm coleção e id: quem lê o caso precisa saber que o texto dele saiu
  const saiu = <T extends { colecao: string }>(l: T[]) => l.filter((r) => pode(p, r.colecao, false) || (r.colecao === "minutas" && pode(p, "despejos", false)));
  try {
    if (desde) {
      const m = await lerMudancas(desde);
      return Response.json({ ligado: true, parcial: true, ...m, registros: ve(m.registros), removidos: saiu(m.removidos), marca });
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

/**
 * Quem grava minutas mas não vê despejos (ou o contrário) não troca nem apaga a linha do outro lado, mesmo que o pedido
 * diga que ela é sua: vale o que está guardado.
 */
async function mudaLinhaAlheia(p: Pedido, ops: Op[]): Promise<Set<string>> {
  if (pode(p, "minutas", true) === pode(p, "despejos", true)) return new Set();
  const ids = ops.flatMap((o) => (o.colecao === "minutas" ? [`"${o.id}"`] : []));
  if (!ids.length) return new Set();
  const guardadas = await lerRegistros(`&colecao=eq.minutas&id=in.${encodeURIComponent(`(${ids.join(",")})`)}`);
  return new Set(guardadas.filter((r) => !pode(p, colecaoDaLinha("minutas", r.dados), true)).map((r) => r.id));
}

/**
 * O Pix do repasse é o alvo de quem entra na conta de outra pessoa. Contrato que muda para onde vai o dinheiro só
 * entra com a senha digitada de novo há menos de 10 minutos. O servidor também anota quem mudou e quando.
 */
// contrato que chega sem o bloco do proprietário é contrato sem chave nenhuma, e não um caso à parte
const comDono = (k: Contrato): Contrato => ({ ...k, proprietario: k.proprietario ?? { nome: "", doc: "", tel: "", email: "", pix: "" } });
async function semConfirmacao(p: Pedido, ops: Op[], nome: string): Promise<Set<string>> {
  const contratos = ops.flatMap((o) => (o.colecao === "contratos" && o.op === "salvar" ? [o] : []));
  if (!contratos.length) return new Set();
  const barrados = new Set<string>();
  const confirmou = !p.login || seloVale(p.eu.id, (await cookies()).get(COOKIE_CONFIRMA)?.value ?? "");
  const ids = encodeURIComponent(`(${[...new Set(contratos.map((o) => `"${o.id}"`))].join(",")})`);
  const guardados = new Map((await lerRegistros(`&colecao=eq.contratos&id=in.${ids}`)).map((r) => [r.id, r.dados as Contrato]));
  for (const o of contratos) {
    const antes = guardados.get(o.id);
    if (!mudouDestino(antes && comDono(antes), comDono(o.dados as unknown as Contrato))) {
      // a marca é do servidor: a tela não apaga nem inventa
      if (antes?.pixMudou) o.dados.pixMudou = antes.pixMudou;
      else delete o.dados.pixMudou;
    } else if (confirmou) o.dados.pixMudou = { em: agora(), por: nome };
    else barrados.add(o.id);
  }
  return barrados;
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
  const { vao, recusadas } = separarPermitidas(p.ops, (o) => possoMudar(quem.quem, o));
  // com login, o nome vem da sessão; o que o navegador mandar não conta
  const nome = quem.login ? quem.eu.nome : p.quem;
  let indevidas = new Set<string>();
  let confirmar = new Set<string>();
  try {
    indevidas = new Set([...(await liberacoesIndevidas(quem, vao)), ...(await mudaLinhaAlheia(quem, vao))]);
    confirmar = await semConfirmacao(quem, vao, nome);
    const entram = vao.filter((o) => !(o.colecao === "minutas" && indevidas.has(o.id)) && !(o.colecao === "contratos" && confirmar.has(o.id)));
    if (entram.length) await gravar(entram, nome);
    await registrarAtividades(p.atividades, nome);
  } catch {
    return recusa(502, "Não consegui gravar no banco");
  }
  return Response.json({ ok: true, recusadas: recusadas.length + indevidas.size, ...(confirmar.size ? { confirmar: confirmar.size } : {}) });
}
