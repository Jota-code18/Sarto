/**
 * Rascunho do que a pessoa está preenchendo numa gaveta. A tela pode sumir a qualquer momento: uma
 * ligação, a bateria, o navegador fechando a aba em segundo plano, sair para copiar um código. O que
 * foi digitado fica neste aparelho até ser salvo ou descartado, por até 7 dias.
 */
const PREFIXO_RASCUNHO = "sarto-rascunho:";
export const VALIDADE_RASCUNHO_MS = 7 * 24 * 60 * 60 * 1000;

type Guarda = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
export interface Rascunho<T> {
  valor: T;
  /** quando foi escrito, em ms */
  em: number;
}

export const chaveRascunho = (tipo: string, id: string) => `${PREFIXO_RASCUNHO}${tipo}:${id}`;

export function guardarRascunho<T>(g: Guarda, chave: string, valor: T, agora: number) {
  try {
    g.setItem(chave, JSON.stringify({ valor, em: agora } satisfies Rascunho<T>));
  } catch {
    // aparelho sem espaço ou em modo privado: segue sem rascunho
  }
}

export function lerRascunho<T>(g: Guarda, chave: string, agora: number): Rascunho<T> | null {
  try {
    const r = JSON.parse(g.getItem(chave) ?? "null") as Rascunho<T> | null;
    if (!r || typeof r.em !== "number" || !("valor" in r)) return null;
    if (agora - r.em > VALIDADE_RASCUNHO_MS) {
      g.removeItem(chave);
      return null;
    }
    return r;
  } catch {
    return null;
  }
}

export function apagarRascunho(g: Guarda, chave: string) {
  try {
    g.removeItem(chave);
  } catch {
    // nada a fazer
  }
}

/** Apaga todos os rascunhos: ao sair deste aparelho, ou só os vencidos */
export function limparRascunhos(g: Guarda, agora?: number) {
  const chaves: string[] = [];
  for (let i = 0; i < g.length; i++) {
    const k = g.key(i);
    if (k?.startsWith(PREFIXO_RASCUNHO)) chaves.push(k);
  }
  for (const k of chaves) {
    if (agora === undefined) g.removeItem(k);
    else lerRascunho(g, k, agora);
  }
}

/** Mesmo conteúdo, sem ligar para a ordem das chaves */
export function mesmoConteudo(a: unknown, b: unknown): boolean {
  const ordenar = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(ordenar)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.entries(v as Record<string, unknown>)
              .filter(([, x]) => x !== undefined)
              .sort(([x], [y]) => x.localeCompare(y))
              .map(([k, x]) => [k, ordenar(x)]),
          )
        : v;
  return JSON.stringify(ordenar(a)) === JSON.stringify(ordenar(b));
}
