/**
 * Onde o navegador guarda a cópia do painel. Antes era o localStorage, que cabe uns 5 MB por site e
 * grava parando a tela: com 4 mil anúncios da varredura a cópia passou de 3 MB e cada clique regravava
 * tudo. Agora vai para o IndexedDB, sem esse limite e sem parar a tela. A cópia antiga no
 * localStorage é lida uma vez, passa para o IndexedDB e sai de lá, liberando o espaço para a fila.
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
}

/**
 * Sem IndexedDB (loja devolve null), tudo segue no localStorage como antes.
 * As gravações vão uma de cada vez; se chegam várias enquanto uma grava, só a última vale.
 */
export function copiaLocal<T>(loja: () => Loja | null, antigo: () => Antigo | null, aviso: { semEspaco: () => void; gravou?: () => void }): Copia<T> {
  let proxima: { chave: string; valor: T } | null = null;
  let gravando: Promise<void> | null = null;

  async function gravarUma(chave: string, valor: T) {
    const l = loja();
    try {
      if (l) {
        await l.gravar(chave, valor);
        // a cópia de antes, se ainda estiver lá, não volta a valer
        antigo()?.removeItem(chave);
      } else antigo()?.setItem(chave, JSON.stringify(valor));
      aviso.gravou?.();
    } catch {
      aviso.semEspaco();
    }
  }

  return {
    async getItem(chave) {
      const l = loja();
      if (l) {
        try {
          const v = await l.ler(chave);
          if (v !== undefined && v !== null) return v as T;
        } catch {
          // IndexedDB indisponível: tenta a cópia de antes
        }
      }
      const a = antigo();
      const texto = a?.getItem(chave);
      if (!texto) return null;
      let v: T;
      try {
        v = JSON.parse(texto) as T;
      } catch {
        return null;
      }
      if (l) {
        try {
          await l.gravar(chave, v);
          a?.removeItem(chave);
        } catch {
          // fica no localStorage até a próxima abertura
        }
      }
      return v;
    },
    setItem(chave, valor) {
      proxima = { chave, valor };
      if (!gravando)
        gravando = (async () => {
          while (proxima) {
            const p = proxima;
            proxima = null;
            await gravarUma(p.chave, p.valor);
          }
          gravando = null;
        })();
      return gravando;
    },
    async removeItem(chave) {
      proxima = null;
      await gravando;
      try {
        await loja()?.apagar(chave);
      } catch {
        // nada a apagar
      }
      antigo()?.removeItem(chave);
    },
  };
}
