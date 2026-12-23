"use client";
import type { ReactNode } from "react";
import { Botao } from "@/componentes/ui";

/** Marca a lista inteira de uma vez */
export function Marcar({ todos, marcados, onMuda, nome }: { todos: string[]; marcados: string[]; onMuda: (ids: string[]) => void; nome: string }) {
  const n = todos.filter((id) => marcados.includes(id)).length;
  return (
    <label className="mb-1 inline-flex min-h-11 cursor-pointer items-center gap-3 pr-3 text-[13px] md:pl-3">
      <input
        type="checkbox"
        className="size-4"
        checked={n > 0 && n === todos.length}
        ref={(el) => {
          if (el) el.indeterminate = n > 0 && n < todos.length;
        }}
        onChange={() => onMuda(n === todos.length ? [] : todos)}
      />
      Marcar todos os {nome} da lista
    </label>
  );
}

/** O que fazer com os marcados: fica à mão enquanto a lista rola */
export function Barra({ n, texto, onLimpa, children }: { n: number; texto: string; onLimpa: () => void; children: ReactNode }) {
  if (!n) return null;
  return (
    <section
      aria-label="Ações com os marcados"
      className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 mt-4 flex flex-wrap items-center gap-2 rounded-[var(--radius-cartao)] bg-giz px-4 py-3 shadow-[var(--shadow-flutua)] lg:bottom-3"
    >
      <span className="mr-auto text-[13px] font-medium tabular-nums" role="status">
        {texto}
      </span>
      {children}
      <Botao pequeno tom="texto" onClick={onLimpa}>
        Desmarcar
      </Botao>
    </section>
  );
}
