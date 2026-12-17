/**
 * Onde o navegador guarda a cópia do painel. Antes era o localStorage, que cabe uns 5 MB por site e
 * grava parando a tela: com 4 mil anúncios da varredura a cópia passou de 3 MB e cada clique regravava
 * tudo. Agora vai para o IndexedDB, sem esse limite e sem parar a tela. A cópia antiga no
 * localStorage é lida uma vez, passa para o IndexedDB e sai de lá, liberando o espaço para a fila.
 *
 * O IndexedDB grava depois: se a página recarrega logo após uma mudança (window.location, fechar a
 * aba), a última pode não ter chegado lá. Por isso, ao esconder ou sair da página, o que falta vai na
 * hora para o localStorage com a hora da mudança, e a abertura seguinte fica com a cópia mais nova.
 */
export interface Loja {
  ler: (chave: string) => Promise<unknown>;
  gravar: (chave: string, valor: unknown) => Promise<void>;
  apagar: (chave: string) => Promise<void>;
}
type Antigo = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface Copia<T> {
  getItem: (chave: string) => Promise<T | null>;
  setItem: (chave: string, valor: T) => Promise<void>;
  removeItem: (chave: string) => Promise<void>;
  /** grava já, sem esperar, o que ainda não chegou ao IndexedDB: para quando a página vai sumir */
  salvarAgora: () => void;
}

/** No IndexedDB e na gravação de emergência, o valor vai com a hora da mudança */
interface Datado<T> {
  em: number;
  valor: T;
}
const MARCA = "__copia";
const datado = <T>(x: unknown): Datado<T> | null => (typeof x === "object" && x !== null && typeof (x as Datado<T>).em === "number" && "valor" in x ? (x as Datado<T>) : null);

/** O localStorage tem a cópia antiga (sem hora, a mais velha de todas) ou a de emergência (com hora) */
function lerAntigo<T>(texto: string | null | undefined): Datado<T> | null {
  if (!texto) return null;
  try {
    const x = JSON.parse(texto) as unknown;
    if (typeof x === "object" && x !== null && MARCA in x) return datado<T>((x as Record<string, unknown>)[MARCA]);
    return { em: 0, valor: x as T };
  } catch {
    return null;
  }
}

/**
 * Sem IndexedDB (loja devolve null), tudo segue no localStorage como antes.
 * As gravações vão uma de cada vez; se chegam várias enquanto uma grava, só a última vale.
 */
export function copiaLocal<T>(
  loja: () => Loja | null,
  antigo: () => Antigo | null,
  aviso: { semEspaco: () => void; gravou?: () => void },
  relogio: () => number = Date.now,
): Copia<T> {
  let proxima: { chave: string; d: Datado<T> } | null = null;
  /** a mudança mais nova que ainda não está confirmada no IndexedDB */
  let pendente: { chave: string; d: Datado<T> } | null = null;
  let gravando: Promise<void> | null = null;
  let ultimaHora = 0;
  // duas mudanças no mesmo milissegundo ainda ficam em ordem
  const hora = () => (ultimaHora = Math.max(relogio(), ultimaHora + 1));

  async function gravarUma(chave: string, d: Datado<T>) {
    const l = loja();
    try {
      if (l) {
        await l.gravar(chave, d);
        // a cópia do localStorage sai, a não ser que seja uma de emergência mais nova que esta
        const a = antigo();
        if ((lerAntigo<T>(a?.getItem(chave))?.em ?? 0) <= d.em) a?.removeItem(chave);
      } else antigo()?.setItem(chave, JSON.stringify(d.valor));
      if (pendente?.d === d) pendente = null;
      aviso.gravou?.();
    } catch {
      aviso.semEspaco();
    }
  }

  return {
    async getItem(chave) {
      // a mudança desta aba que ainda está gravando vale mais que o que está no disco
      while (gravando) await gravando;
      const l = loja();
      const a = antigo();
      let doIdb: Datado<T> | null = null;
      if (l) {
        try {
          const v = await l.ler(chave);
          // a primeira versão desta cópia guardou o valor sem hora
          doIdb = v === undefined || v === null ? null : (datado<T>(v) ?? { em: 0, valor: v as T });
        } catch {
          // IndexedDB indisponível: tenta o localStorage
        }
      }
      const doAntigo = lerAntigo<T>(a?.getItem(chave));
      if (doIdb && (!doAntigo || doAntigo.em <= doIdb.em || doAntigo.em === 0)) {
        ultimaHora = Math.max(ultimaHora, doIdb.em);
        return doIdb.valor;
      }
      if (!doAntigo) return null;
      ultimaHora = Math.max(ultimaHora, doAntigo.em);
      // o localStorage é mais novo (gravação de emergência) ou é a cópia antiga: passa para o IndexedDB
      if (l) {
        try {
          await l.gravar(chave, { em: doAntigo.em, valor: doAntigo.valor });
          a?.removeItem(chave);
        } catch {
          // fica no localStorage até a próxima abertura
        }
      }
      return doAntigo.valor;
    },
    setItem(chave, valor) {
      const d = { em: hora(), valor };
      proxima = { chave, d };
      pendente = { chave, d };
      if (!gravando)
        gravando = (async () => {
          while (proxima) {
            const p = proxima;
            proxima = null;
            await gravarUma(p.chave, p.d);
          }
          gravando = null;
        })();
      return gravando;
    },
    async removeItem(chave) {
      proxima = null;
      pendente = null;
      await gravando;
      try {
        await loja()?.apagar(chave);
      } catch {
        // nada a apagar
      }
      antigo()?.removeItem(chave);
    },
    salvarAgora() {
      if (!pendente || !loja()) return;
      try {
        antigo()?.setItem(pendente.chave, JSON.stringify({ [MARCA]: pendente.d }));
      } catch {
        // sem espaço: fica a gravação do IndexedDB, se der tempo
      }
    },
  };
}
