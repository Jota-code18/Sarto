"use client";
import { Bookmark, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Botao, cx } from "@/componentes/ui";
import { chaveFiltros, type FiltroSalvo, lerFiltros, mesmoFiltro } from "@/lib/filtros";

/**
 * Filtros que a pessoa usa sempre, guardados neste aparelho: um toque aplica. `atual` é o que está na tela e
 * `vazio` o filtro sem nada escolhido, que não vale a pena salvar.
 */
export function FiltrosSalvos<T extends Record<string, string>>({ lista, atual, vazio, onAplicar }: { lista: string; atual: T; vazio: T; onAplicar: (f: T) => void }) {
  const [salvos, setSalvos] = useState<FiltroSalvo[]>([]);
  const [nome, setNome] = useState<string | null>(null);
  useEffect(() => setSalvos(lerFiltros(localStorage, lista)), [lista]);
  const guardar = (n: FiltroSalvo[]) => {
    setSalvos(n);
    try {
      localStorage.setItem(chaveFiltros(lista), JSON.stringify(n));
    } catch {
      // aparelho sem espaço: vale só até fechar a tela
    }
  };
  const novo = !mesmoFiltro(atual, vazio) && !salvos.some((s) => mesmoFiltro(s.filtro, atual));
  if (!salvos.length && !novo) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {salvos.map((s) => {
        const ligado = mesmoFiltro(s.filtro, atual);
        return (
          <span key={s.nome} className={cx("inline-flex items-center rounded-full text-[13px]", ligado ? "bg-carvao text-papel" : "bg-linho")}>
            <button type="button" className="toque pl-4 pr-1" aria-pressed={ligado} onClick={() => onAplicar(ligado ? vazio : { ...vazio, ...(s.filtro as T) })}>
              {s.nome}
            </button>
            <button
              type="button"
              className="toque inline-flex min-w-9 items-center justify-center pr-1"
              aria-label={`Apagar o filtro ${s.nome}`}
              onClick={() => guardar(salvos.filter((x) => x.nome !== s.nome))}
            >
              <X aria-hidden className="size-3.5" />
            </button>
          </span>
        );
      })}
      {novo && nome === null && (
        <Botao pequeno tom="texto" icone={Bookmark} onClick={() => setNome("")}>
          Salvar este filtro
        </Botao>
      )}
      {novo && nome !== null && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const n = nome.trim();
            if (!n) return;
            guardar([...salvos.filter((x) => x.nome !== n), { nome: n, filtro: atual }]);
            setNome(null);
          }}
        >
          <input
            // biome-ignore lint/a11y/noAutofocus: a pessoa acabou de pedir para dar o nome
            autoFocus
            className="campo w-44"
            aria-label="Nome do filtro"
            placeholder="Nome do filtro"
            maxLength={30}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
          <Botao pequeno type="submit" falta={!nome.trim() && "Dê um nome ao filtro."}>
            Salvar
          </Botao>
          <Botao pequeno tom="texto" onClick={() => setNome(null)}>
            Cancelar
          </Botao>
        </form>
      )}
    </div>
  );
}
