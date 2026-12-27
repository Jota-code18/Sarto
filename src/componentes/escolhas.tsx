"use client";
import { type ReactNode, useId } from "react";
import { cx } from "./ui";

export interface Opcao {
  id: string;
  nome: string;
  detalhe?: string;
  marcada: boolean;
  /** por que não dá para tirar: já tem arquivo, já foi solicitada */
  travada?: string;
}

/**
 * Os grupos lado a lado, em quantas colunas couberem: no computador a escolha inteira fica à vista, sem
 * rolar. No celular é uma coluna só, com a linha na altura do dedo.
 */
export function ColunasDeEscolha({ grupos, children }: { grupos: number; children: ReactNode }) {
  return (
    <div className="@container">
      <div className={cx("gap-x-7 *:mb-4 *:break-inside-avoid", grupos > 1 && "@xl:columns-2", grupos > 2 && "@3xl:columns-3 @min-[62rem]:columns-4")}>{children}</div>
    </div>
  );
}

/** O fim da escolha fica preso embaixo: dá para concluir de qualquer ponto da lista */
export function BarraDaEscolha({ children }: { children: ReactNode }) {
  return (
    <div className="sticky -bottom-6 z-10 -mx-5 -mb-6 mt-2 flex flex-wrap items-center gap-2 border-t border-linha bg-papel px-5 pt-3 shadow-[0_2px_0_var(--color-papel)] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-7 sm:px-7">
      {children}
    </div>
  );
}

/** Um grupo de caixas para marcar o que entra: os documentos do inquilino, as certidões do fiador */
export function GrupoDeEscolha({
  titulo,
  sub,
  opcoes,
  sobra,
  onMuda,
}: {
  titulo: string;
  sub?: string;
  opcoes: Opcao[];
  /** sobra largura: mostra o detalhe de cada linha e, sozinho na tela, reparte a lista em colunas */
  sobra?: "detalhe" | "colunas";
  onMuda: (ids: string[], sim: boolean) => void;
}) {
  const base = useId();
  const livres = opcoes.filter((o) => !o.travada);
  const todas = livres.every((o) => o.marcada);
  return (
    <fieldset className="relative min-w-0">
      {/* flutuante, a legenda entra no fluxo e o botão ao lado se alinha a ela */}
      <legend className="float-left flex min-h-8 w-full flex-wrap content-center items-baseline gap-x-2 pr-28 pointer-coarse:min-h-11">
        <span className="text-[13px] font-semibold uppercase tracking-wide">{titulo}</span>
        <span className="text-[12px] text-cinza">
          {sub && `${sub}. `}
          <span className="tabular-nums">
            {opcoes.filter((o) => o.marcada).length} de {opcoes.length}
          </span>
        </span>
      </legend>
      {livres.length > 1 && (
        <button
          type="button"
          aria-label={`${todas ? "Desmarcar todos" : "Marcar todos"}: ${titulo}`}
          className="absolute right-0 top-0 min-h-8 text-[12px] text-cinza underline underline-offset-4 hover:text-tinta pointer-coarse:min-h-11"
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
      <ul
        className={cx(
          "clear-both border-t border-linha pt-1 pointer-coarse:divide-y pointer-coarse:divide-linha pointer-coarse:pt-0",
          sobra === "colunas" && "gap-x-7 *:break-inside-avoid @xl:columns-2 @3xl:columns-3",
        )}
      >
        {opcoes.map((o) => (
          <li key={o.id}>
            <label
              title={o.detalhe}
              className={cx(
                "-mx-1.5 flex min-h-7 items-start gap-2.5 rounded-md px-1.5 py-1 text-[13px] leading-snug pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:py-2",
                o.travada ? "text-cinza" : "cursor-pointer hover:bg-linho",
              )}
            >
              <input
                type="checkbox"
                className="mt-px size-4 shrink-0 accent-carvao pointer-coarse:size-[18px]"
                checked={o.marcada}
                disabled={!!o.travada}
                aria-describedby={o.travada || o.detalhe ? `${base}-${o.id}` : undefined}
                onChange={(e) => onMuda([o.id], e.target.checked)}
              />
              <span className="min-w-0 flex-1">
                {o.nome}
                {o.travada ? (
                  <span id={`${base}-${o.id}`} className="block text-[12px]">
                    {o.travada}
                  </span>
                ) : (
                  o.detalhe && (
                    // com as colunas lado a lado, o órgão fica na dica do cursor para a lista caber na tela
                    <span id={`${base}-${o.id}`} className={cx("block text-[12px] text-cinza", !sobra && "@xl:sr-only")}>
                      {o.detalhe}
                    </span>
                  )
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
