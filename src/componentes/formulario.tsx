"use client";
import { ChevronRight, Info, Plus, X } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useId, useState } from "react";
import { brl, docValido, lerTel, lerValor, mascaraDoc, mascaraTel, soDigitos } from "@/lib/formato";
import { NOMES_FINALIDADE, NOMES_MOBILIA, temMoveis } from "@/lib/locacao";
import { ehPJ, emFrase, ESTADOS_CIVIS, faltaNaQualificacao } from "@/lib/partes";
import type { Pessoa, PrazoAdministracao, Qualificacao } from "@/lib/tipos";
import { ComIndice } from "./indice";
import { irAoQueFalta } from "./irAoQueFalta";

const mostrarNumero = (v: number) => (v ? v.toLocaleString("pt-BR", { maximumFractionDigits: 4 }) : "");
import { Botao, cx } from "./ui";

export interface CampoDef {
  k: string;
  nome: string;
  tipo?: "texto" | "dinheiro" | "numero" | "data" | "hora" | "datahora" | "opcoes" | "area" | "doc" | "tel" | "email" | "sim" | "qualificacao";
  opcoes?: { id: string; nome: string }[] | string[];
  /** colunas ocupadas, de 1 a 6 */
  col?: 1 | 2 | 3 | 4 | 6;
  dica?: string;
  obrigatorio?: boolean;
  se?: (v: Record<string, unknown>) => boolean;
  linhas?: number;
  /** texto livre com sugestões (datalist) */
  sugestoes?: string[];
  /** mais de um valor (e-mail, telefone): o principal fica em k, os outros na lista deste caminho */
  varios?: { k: string; nome: string };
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

/** Ao lado do Salvar: o que falta, e o caminho até lá */
export function FaltaParaSalvar({ falta, onDados }: { falta: string[]; onDados: () => void }) {
  if (!falta.length) return null;
  return (
    <button
      type="button"
      className="min-h-11 min-w-0 flex-1 basis-full text-left text-[13px] underline underline-offset-4 sm:basis-0"
      onClick={() => {
        onDados();
        irAoQueFalta(falta);
      }}
    >
      Falta para salvar: {falta.join(", ")}
    </button>
  );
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

type TipoEntrada = NonNullable<CampoDef["tipo"]>;
/** O campo de uma linha: texto, data, hora, documento, telefone ou e-mail */
function Entrada({
  id,
  t,
  valor,
  onMuda,
  rotulo,
  sugestoes,
  invalido,
}: {
  id: string;
  t: TipoEntrada;
  valor: Qualquer;
  onMuda: (v: unknown) => void;
  rotulo?: string;
  sugestoes?: string;
  invalido?: boolean;
}) {
  return (
    <input
      id={id}
      className="campo min-w-0"
      type={t === "data" ? "date" : t === "hora" ? "time" : t === "datahora" ? "datetime-local" : t === "email" ? "email" : t === "tel" ? "tel" : "text"}
      // telefone aceita o + do número de outro país
      inputMode={t === "doc" ? "numeric" : t === "tel" ? "tel" : undefined}
      aria-label={rotulo}
      aria-invalid={invalido || undefined}
      list={sugestoes}
      autoComplete={sugestoes ? "off" : undefined}
      value={t === "doc" ? mascaraDoc(valor ?? "") : t === "tel" ? mascaraTel(valor ?? "") : (valor ?? "")}
      onChange={(e) => onMuda(t === "doc" ? soDigitos(e.target.value).slice(0, 14) : t === "tel" ? lerTel(e.target.value) : e.target.value)}
    />
  );
}

/** Os outros valores de um campo com vários (outro e-mail, outro telefone): cada um com o botão de tirar */
function Outros({ id, t, nome, lista, onMuda }: { id: string; t: TipoEntrada; nome: string; lista: string[]; onMuda: (v: string[]) => void }) {
  const acrescentar = () => {
    onMuda([...lista, ""]);
    // o foco vai para o campo novo, pronto para digitar
    requestAnimationFrame(() => document.getElementById(`${id}-${lista.length}`)?.focus());
  };
  return (
    <div className="mt-2 space-y-2">
      {lista.map((o, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a lista não tem id; a posição é a identidade
        <div key={i} className="flex items-center gap-1">
          <Entrada id={`${id}-${i}`} t={t} valor={o} rotulo={`${nome} ${i + 1}`} onMuda={(x) => onMuda(lista.map((y, j) => (j === i ? String(x) : y)))} />
          <Botao tom="texto" pequeno icone={X} aria-label={`Tirar ${nome.toLowerCase()} ${i + 1}`} onClick={() => onMuda(lista.filter((_, j) => j !== i))} />
        </div>
      ))}
      <Botao tom="texto" pequeno icone={Plus} onClick={acrescentar}>
        {nome}
      </Botao>
    </div>
  );
}

function Campo({ def, valor, onMuda, outros, onOutros }: { def: CampoDef; valor: Qualquer; onMuda: (v: unknown) => void; outros?: string[]; onOutros?: (v: string[]) => void }) {
  const id = useId();
  const t = def.tipo ?? "texto";
  const ops = def.opcoes?.map((o) => (typeof o === "string" ? { id: o, nome: o } : o));
  const docRuim = t === "doc" && soDigitos(valor ?? "").length >= 11 && !docValido(valor);
  if (t === "qualificacao")
    return (
      <div className="col-span-6">
        <QualificacaoDaPessoa pessoa={valor ?? {}} onMuda={onMuda} />
      </div>
    );
  return (
    <div className={COL[def.col ?? 3]}>
      {t !== "sim" && (
        <label htmlFor={id} className="mb-1 block text-[12px] font-medium">
          {def.nome}
          {def.obrigatorio && (
            <span className="text-erro" data-obrigatorio>
              {" *"}
            </span>
          )}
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
          <Entrada id={id} t={t} valor={valor} onMuda={onMuda} invalido={docRuim} sugestoes={def.sugestoes ? `${id}-s` : undefined} />
          {def.varios && onOutros && <Outros id={id} t={t} nome={def.varios.nome} lista={Array.isArray(outros) ? outros : []} onMuda={onOutros} />}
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

/** RG, nacionalidade, estado civil, profissão e endereço, no contrato e na ficha da reserva */
export const CAMPOS_QUALIFICACAO: (CampoDef & { k: keyof Qualificacao })[] = [
  { k: "rg", nome: "RG e órgão emissor", col: 2 },
  { k: "nacionalidade", nome: "Nacionalidade", col: 2, sugestoes: ["brasileira", "brasileiro"] },
  { k: "estadoCivil", nome: "Estado civil", col: 2, sugestoes: ESTADOS_CIVIS },
  { k: "profissao", nome: "Profissão", col: 2 },
  { k: "endereco", nome: "Endereço completo", col: 4, dica: "Rua, número, bairro, cidade, UF e CEP, como sai no contrato." },
];
const CAMPOS_SEDE = CAMPOS_QUALIFICACAO.filter((c) => c.k === "endereco").map((c) => ({ ...c, nome: "Endereço da sede", col: 6 as const }));

/**
 * O que o contrato diz da pessoa além do nome e do CPF. Fica dobrada, com o que falta à vista: quem só
 * quer cadastrar passa direto, e quem vai redigir vê o que pedir.
 */
export function QualificacaoDaPessoa<T extends Partial<Pessoa>>({ pessoa, onMuda }: { pessoa: T; onMuda: (p: T) => void }) {
  const campos = ehPJ({ doc: pessoa.doc ?? "" }) ? CAMPOS_SEDE : CAMPOS_QUALIFICACAO;
  const falta = faltaNaQualificacao({ ...pessoa, doc: pessoa.doc ?? "" });
  return (
    <details className="group rounded-xl border border-linha px-4">
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 py-2 text-[13px] focus-visible:outline-2 focus-visible:outline-carvao">
        <ChevronRight aria-hidden className="size-4 shrink-0 text-cinza transition-transform group-open:rotate-90 motion-reduce:transition-none" />
        <span className="font-medium">Qualificação para o contrato</span>
        <span className="text-cinza">{falta.length ? `Falta ${emFrase(falta)}` : "Completa"}</span>
      </summary>
      <div className="grid grid-cols-6 gap-x-4 gap-y-4 pt-2 pb-4">
        {campos.map((c) => (
          <Campo key={c.k} def={c} valor={pessoa[c.k]} onMuda={(v) => onMuda({ ...pessoa, [c.k]: v })} />
        ))}
      </div>
    </details>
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
    <section
      id={id}
      tabIndex={id ? -1 : undefined}
      className="scroll-mt-16 outline-none border-t border-linha pt-6 first:border-t-0 first:pt-0 @3xl:grid @3xl:grid-cols-[13rem_minmax(0,1fr)] @3xl:gap-x-8"
    >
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

/**
 * Ícone "i" que mostra um texto curto ao passar o mouse, focar pelo teclado ou tocar. Com `naLinha`, o balão se alinha
 * ao bloco `relative` em volta, e não ao ícone: no meio de uma linha ele sairia da tela do celular.
 */
export function Informacao({ sobre, texto, naLinha }: { sobre: string; texto: ReactNode; naLinha?: boolean }) {
  const id = useId();
  // null: abre com o mouse ou o foco; false: a pessoa fechou, e fica fechada até sair e voltar
  const [aberta, setAberta] = useState<boolean | null>(null);
  return (
    <span className={cx("group inline-flex", !naLinha && "relative")}>
      <button
        type="button"
        aria-label={`Sobre ${sobre}`}
        aria-describedby={id}
        aria-expanded={!!aberta}
        className="toque -my-2 inline-flex items-center justify-center rounded-full text-cinza transition-colors hover:text-tinta focus-visible:text-tinta"
        onClick={() => setAberta(!aberta)}
        onMouseEnter={() => aberta === false && setAberta(null)}
        onBlur={() => setAberta(null)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          // o Esc fecha só o balão, não a gaveta atrás dele
          e.preventDefault();
          setAberta(false);
        }}
      >
        <Info aria-hidden className="size-4" />
      </button>
      <span
        id={id}
        role="tooltip"
        className={cx(
          "absolute top-full left-0 z-20 w-72 max-w-[calc(100vw-3rem)] rounded-[var(--radius-campo)] bg-carvao px-3 py-2 text-[13px] leading-relaxed font-normal text-papel shadow-[var(--shadow-flutua)]",
          aberta ? "block" : "hidden",
          aberta === null && "group-hover:block group-focus-within:block",
        )}
      >
        {texto}
      </span>
    </span>
  );
}

/** Seção que a tela monta e põe no meio do formulário: depois de um grupo ou, sem ele, no começo */
export interface SecaoExtra {
  nome: string;
  descricao?: string;
  apos?: string;
  /** o conteúdo já traz o próprio título */
  semTitulo?: boolean;
  conteudo: ReactNode;
}

/**
 * `dicas`: a frase de cada seção vai para o ícone de informação ao lado do título.
 * `indice`: para o formulário que abre sozinho numa gaveta. As seções ficam sempre à vista, ao lado ou no
 * topo, e a que tem campo obrigatório vazio leva um ponto.
 * `extras`: seções montadas pela tela, que entram na ordem e no índice.
 * `depois`: o que a tela põe logo abaixo de um campo, pelo caminho dele (o aluguel escalonado, junto do aluguel).
 */
export function Formulario<T>({
  grupos,
  valor,
  onMuda,
  indice: comIndice,
  dicas,
  depois,
  extras = [],
}: {
  grupos: GrupoDef[];
  valor: T;
  onMuda: (v: T) => void;
  indice?: boolean;
  dicas?: boolean;
  depois?: Record<string, ReactNode>;
  extras?: SecaoExtra[];
}) {
  const base = useId();
  const v = valor as Record<string, unknown>;
  const visiveis = grupos.map((g, i) => ({ g, i, campos: g.campos.filter((c) => !c.se || c.se(v)) })).filter((x) => x.campos.length);
  const ancora = (i: number | string) => `${base}-s${i}`.replace(/:/g, "");
  // o grupo escondido também marca o lugar da seção que vem depois dele
  const ordem = [
    ...extras.filter((x) => !x.apos).map((x) => ({ extra: x })),
    ...grupos.flatMap((g, i) => [...visiveis.filter((x) => x.i === i).map((grupo) => ({ grupo })), ...extras.filter((x) => x.apos === g.grupo).map((x) => ({ extra: x }))]),
  ];
  const idExtra = (x: SecaoExtra) => ancora(`x${extras.indexOf(x)}`);

  const corpo = (
    <div className="@container">
      <div className="space-y-6">
        {ordem.map((o) => {
          if ("extra" in o) {
            const x = o.extra;
            return x.semTitulo ? (
              <section key={x.nome} id={idExtra(x)} tabIndex={-1} aria-label={x.nome} className="outline-none">
                {x.conteudo}
              </section>
            ) : (
              <Secao key={x.nome} id={idExtra(x)} titulo={x.nome} descricao={x.descricao} dica={dicas}>
                {x.conteudo}
              </Secao>
            );
          }
          const { g, i, campos } = o.grupo;
          const grade = (
            <div className="grid grid-cols-6 gap-x-4 gap-y-4">
              {campos.map((c) => (
                <Fragment key={c.k}>
                  <Campo
                    def={c}
                    valor={lerCaminho(valor, c.k)}
                    onMuda={(x) => onMuda(porCaminho(valor, c.k, x))}
                    {...(c.varios ? { outros: lerCaminho(valor, c.varios.k), onOutros: (x: string[]) => onMuda(porCaminho(valor, (c.varios as { k: string }).k, x)) } : {})}
                  />
                  {depois?.[c.k] && <div className="col-span-6">{depois[c.k]}</div>}
                </Fragment>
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

  const secoes = ordem.flatMap((o) =>
    "extra" in o
      ? [{ id: idExtra(o.extra), nome: o.extra.nome }]
      : o.grupo.g.grupo
        ? [
            {
              id: ancora(o.grupo.i),
              nome: o.grupo.g.grupo,
              ...(obrigatoriosVazios(o.grupo.campos, valor).length ? { falta: "tem campo obrigatório vazio" } : {}),
            },
          ]
        : [],
  );
  if (!comIndice || secoes.length <= 2) return corpo;
  return (
    <ComIndice rotulo="Seções do formulário" secoes={secoes}>
      {corpo}
    </ComIndice>
  );
}

/** Prazo do contrato entre a Sarto e o proprietário, no contrato e na ficha do funil */
export const PRAZOS_ADM: { id: PrazoAdministracao; nome: string }[] = [
  { id: "determinado", nome: "Com prazo, em meses" },
  { id: "indeterminado", nome: "Indeterminado" },
];

export const CAMPOS_PESSOA = (p: string, nome = "Nome", obrigatorio = false): CampoDef[] => [
  { k: `${p}.nome`, nome, col: 6, obrigatorio },
  { k: `${p}.doc`, nome: "CPF ou CNPJ", tipo: "doc", col: 3 },
  { k: `${p}.tel`, nome: "Telefone", tipo: "tel", col: 3, varios: { k: `${p}.outrosTels`, nome: "Outro telefone" } },
  // linha inteira: e-mail é comprido e pode vir mais de um
  { k: `${p}.email`, nome: "E-mail", tipo: "email", col: 6, varios: { k: `${p}.outrosEmails`, nome: "Outro e-mail" } },
];

/** Quem assina o contrato: os dados da pessoa e a qualificação dela */
export const CAMPOS_PARTE = (p: string, nome?: string, obrigatorio?: boolean): CampoDef[] => [
  ...CAMPOS_PESSOA(p, nome, obrigatorio),
  { k: p, nome: "Qualificação para o contrato", tipo: "qualificacao", col: 6 },
];

/** Residencial ou comercial: muda as regras da lei para o contrato */
export const FINALIDADES = Object.entries(NOMES_FINALIDADE).map(([id, nome]) => ({ id, nome }));
/** Matrícula e cartório do imóvel, no contrato e na ficha do funil. p é o começo do caminho, como "ficha." */
export const camposMatricula = (p = "", se?: CampoDef["se"]): CampoDef[] =>
  (
    [
      { k: `${p}matricula`, nome: "Matrícula do imóvel", col: 3, dica: "O número, como está no cartório" },
      { k: `${p}cartorio`, nome: "Cartório de registro", col: 3, dica: "O nome e a cidade, como estão na matrícula" },
    ] satisfies CampoDef[]
  ).map((c) => ({ ...c, ...(se ? { se } : {}) }) as CampoDef);

const comProcurador = (v: Record<string, unknown>) => !!(v.proprietario as { temProcurador?: boolean } | undefined)?.temProcurador;
/** No grupo do proprietário: marcado, abre a seção do procurador logo abaixo */
export const CAMPO_TEM_PROCURADOR: CampoDef = {
  k: "proprietario.temProcurador",
  nome: "Assina por procurador",
  tipo: "sim",
  col: 6,
  dica: "Para o proprietário que mora fora ou não pode assinar: o procurador assina por ele, com a procuração",
};
/** Quem assina pelo proprietário; só aparece com "Assina por procurador" marcado */
export const GRUPO_PROCURADOR: GrupoDef = {
  grupo: "Procurador do proprietário",
  descricao: "Quem assina o contrato e a vistoria pelo proprietário. A procuração vai em Documentos.",
  campos: CAMPOS_PARTE("proprietario.procurador", "Nome do procurador", true).map((c) => ({ ...c, se: comProcurador })),
};
/** Mobília do imóvel, a relação dos móveis (se tem) e as regras do proprietário. p é o começo do caminho, como "ficha." */
export const camposMobilia = (p = "", se?: CampoDef["se"]): CampoDef[] => {
  // o objeto que tem a mobília: o próprio valor ou a ficha dentro dele
  const dono = (v: Record<string, unknown>) => (p ? lerCaminho(v, p.slice(0, -1)) : v) ?? {};
  return [
    {
      k: `${p}mobilia`,
      nome: "Mobília",
      tipo: "opcoes",
      col: 3,
      opcoes: Object.entries(NOMES_MOBILIA).map(([id, nome]) => ({ id, nome })),
      ...(se ? { se } : {}),
    },
    {
      k: `${p}moveis`,
      nome: "Relação de móveis",
      tipo: "area",
      col: 6,
      linhas: 3,
      dica: "Vai para o contrato e para a vistoria",
      se: (v) => (!se || se(v)) && temMoveis(dono(v)),
    },
    {
      k: `${p}regrasDono`,
      nome: "Regras do proprietário",
      tipo: "area",
      col: 6,
      linhas: 3,
      dica: "Ex.: não aceita animais, não furar as paredes, pintura só com autorização. Sem regra nenhuma, escreva “nenhuma”.",
      ...(se ? { se } : {}),
    },
  ];
};
