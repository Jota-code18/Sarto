/** Filtros de lista guardados no aparelho. Saem junto com os rascunhos quando a pessoa sai da conta. */
export interface FiltroSalvo {
  nome: string;
  filtro: Record<string, string>;
}
const PREFIXO = "sarto-filtro:";
export const chaveFiltros = (lista: string) => `${PREFIXO}${lista}`;

export const mesmoFiltro = (a: Record<string, string>, b: Record<string, string>) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => (a[k] ?? "") === (b[k] ?? ""));

type Guarda = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
/** Só o que tem a forma certa: o aparelho pode ter algo de outra versão */
export function lerFiltros(g: Pick<Guarda, "getItem">, lista: string): FiltroSalvo[] {
  try {
    const l: unknown = JSON.parse(g.getItem(chaveFiltros(lista)) ?? "[]");
    if (!Array.isArray(l)) return [];
    return l.filter(
      (x): x is FiltroSalvo =>
        !!x && typeof x.nome === "string" && !!x.nome && !!x.filtro && typeof x.filtro === "object" && Object.values(x.filtro).every((v) => typeof v === "string"),
    );
  } catch {
    return [];
  }
}

/** Ao sair da conta: a próxima pessoa não vê nomes de clientes que foram para um filtro */
export function limparFiltros(g: Guarda) {
  const chaves = Array.from({ length: g.length }, (_, i) => g.key(i)).filter((k): k is string => !!k?.startsWith(PREFIXO));
  for (const k of chaves) g.removeItem(k);
}
