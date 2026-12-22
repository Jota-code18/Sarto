import { bancoLigado } from "@/lib/banco";
import { areasVisiveis, podeAprovar } from "@/lib/fin/acesso";
import type { Acesso } from "@/lib/fin/painel";
import { AREAS, type Area } from "@/lib/fin/tipos";
import { naoEntrou, type Pedido, pode, semPermissao } from "../quem";

/** O que as rotas do financeiro novo respondem e quem pode o quê nelas; a área sai da conta da pessoa, no servidor */

const SEM_CACHE = { "Cache-Control": "no-store" };
export const recusa = (status: number, erro: string) => Response.json({ erro }, { status, headers: SEM_CACHE });
export const ok = (corpo: unknown) => Response.json(corpo, { headers: SEM_CACHE });

export interface Quem {
  nome: string;
  acesso: Acesso;
  aprova: (a: Area) => boolean;
  /** cuida das vendas e das reservas dos lançamentos: vê e lança a comissão delas */
  vendeLancamento: boolean;
}

export function quemE(p: Pedido | null): Quem | Response {
  if (!bancoLigado()) return recusa(503, "O banco da Sarto não está ligado");
  if (!p) return naoEntrou();
  if (p.login && p.eu.trocarSenha) return semPermissao();
  const { perfil, acessos } = p.quem;
  const areas = areasVisiveis(perfil, acessos);
  if (!areas.length) return semPermissao();
  return {
    nome: p.login ? p.eu.nome : "Painel",
    acesso: { areas, veTudo: areas.length === AREAS.length, aprova: areas.filter((a) => podeAprovar(perfil, acessos, a)) },
    aprova: (a) => podeAprovar(perfil, acessos, a),
    vendeLancamento: areas.includes("vendas") && pode(p, "reservas", true),
  };
}
