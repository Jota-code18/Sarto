import type { Perfil } from "../tipos";
import { AREAS, type Area } from "./tipos";

/**
 * Quem vê o quê no financeiro novo. Sócios e administrativo veem tudo; com o acesso "financeiro",
 * a locação vê só a área Locação e o comercial só Vendas. A função fin_areas() da migração 0018 é a
 * mesma regra no banco; o teste em supabase.test.ts confere que as duas batem.
 */
const TUDO: Perfil[] = ["socios", "administrativo"];
const AREA_DO_PERFIL: Partial<Record<Perfil, Area>> = { locacao: "locacao", comercial: "vendas" };

export function areasVisiveis(perfil: Perfil, acessos: string[]): Area[] {
  if (TUDO.includes(perfil)) return AREAS.map((a) => a.id);
  const area = AREA_DO_PERFIL[perfil];
  return area && acessos.includes("financeiro") ? [area] : [];
}

/** Bancos, extrato, transferências e o plano inteiro: só quem vê todas as áreas */
export const veTudo = (perfil: Perfil, acessos: string[]) => areasVisiveis(perfil, acessos).length === AREAS.length;

/**
 * Quem aprova uma conta a pagar da área: sócios, administrativo e a locação na área dela
 * (decisão de 02/12/2026: Pedro, Cris e Verônica). O comercial vê Vendas, mas não aprova.
 */
export const podeAprovar = (perfil: Perfil, acessos: string[], area: Area) => perfil !== "comercial" && areasVisiveis(perfil, acessos).includes(area);
