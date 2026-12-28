"use client";
import { ArrowDown, ArrowUp, Columns3, Plus, Trash2 } from "lucide-react";
import { type CSSProperties, type ReactNode, useState } from "react";
import { usePosso } from "@/componentes/ficha";
import { Botao, Confirmar, cx, Gaveta, Nota, Quadro } from "@/componentes/ui";
import { novoId } from "@/lib/formato";
import { COLUNAS_PADRAO, colunaDoCard, colunasDe, excluirColuna, finalizar, incluirColuna, moverColuna, QUADROS, renomearColuna } from "@/lib/quadro";
import { acao, useSarto } from "@/lib/store";
import type { ColunaQuadro, QuadroId } from "@/lib/tipos";

export function useColunas(quadro: QuadroId): ColunaQuadro[] {
  return colunasDe(
    useSarto((s) => s.dados.quadros),
    quadro,
  );
}

/**
 * Quadro no jeito do Trello. O card vai para qualquer coluna arrastando, pelo seletor dentro do
 * card ou com Alt e as setas, com o foco no card.
 */
export function Kanban<T>({
  quadro,
  itens,
  chave,
  coluna,
  rotulo,
  onMover,
  onVoltar,
  onAbrir,
  children,
}: {
  quadro: QuadroId;
  itens: T[];
  chave: (t: T) => string;
  coluna: (t: T) => string | undefined;
  rotulo: (t: T) => string;
  onMover: (t: T, coluna: string) => void;
  /** Desfazer da mudança de coluna: grava o card como estava antes (sem ele, move de volta) */
  onVoltar?: (t: T) => void;
  onAbrir: (t: T) => void;
  /** o conteúdo do card */
  children: (t: T) => ReactNode;
}) {
  const colunas = useColunas(quadro);
  const [sobre, setSobre] = useState<string | null>(null);
  const [editar, setEditar] = useState(false);
  const podeEditar = usePosso("quadros", true);
  const mover = (t: T, para: string) => {
    const de = colunaDoCard(colunas, coluna(t));
    if (para === de) return;
    onMover(t, para);
    // mudar de coluna é leve e frequente: em vez de perguntar antes, o aviso deixa desfazer
    const nome = colunas.find((c) => c.id === para)?.nome ?? para;
    // o rótulo do card termina com a coluna em que estava ("Ap. 703, Análise"): no aviso, só o nome
    const daColuna = `, ${colunas.find((c) => c.id === de)?.nome ?? ""}`;
    const quem = rotulo(t).endsWith(daColuna) ? rotulo(t).slice(0, -daColuna.length) : rotulo(t);
    acao().avisar(`${quem} foi para ${nome}.`, "ok", () => {
      if (onVoltar) onVoltar(t);
      else onMover(t, de);
      requestAnimationFrame(() => document.getElementById(`card-${chave(t)}`)?.focus());
    });
    // o card muda de coluna e é montado de novo: o foco vai junto
    requestAnimationFrame(() => document.getElementById(`card-${chave(t)}`)?.focus());
  };
  const teclado = (t: T, e: React.KeyboardEvent) => {
    if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    const i = colunas.findIndex((c) => c.id === colunaDoCard(colunas, coluna(t)));
    const para = colunas[i + (e.key === "ArrowRight" ? 1 : -1)];
    if (para) mover(t, para.id);
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-cinza">Arraste o card, escolha a coluna dentro dele ou use Alt e as setas.</p>
        {podeEditar && (
          <Botao pequeno onClick={() => setEditar(true)}>
            <Columns3 size={15} /> Editar colunas
          </Botao>
        )}
      </div>
      <Quadro nome={`Colunas de ${QUADROS[quadro].nome.toLowerCase()}`}>
        <div className="grid grid-cols-1 gap-3 md:[grid-template-columns:repeat(var(--n),minmax(12.5rem,1fr))]" style={{ "--n": colunas.length } as CSSProperties}>
          {colunas.map((col) => {
            const cards = itens.filter((t) => colunaDoCard(colunas, coluna(t)) === col.id);
            return (
              <section
                key={col.id}
                aria-label={col.nome}
                className={cx("rounded-[var(--radius-cartao)] p-1 transition-colors", sobre === col.id && "bg-linha/60")}
                onDragOver={(e) => {
                  e.preventDefault();
                  setSobre(col.id);
                }}
                onDragLeave={() => setSobre((s) => (s === col.id ? null : s))}
                onDrop={(e) => {
                  e.preventDefault();
                  setSobre(null);
                  const t = itens.find((x) => chave(x) === e.dataTransfer.getData("text/plain"));
                  if (t) mover(t, col.id);
                }}
              >
                {/* altura de duas linhas para o traço ficar na mesma altura em todas as colunas */}
                <h2 className="mb-2 flex min-h-[calc(2lh+0.375rem+1px)] items-end gap-1.5 border-b border-carvao pb-1.5 text-[13px] font-semibold" title={col.nome}>
                  <span className="line-clamp-2">{col.nome}</span>
                  {cards.length > 0 && <span className="shrink-0 font-normal text-cinza">{cards.length}</span>}
                </h2>
                <div className="min-h-12 space-y-2">
                  {cards.map((t) => (
                    <button
                      key={chave(t)}
                      id={`card-${chave(t)}`}
                      type="button"
                      draggable
                      aria-label={rotulo(t)}
                      aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", chave(t));
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onKeyDown={(e) => teclado(t, e)}
                      onClick={() => onAbrir(t)}
                      className="block w-full cursor-grab rounded-[var(--radius-cartao)] bg-linho p-3 text-left hover:bg-linha active:cursor-grabbing"
                    >
                      {children(t)}
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </Quadro>
      <EditarColunas quadro={quadro} aberta={editar} onFecha={() => setEditar(false)} contar={(id) => itens.filter((t) => colunaDoCard(colunas, coluna(t)) === id).length} />
    </>
  );
}

/** Seletor de coluna dentro do card: o caminho pelo teclado e pelo celular */
export function SeletorColuna({ quadro, valor, onMuda }: { quadro: QuadroId; valor: string | undefined; onMuda: (coluna: string) => void }) {
  const colunas = useColunas(quadro);
  return (
    <label className="block text-[12px] font-medium">
      Coluna
      <select className="campo mt-1" value={colunaDoCard(colunas, valor)} onChange={(e) => onMuda(e.target.value)}>
        {colunas.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </select>
    </label>
  );
}

/** O fim do card: o botão só aparece na última coluna e só libera com tudo completo */
export function Finalizar({
  quadro,
  coluna,
  falta,
  onFinalizar,
  texto,
}: {
  quadro: QuadroId;
  coluna: string | undefined;
  falta: string[];
  onFinalizar: () => void;
  texto?: string;
}) {
  const colunas = useColunas(quadro);
  const f = finalizar(colunas, coluna, falta);
  const ultima = colunas[colunas.length - 1]?.nome ?? "";
  if (!f.mostra)
    return (
      <p className="text-[13px] text-cinza">
        {QUADROS[quadro].finalizar} fica na coluna {ultima}.{falta.length > 0 && ` Até lá ${falta.length === 1 ? "falta 1 item" : `faltam ${falta.length} itens`}.`}
      </p>
    );
  return (
    <div className="space-y-3 rounded-[var(--radius-cartao)] bg-linho p-4">
      {f.pode ? (
        <p className="text-[13px]">{texto ?? "Tudo completo."}</p>
      ) : (
        <div className="text-[13px]">
          <p className="font-medium">Para finalizar falta:</p>
          <ul className="mt-1 list-disc pl-5">
            {falta.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}
      <Botao tom="cheio" falta={f.pode ? undefined : falta.length ? falta : "O card ainda não chegou à última coluna."} onClick={onFinalizar}>
        {QUADROS[quadro].finalizar}
      </Botao>
    </div>
  );
}

function EditarColunas({ quadro, aberta, onFecha, contar }: { quadro: QuadroId; aberta: boolean; onFecha: () => void; contar: (id: string) => number }) {
  const colunas = useColunas(quadro);
  const { salvar, avisar, registrar } = acao();
  const [nova, setNova] = useState("");
  const [rascunho, setRascunho] = useState<Record<string, string>>({});
  const [apaga, setApaga] = useState<ColunaQuadro | null>(null);
  const gravar = (cs: ColunaQuadro[]) => {
    if (cs === colunas) return false;
    salvar("quadros", { id: quadro, colunas: cs });
    return true;
  };
  const renomear = (c: ColunaQuadro) => {
    const n = rascunho[c.id];
    if (n === undefined || n === c.nome) return;
    if (gravar(renomearColuna(colunas, c.id, n))) registrar(QUADROS[quadro].nome, `renomeou a coluna ${c.nome} para ${n.trim()}`);
    else avisar("Nome vazio ou repetido", "erro");
    setRascunho(({ [c.id]: _, ...r }) => r);
  };
  const primeira = (fora: string) => colunas.find((c) => c.id !== fora)?.nome ?? "";
  return (
    <>
      <Gaveta
        aberta={aberta}
        titulo="Editar colunas"
        sub={QUADROS[quadro].nome}
        onFecha={onFecha}
        rodape={
          <Botao
            tom="texto"
            onClick={() => {
              salvar("quadros", { id: quadro, colunas: COLUNAS_PADRAO[quadro] });
              registrar(QUADROS[quadro].nome, "voltou as colunas ao padrão");
            }}
          >
            Voltar ao padrão
          </Botao>
        }
      >
        <div className="space-y-5">
          <Nota>A última coluna é a de finalizar. Card de coluna excluída vai para a primeira.</Nota>
          <ol className="space-y-2">
            {colunas.map((c, i) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2">
                <input
                  className="campo min-w-0 flex-1 basis-40"
                  aria-label={`Nome da coluna ${i + 1}`}
                  maxLength={40}
                  value={rascunho[c.id] ?? c.nome}
                  onChange={(e) => setRascunho({ ...rascunho, [c.id]: e.target.value })}
                  onBlur={() => renomear(c)}
                  onKeyDown={(e) => e.key === "Enter" && renomear(c)}
                />
                <span className="w-14 text-[12px] tabular-nums text-cinza">{contar(c.id) === 1 ? "1 card" : `${contar(c.id)} cards`}</span>
                <span className="flex gap-1">
                  <Botao pequeno tom="texto" aria-label={`Subir ${c.nome}`} disabled={i === 0} onClick={() => gravar(moverColuna(colunas, c.id, -1))}>
                    <ArrowUp size={15} />
                  </Botao>
                  <Botao pequeno tom="texto" aria-label={`Descer ${c.nome}`} disabled={i === colunas.length - 1} onClick={() => gravar(moverColuna(colunas, c.id, 1))}>
                    <ArrowDown size={15} />
                  </Botao>
                  <Botao pequeno tom="texto" aria-label={`Excluir ${c.nome}`} disabled={colunas.length <= 1} onClick={() => setApaga(c)}>
                    <Trash2 size={15} />
                  </Botao>
                </span>
              </li>
            ))}
          </ol>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (gravar(incluirColuna(colunas, nova, novoId()))) {
                registrar(QUADROS[quadro].nome, `criou a coluna ${nova.trim()}`);
                setNova("");
              } else avisar("Nome vazio ou repetido", "erro");
            }}
          >
            <label className="min-w-0 flex-1 basis-48 text-[12px] font-medium">
              Nova coluna
              <input className="campo mt-1" maxLength={40} value={nova} onChange={(e) => setNova(e.target.value)} />
            </label>
            <Botao type="submit">
              <Plus size={15} /> Incluir coluna
            </Botao>
          </form>
        </div>
      </Gaveta>
      <Confirmar
        aberta={!!apaga}
        titulo={`Excluir a coluna ${apaga?.nome ?? ""}?`}
        texto={
          apaga && contar(apaga.id) > 0
            ? `${contar(apaga.id) === 1 ? "O card dela vai" : `Os ${contar(apaga.id)} cards dela vão`} para ${primeira(apaga.id)}.`
            : "A coluna está vazia."
        }
        sim="Excluir coluna"
        onNao={() => setApaga(null)}
        onSim={() => {
          if (apaga && gravar(excluirColuna(colunas, apaga.id))) registrar(QUADROS[quadro].nome, `excluiu a coluna ${apaga.nome}`);
          setApaga(null);
        }}
      />
    </>
  );
}
