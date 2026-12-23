import { bancoLigado, lerRegistros } from "@/lib/banco";
import type { Empreendimento } from "@/lib/tipos";
import { naoEntrou, pode, type quemPede, semPermissao } from "../quem";

/** O que as rotas dos lançamentos têm em comum: quem pede, o id do pedido e o cadastro como está no banco */
const ID = /^[A-Za-z0-9_.:-]{1,60}$/;
export const recusa = (status: number, erro: string) => Response.json({ erro }, { status });
export const semGuardar = { "Cache-Control": "private, no-store" };

/** "p" vem de quemPede(), chamado em cada rota: a trava de rotas.test.ts confere isso no texto de cada uma */
export async function cadastroDoPedido(req: Request, p: Awaited<ReturnType<typeof quemPede>>): Promise<Empreendimento | Response> {
  if (!p) return naoEntrou();
  if (!pode(p, "empreendimentos", false)) return semPermissao();
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!ID.test(id)) return recusa(400, "Empreendimento inválido");
  if (!bancoLigado()) return recusa(503, "A leitura do site precisa do banco ligado.");
  try {
    const [r] = await lerRegistros(`&colecao=eq.empreendimentos&id=eq.${encodeURIComponent(id)}`);
    if (!r) return recusa(404, "O empreendimento ainda não chegou ao banco. Tente de novo em alguns segundos.");
    return { ...(r.dados as unknown as Empreendimento), id };
  } catch {
    return recusa(502, "Não consegui ler o banco");
  }
}
