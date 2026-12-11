/**
 * A fila de mudanças que ainda não subiram para o banco também fica no aparelho. Se a aba fechar, a
 * bateria acabar ou a sessão vencer antes do envio, a mudança volta na próxima abertura e sobe; antes
 * ela vivia só na memória da aba e se perdia. Reenviar é seguro: gravar e apagar pelo id dão o mesmo
 * resultado se repetidos.
 */
export const CHAVE_FILA = "sarto-fila";

type Guarda = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export interface FilaGuardada<O, A> {
  /** de quem é a fila: outra pessoa neste navegador não herda */
  dono: string | null;
  ops: O[];
  atividades: A[];
}

export function guardarFila<O, A>(g: Guarda, f: FilaGuardada<O, A>) {
  try {
    if (!f.ops.length && !f.atividades.length) g.removeItem(CHAVE_FILA);
    else g.setItem(CHAVE_FILA, JSON.stringify(f));
  } catch {
    // aparelho sem espaço: a fila segue na memória, como antes
  }
}

/** A fila guardada, se for da mesma pessoa; a de outra pessoa é apagada */
export function lerFila<O, A>(g: Guarda, dono: string | null): FilaGuardada<O, A> | null {
  try {
    const f = JSON.parse(g.getItem(CHAVE_FILA) ?? "null") as FilaGuardada<O, A> | null;
    if (!f || !Array.isArray(f.ops) || !Array.isArray(f.atividades)) return null;
    if ((f.dono ?? null) !== (dono ?? null)) {
      g.removeItem(CHAVE_FILA);
      return null;
    }
    return f;
  } catch {
    return null;
  }
}
