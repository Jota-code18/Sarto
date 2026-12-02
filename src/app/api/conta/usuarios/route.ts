import { bancoLigado } from "@/lib/banco";
import { lerContasNovas, lerMudanca, podeMexer } from "@/lib/contas";
import { mesmaOrigem } from "@/lib/protecao";
import { buscarConta, criarConta, listarContas, mudarConta } from "@/lib/sessao";
import { naoEntrou, type Pedido, quemPede, semPermissao } from "../../quem";

export const dynamic = "force-dynamic";
const recusa = (status: number, erro: string) => Response.json({ erro }, { status });

/** Sócios e administrativo; sem login ligado, quem abre o painel cria as primeiras contas */
const eu = (p: Pedido) => (p.login ? { id: p.eu.id, perfil: p.eu.perfil } : { perfil: p.quem.perfil });
const liberado = (p: Pedido) => !(p.login && p.eu.trocarSenha) && podeMexer(eu(p), { perfis: [] }, false);

async function json(req: Request) {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export async function GET() {
  if (!bancoLigado()) return recusa(503, "O banco da Sarto não está ligado");
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!liberado(p)) return semPermissao();
  try {
    const contas = await listarContas();
    return Response.json({ login: p.login, contas });
  } catch {
    return recusa(502, "Não consegui ler as contas");
  }
}

/** Cria uma conta ou várias de uma vez, com a senha inicial digitada na tela. A pessoa troca no primeiro acesso. */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  if (!bancoLigado()) return recusa(503, "O banco da Sarto não está ligado");
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!liberado(p)) return semPermissao();
  const pedido = lerContasNovas(await json(req));
  if ("erro" in pedido) return recusa(400, pedido.erro);
  if (pedido.contas.some((c) => !podeMexer(eu(p), { perfis: [c.perfil] }, true))) return semPermissao();
  const feitas: string[] = [];
  const repetidas: string[] = [];
  for (const c of pedido.contas) {
    const r = await criarConta({ ...c, senha: pedido.senha }).catch(() => "erro" as const);
    if (r === "ok") feitas.push(c.email);
    else if (r === "repetido") repetidas.push(c.email);
    else return Response.json({ erro: "Não consegui criar todas as contas", feitas, repetidas }, { status: 502 });
  }
  return Response.json({ feitas, repetidas });
}

/** Muda nome, telefone, perfil, acessos, situação ou senha de uma conta */
export async function PATCH(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  if (!bancoLigado()) return recusa(503, "O banco da Sarto não está ligado");
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!liberado(p)) return semPermissao();
  const m = lerMudanca(await json(req));
  if (!m) return recusa(400, "Pedido inválido");
  const atual = await buscarConta(m.id).catch(() => null);
  if (!atual) return recusa(404, "Conta não encontrada");
  const mudaPermissao =
    (m.perfil !== undefined && m.perfil !== atual.perfil) ||
    (m.acessos !== undefined && m.acessos.join() !== (atual.acessos ?? []).join()) ||
    (m.ativo !== undefined && m.ativo !== atual.ativo);
  if (!podeMexer(eu(p), { id: m.id, perfis: [atual.perfil, m.perfil] }, mudaPermissao)) return semPermissao();
  const { id, ...mudanca } = m;
  try {
    await mudarConta(id, mudanca);
  } catch {
    return recusa(502, "Não consegui salvar a conta");
  }
  return Response.json({ ok: true });
}
