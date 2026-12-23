"use client";
import { useId } from "react";
import { cx } from "./ui";

export interface Opcao {
  id: string;
  nome: string;
  detalhe?: string;
  marcada: boolean;
  /** por que não dá para tirar: já tem arquivo, já foi solicitada */
  travada?: string;
}

/** Um grupo de caixas para marcar o que entra: os documentos do inquilino, as certidões do fiador */
export function GrupoDeEscolha({ titulo, sub, opcoes, onMuda }: { titulo: string; sub?: string; opcoes: Opcao[]; onMuda: (ids: string[], sim: boolean) => void }) {
  const base = useId();
  const livres = opcoes.filter((o) => !o.travada);
  const todas = livres.every((o) => o.marcada);
  return (
    <fieldset className="relative min-w-0">
      <legend className="flex min-h-11 w-full flex-col justify-center pr-36">
        <span className="text-[13px] font-semibold uppercase tracking-wide">{titulo}</span>
        <span className="text-[12px] text-cinza">
          {sub && `${sub}. `}
          {opcoes.filter((o) => o.marcada).length} de {opcoes.length}
        </span>
      </legend>
      {livres.length > 1 && (
        <button
          type="button"
          aria-label={`${todas ? "Desmarcar todos" : "Marcar todos"}: ${titulo}`}
          className="absolute right-0 top-0 min-h-11 text-[12px] underline underline-offset-4"
          onClick={() =>
            onMuda(
              livres.map((o) => o.id),
              !todas,
            )
          }
        >
          {todas ? "Desmarcar todos" : "Marcar todos"}
        </button>
      )}
      <ul className="divide-y divide-linha border-y border-linha">
        {opcoes.map((o) => {
          const nota = o.travada ?? o.detalhe;
          return (
            <li key={o.id}>
              <label className={cx("flex min-h-11 items-center gap-3 py-2", o.travada ? "text-cinza" : "cursor-pointer hover:bg-linho")}>
                <input
                  type="checkbox"
                  className="size-[18px] shrink-0 accent-carvao"
                  checked={o.marcada}
                  disabled={!!o.travada}
                  aria-describedby={nota ? `${base}-${o.id}` : undefined}
                  onChange={(e) => onMuda([o.id], e.target.checked)}
                />
                <span className="min-w-0 flex-1">
                  <span className="block">{o.nome}</span>
                  {nota && (
                    <span id={`${base}-${o.id}`} className="block text-[12px] text-cinza">
                      {nota}
                    </span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
