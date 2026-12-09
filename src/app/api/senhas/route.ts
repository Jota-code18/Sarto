import { apagarSenha, bancoLigado, criarSenha, listarSenhas, mudarSenha, nomeDaSenha, podeApagarSenhas, registrarAtividades, verSenha } from "@/lib/banco";
import { mesmaOrigem } from "@/lib/protecao";
import { listarContas } from "@/lib/sessao";
import { idValido, lerMudancaSenha, lerSenhaNova } from "@/lib/senhas";
import { naoEntrou, type Pedido, quemPede, semPermissao } from "../quem";

export const dynamic = "force-dynamic";

const LIMITE = 16 * 1024;
const SEM_CACHE = { "Cache-Control": "no-store" };
const recusa = (status: number, erro: string) => Response.json({ erro }, { status, headers: SEM_CACHE });
const ok = (corpo: unknown) => Response.json(corpo, { headers: SEM_CACHE });
const AREA = "Senhas";

/**
 * Banco de senhas: quem tem conta ativa cadastra, vê e muda; só quem está em senhas_quem_apaga
 * apaga (conferido no banco). Precisa do login por pessoa: sem ele, ninguém sabe quem viu o quê.
 * Ver uma senha fica no histórico. Senha nunca vai para log, erro ou Sentry.
 */
type Logado = Extract<Pedido, { login: true }>;
function logado(p: Pedido | null): Logado | Response {
  if (!bancoLigado()) return recusa(503, "O banco da Sarto não está ligado");
  if (!p) return naoEntrou();
  if (!p.login) return recusa(403, "O banco de senhas precisa do login por pessoa");
  if (p.eu.trocarSenha) return semPermissao();
  return p;
}

async function corpo(req: Request): Promise<unknown> {
  const t = await req.text();
  if (t.length > LIMITE) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}
const registrar = (p: Logado, texto: string) => registrarAtividades([{ area: AREA, texto }], p.eu.nome).catch(() => undefined);

/** Nomes de quem tem conta ativa, para sugerir em "de uma pessoa"; sem eles, a tela aceita qualquer nome */
const pessoas = async () =>
  (await listarContas().catch(() => []))
    .filter((c) => c.ativo)
    .map((c) => c.nome)
    .filter(Boolean);

/** Sem ?id: a lista, sem senha. Com ?id: a senha daquela linha, e o histórico anota quem viu. */
export async function GET(req: Request) {
  const p = logado(await quemPede());
  if (p instanceof Response) return p;
  const id = new URL(req.url).searchParams.get("id");
  try {
    if (id === null) {
      const [senhas, podeApagar, nomes] = await Promise.all([listarSenhas(), podeApagarSenhas(p.eu.id), pessoas()]);
      return ok({ senhas, podeApagar, pessoas: nomes });
    }
    if (!idValido(id)) return recusa(400, "Pedido inválido");
    const [senha, nome] = await Promise.all([verSenha(id), nomeDaSenha(id)]);
    if (senha === null || nome === null) return recusa(404, "Senha não encontrada");
    await registrar(p, `viu a senha de ${nome}`);
    return ok({ senha });
  } catch {
    return recusa(502, "Não consegui ler o banco de senhas");
  }
}

export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  const p = logado(await quemPede());
  if (p instanceof Response) return p;
  const n = lerSenhaNova(await corpo(req));
  if ("erro" in n) return recusa(400, n.erro);
  try {
    const { senha, ...d } = n;
    const id = await criarSenha(d, senha, p.eu.nome);
    await registrar(p, `cadastrou a senha de ${n.nome}`);
    return ok({ id });
  } catch {
    return recusa(502, "Não consegui guardar a senha");
  }
}

export async function PATCH(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  const p = logado(await quemPede());
  if (p instanceof Response) return p;
  const m = lerMudancaSenha(await corpo(req));
  if ("erro" in m) return recusa(400, m.erro);
  try {
    const { id, senha, ...d } = m;
    if (!(await mudarSenha(id, d, senha, p.eu.nome))) return recusa(404, "Senha não encontrada");
    await registrar(p, m.senha === null ? `mudou os dados de ${m.nome}` : `trocou a senha de ${m.nome}`);
    return ok({ ok: true });
  } catch {
    return recusa(502, "Não consegui salvar a mudança");
  }
}

export async function DELETE(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  const p = logado(await quemPede());
  if (p instanceof Response) return p;
  const id = new URL(req.url).searchParams.get("id");
  if (!idValido(id)) return recusa(400, "Pedido inválido");
  try {
    const nome = await nomeDaSenha(id);
    // o banco confere de novo quem pode: a tela esconder o botão não protege nada
    if (!(await apagarSenha(id, p.eu.id))) return nome === null ? recusa(404, "Senha não encontrada") : semPermissao();
    await registrar(p, `apagou a senha de ${nome ?? "um item"}`);
    return ok({ ok: true });
  } catch {
    return recusa(502, "Não consegui apagar a senha");
  }
}
