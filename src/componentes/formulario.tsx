"use client";
import { Info } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import { brl, docValido, lerValor, mascaraDoc, mascaraTel, soDigitos } from "@/lib/formato";

const mostrarNumero = (v: number) => (v ? v.toLocaleString("pt-BR", { maximumFractionDigits: 4 }) : "");
import { cx } from "./ui";

export interface CampoDef {
  k: string;
  nome: string;
  tipo?: "texto" | "dinheiro" | "numero" | "data" | "hora" | "datahora" | "opcoes" | "area" | "doc" | "tel" | "email" | "sim";
  opcoes?: { id: string; nome: string }[] | string[];
  /** colunas ocupadas, de 1 a 6 */
  col?: 1 | 2 | 3 | 4 | 6;
  dica?: string;
  obrigatorio?: boolean;
  se?: (v: Record<string, unknown>) => boolean;
  linhas?: number;
  /** texto livre com sugestões (datalist) */
  sugestoes?: string[];
}
export type GrupoDef = {
  grupo: string;
  campos: CampoDef[];
  /** uma frase dizendo o que a seção decide; aparece sob o título */
  descricao?: string;
};

// biome-ignore lint: valores de formulário são dinâmicos
type Qualquer = any;

const lerCaminho = (o: Qualquer, k: string) => k.split(".").reduce((a, p) => a?.[p], o);
function porCaminho<T>(o: T, k: string, v: unknown): T {
  const [p, ...r] = k.split(".");
  const base = (o ?? {}) as Qualquer;
  return { ...base, [p]: r.length ? porCaminho(base[p], r.join("."), v) : v };
}

export function obrigatoriosVazios(campos: CampoDef[], v: unknown) {
  return campos.filter((c) => c.obrigatorio && (!c.se || c.se(v as Record<string, unknown>)) && !lerCaminho(v, c.k)).map((c) => c.nome.toLowerCase());
}

const COL = { 1: "col-span-3 sm:col-span-1", 2: "col-span-3 sm:col-span-2", 3: "col-span-6 sm:col-span-3", 4: "col-span-6 sm:col-span-4", 6: "col-span-6" };

export function Dinheiro({ id, valor, onMuda, className }: { id: string; valor: number; onMuda: (v: number) => void; className?: string }) {
  const [t, setT] = useState(valor ? brl(valor) : "");
  const [foco, setFoco] = useState(false);
  useEffect(() => {
    if (!foco) setT(valor ? brl(valor) : "");
  }, [valor, foco]);
  return (
    <input
      id={id}
      className={cx("campo tabular-nums", className)}
      inputMode="decimal"
      placeholder="R$ 0,00"
      value={t}
      onFocus={() => setFoco(true)}
      onChange={(e) => {
        setT(e.target.value);
        onMuda(lerValor(e.target.value));
      }}
      onBlur={() => {
        setFoco(false);
        setT(valor ? brl(valor) : "");
      }}
    />
  );
}

/**
 * Número com vírgula: o texto fica como a pessoa digitou enquanto o campo está em foco.
 * O input type="number" apagava "8," no meio da digitação e não aceitava 8,5.
 */
export function CampoNumero({
  id,
  valor,
  onMuda,
  onSair,
  className,
  placeholder,
  rotulo,
}: {
  id: string;
  valor: number;
  onMuda: (v: number) => void;
  onSair?: () => void;
  className?: string;
  placeholder?: string;
  rotulo?: string;
}) {
  const [t, setT] = useState(mostrarNumero(valor));
  const [foco, setFoco] = useState(false);
  useEffect(() => {
    if (!foco) setT(mostrarNumero(valor));
  }, [valor, foco]);
  return (
    <input
      id={id}
      className={cx("campo tabular-nums", className)}
      inputMode="decimal"
      aria-label={rotulo}
      placeholder={placeholder}
      value={t}
      onFocus={() => setFoco(true)}
      onChange={(e) => {
        setT(e.target.value);
        onMuda(Math.max(0, lerValor(e.target.value)));
      }}
      onBlur={() => {
        setFoco(false);
        onSair?.();
      }}
    />
  );
}

function Campo({ def, valor, onMuda }: { def: CampoDef; valor: Qualquer; onMuda: (v: unknown) => void }) {
  const id = useId();
  const t = def.tipo ?? "texto";
  const ops = def.opcoes?.map((o) => (typeof o === "string" ? { id: o, nome: o } : o));
  const docRuim = t === "doc" && soDigitos(valor ?? "").length >= 11 && !docValido(valor);
  return (
    <div className={COL[def.col ?? 3]}>
      {t !== "sim" && (
        <label htmlFor={id} className="mb-1 block text-[12px] font-medium">
          {def.nome}
          {def.obrigatorio && <span className="text-erro"> *</span>}
        </label>
      )}
      {t === "area" ? (
        <textarea id={id} className="campo" rows={def.linhas ?? 4} value={valor ?? ""} onChange={(e) => onMuda(e.target.value)} />
      ) : t === "opcoes" ? (
        <select id={id} className="campo" value={valor ?? ""} onChange={(e) => onMuda(e.target.value)}>
          {!ops?.some((o) => o.id === (valor ?? "")) && <option value={valor ?? ""}>{valor || "Escolha"}</option>}
          {ops?.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </select>
      ) : t === "dinheiro" ? (
        <Dinheiro id={id} valor={valor ?? 0} onMuda={onMuda} />
      ) : t === "numero" ? (
        <CampoNumero id={id} valor={valor ?? 0} onMuda={onMuda} />
      ) : t === "sim" ? (
        <label className="flex min-h-10 cursor-pointer items-center gap-3 pt-1 sm:pt-5">
          <input type="checkbox" className="size-[18px] accent-carvao" checked={!!valor} onChange={(e) => onMuda(e.target.checked)} />
          <span>{def.nome}</span>
        </label>
      ) : (
        <>
          <input
            id={id}
            className="campo"
            type={t === "data" ? "date" : t === "hora" ? "time" : t === "datahora" ? "datetime-local" : t === "email" ? "email" : "text"}
            inputMode={t === "doc" || t === "tel" ? "numeric" : undefined}
            aria-invalid={docRuim || undefined}
            list={def.sugestoes ? `${id}-s` : undefined}
            autoComplete={def.sugestoes ? "off" : undefined}
            value={t === "doc" ? mascaraDoc(valor ?? "") : t === "tel" ? mascaraTel(valor ?? "") : (valor ?? "")}
            onChange={(e) => onMuda(t === "doc" || t === "tel" ? soDigitos(e.target.value).slice(0, 14) : e.target.value)}
          />
          {def.sugestoes && (
            <datalist id={`${id}-s`}>
              {def.sugestoes.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          )}
        </>
      )}
      {(def.dica || docRuim) && <p className={cx("mt-1 text-[12px]", docRuim ? "text-erro" : "text-cinza")}>{docRuim ? "Número inválido: confira os dígitos." : def.dica}</p>}
    </div>
  );
}

/**
 * Uma seção de formulário: título, uma frase sobre o que ela decide e os campos. Em espaço largo o título
 * fica à esquerda e os campos à direita; no celular, um embaixo do outro. Serve também para os
 * formulários montados à mão (financeiro).
 */
export function Secao({
  titulo,
  descricao,
  id,
  dica,
  children,
}: {
  titulo: string;
  descricao?: string;
  id?: string;
  /** a frase fica num ícone de informação ao lado do título, em vez de aparecer sempre */
  dica?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-16 border-t border-linha pt-6 first:border-t-0 first:pt-0 @3xl:grid @3xl:grid-cols-[13rem_minmax(0,1fr)] @3xl:gap-x-8">
      <header className="mb-4 @3xl:mb-0">
        <div className="flex items-center gap-0.5">
          <h3 className="text-[15px] font-semibold text-tinta">{titulo}</h3>
          {descricao && dica && <Informacao sobre={titulo} texto={descricao} />}
        </div>
        {descricao && !dica && <p className="mt-1 max-w-prose text-[13px] leading-relaxed text-cinza">{descricao}</p>}
      </header>
      <div className="min-w-0 space-y-5">{children}</div>
    </section>
  );
}

/** Ícone "i" que mostra um texto curto ao passar o mouse, focar pelo teclado ou tocar */
function Informacao({ sobre, texto }: { sobre: string; texto: string }) {
  const id = useId();
  const [aberta, setAberta] = useState(false);
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        aria-label={`Sobre ${sobre}`}
        aria-describedby={id}
        aria-expanded={aberta}
        className="toque -my-2 inline-flex items-center justify-center rounded-full text-cinza transition-colors hover:text-tinta focus-visible:text-tinta"
        onClick={(e) => {
          if (aberta) e.currentTarget.blur();
          setAberta(!aberta);
        }}
        onBlur={() => setAberta(false)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          setAberta(false);
          e.currentTarget.blur();
        }}
      >
        <Info aria-hidden className="size-4" />
      </button>
      <span
        id={id}
        role="tooltip"
        className={cx(
          "absolute top-full left-0 z-20 w-72 max-w-[calc(100vw-3rem)] rounded-[var(--radius-campo)] bg-carvao px-3 py-2 text-[13px] leading-relaxed font-normal text-papel shadow-[var(--shadow-flutua)]",
          aberta ? "block" : "hidden group-hover:block group-focus-within:block",
        )}
      >
        {texto}
      </span>
    </span>
  );
}

/**
 * `dicas`: a frase de cada seção vai para o ícone de informação ao lado do título.
 * `indice`: para o formulário que abre sozinho numa gaveta. Fixa no topo uma linha com as seções, que leva
 * a cada uma e marca a que tem campo obrigatório vazio.
 */
export function Formulario<T>({ grupos, valor, onMuda, indice: comIndice, dicas }: { grupos: GrupoDef[]; valor: T; onMuda: (v: T) => void; indice?: boolean; dicas?: boolean }) {
  const base = useId();
  const v = valor as Record<string, unknown>;
  const visiveis = grupos.map((g, i) => ({ g, i, campos: g.campos.filter((c) => !c.se || c.se(v)) })).filter((x) => x.campos.length);
  const ancora = (i: number) => `${base}-s${i}`.replace(/:/g, "");
  const indice = comIndice && visiveis.filter((x) => x.g.grupo).length > 2;
  return (
    <div className="@container">
      {indice && (
        <nav aria-label="Seções do formulário" className="sticky -top-6 z-10 -mx-5 mb-6 border-b border-linha bg-papel px-5 py-2 sm:-mx-7 sm:px-7">
          <ul className="-mx-1 flex gap-1 overflow-x-auto">
            {visiveis
              .filter((x) => x.g.grupo)
              .map((x) => {
                const falta = obrigatoriosVazios(x.campos, valor).length > 0;
                return (
                  <li key={x.g.grupo} className="shrink-0">
                    <button
                      type="button"
                      className="toque flex items-center gap-1.5 rounded-full px-3 text-[13px] text-cinza transition-colors hover:bg-linho hover:text-tinta"
                      onClick={() => document.getElementById(ancora(x.i))?.scrollIntoView({ behavior: "smooth", block: "start" })}
                    >
                      {x.g.grupo}
                      {falta && <span className="size-1.5 rounded-full bg-erro" role="img" aria-label="tem campo obrigatório vazio" />}
                    </button>
                  </li>
                );
              })}
          </ul>
        </nav>
      )}
      <div className="space-y-6">
        {visiveis.map(({ g, i, campos }) => {
          const grade = (
            <div className="grid grid-cols-6 gap-x-4 gap-y-4">
              {campos.map((c) => (
                <Campo key={c.k} def={c} valor={lerCaminho(valor, c.k)} onMuda={(x) => onMuda(porCaminho(valor, c.k, x))} />
              ))}
            </div>
          );
          if (!g.grupo) return <div key={`sem-${i}`}>{grade}</div>;
          return (
            <Secao key={g.grupo} id={ancora(i)} titulo={g.grupo} descricao={g.descricao} dica={dicas}>
              <fieldset>
                <legend className="sr-only">{g.grupo}</legend>
                {grade}
              </fieldset>
            </Secao>
          );
        })}
      </div>
    </div>
  );
}

export const CAMPOS_PESSOA = (p: string, nome = "Nome", obrigatorio = false): CampoDef[] => [
  { k: `${p}.nome`, nome, col: 6, obrigatorio },
  { k: `${p}.doc`, nome: "CPF ou CNPJ", tipo: "doc", col: 2 },
  { k: `${p}.tel`, nome: "Telefone", tipo: "tel", col: 2 },
  { k: `${p}.email`, nome: "E-mail", tipo: "email", col: 2 },
];
