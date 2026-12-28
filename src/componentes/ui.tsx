"use client";
import { AlertTriangle, Check, CircleAlert, Copy, type LucideIcon, Maximize2, PanelRight, Paperclip, X } from "lucide-react";
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { brHora } from "@/lib/datas";
import type { CobrancaCert } from "@/lib/certidoes";
import { abrir, apagar, conferir, guardar, pegar } from "@/lib/arquivos";
import { type Falta, nomesDaFalta, textoDaFalta } from "@/lib/falta";
import { irAoQueFalta } from "./irAoQueFalta";
import { useVerAoLado } from "./verAoLado";
import { arquivosDe, juntarArquivos } from "@/lib/anexos";
import type { Anexo, Anexos, Arquivo, Checklist } from "@/lib/tipos";
import { acao } from "@/lib/store";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Cabecalho({ area, titulo, texto, children }: { area: string; titulo: string; texto?: string; children?: ReactNode }) {
  // #VISÃO + GERAL: primeira parte regular, o resto em negrito, como no Código de Cultura
  const [a, ...b] = area.split(" ");
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 max-w-2xl">
        <p className="mb-1.5 text-[11px] uppercase tracking-[0.08em] text-cinza">
          #{b.length ? a : ""}
          <strong className="font-semibold text-carvao">{b.length ? b.join("") : a}</strong>
        </p>
        <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-balance sm:text-[32px]">{titulo}</h1>
        {texto && <p className="mt-1.5 text-cinza text-pretty">{texto}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-auto">{children}</div>}
    </header>
  );
}

type BotaoProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tom?: "cheio" | "linha" | "texto" | "erro";
  pequeno?: boolean;
  /** ícone antes do texto, para a ação ser reconhecida de relance */
  icone?: LucideIcon;
  /**
   * Ação em andamento: o próprio botão vira o indicador de progresso e volta a ser botão no fim.
   * O texto fica no lugar (transparente), então o botão não muda de tamanho nem empurra a tela.
   */
  carregando?: boolean;
  /**
   * O que falta para a ação valer. O botão continua clicável: o clique não faz a ação, diz o que falta e
   * leva ao campo. Travar (disabled) fica para quem não tem permissão ou não tem nada a fazer.
   */
  falta?: Falta;
  /** abre a aba onde está o que falta */
  aoFaltar?: () => void;
};
export function Botao({ tom = "linha", pequeno, className, type = "button", icone: Icone, carregando, falta, aoFaltar, children, onClick, ...p }: BotaoProps) {
  const oQueFalta = textoDaFalta(falta);
  const clicar = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (carregando) return e.preventDefault();
    if (!oQueFalta) return onClick?.(e);
    // também segura o envio do formulário
    e.preventDefault();
    acao().avisar(oQueFalta, "erro");
    aoFaltar?.();
    irAoQueFalta(nomesDaFalta(falta), e.currentTarget);
  };
  return (
    <button
      type={type}
      {...p}
      // aria-disabled, e não disabled: o foco do teclado fica no botão enquanto a ação anda
      aria-disabled={carregando || p["aria-disabled"] || undefined}
      aria-busy={carregando || undefined}
      onClick={clicar}
      className={cx(estiloBotao(tom, pequeno), "relative", className)}
    >
      {Icone && <Icone aria-hidden className="size-4 shrink-0" />}
      {children}
      {carregando && (
        <>
          <span aria-hidden className={cx("giro-caixa absolute inset-0 grid place-items-center", corDoGiro[tom])}>
            <Giro />
          </span>
          <span className="sr-only"> (aguarde)</span>
        </>
      )}
    </button>
  );
}
const corDoGiro = { cheio: "text-papel", linha: "text-carvao", texto: "text-carvao", erro: "text-erro" } as const;

/** Anel que gira: o progresso de quem não sabe quanto falta */
function Giro() {
  return (
    <svg viewBox="0 0 24 24" className="giro size-[18px]" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function estiloBotao(tom: BotaoProps["tom"] = "linha", pequeno = false) {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100",
    // em andamento: o texto some sem sair do lugar e o botão não reage ao mouse
    "aria-busy:cursor-wait aria-busy:text-transparent aria-busy:hover:text-transparent aria-busy:active:scale-100",
    pequeno ? "min-h-9 px-3 text-[13px] pointer-coarse:min-h-11" : "min-h-10 px-4 pointer-coarse:min-h-11",
    tom === "cheio" && "bg-carvao text-papel shadow-[0_1px_2px_rgb(38_38_38/0.2)] hover:bg-tinta aria-busy:hover:bg-carvao",
    tom === "linha" && "border border-carvao/80 bg-giz hover:bg-carvao hover:text-papel aria-busy:hover:bg-giz",
    tom === "texto" && "rounded-md underline decoration-nevoa underline-offset-4 hover:decoration-carvao px-1 active:scale-100 aria-busy:decoration-transparent",
    tom === "erro" && "border border-erro text-erro hover:bg-erro hover:text-papel aria-busy:hover:bg-transparent",
  );
}

/**
 * Botão que só age depois de segurado por um segundo; soltou antes, nada acontece. Serve para ação
 * de uma pessoa sobre um item (cancelar, estornar, apagar), no lugar de um diálogo de confirmação.
 * Mouse, toque e teclado (segurar Enter ou Espaço). Leitor de tela, que ativa com um clique só,
 * confirma ativando duas vezes. Nunca em pagamento.
 */
export function Segurar({
  onConfirma,
  children,
  tom = "erro",
  pequeno,
  icone: Icone,
  disabled,
  carregando,
  className,
  tempo = 1000,
  "aria-label": rotulo,
}: {
  onConfirma: () => void;
  children: ReactNode;
  tom?: BotaoProps["tom"];
  pequeno?: boolean;
  icone?: LucideIcon;
  disabled?: boolean;
  carregando?: boolean;
  className?: string;
  /** quanto tempo segurar, em milissegundos */
  tempo?: number;
  "aria-label"?: string;
}) {
  const [segurando, setSegurando] = useState(false);
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ativo = useRef(false);
  const armado = useRef(0);
  const idDica = useId();
  useEffect(() => () => clearTimeout(relogio.current), []);
  const parado = disabled || carregando;

  const comeca = () => {
    if (parado || ativo.current) return;
    ativo.current = true;
    setSegurando(true);
    relogio.current = setTimeout(() => {
      ativo.current = false;
      setSegurando(false);
      onConfirma();
    }, tempo);
  };
  const solta = () => {
    if (!ativo.current) return;
    clearTimeout(relogio.current);
    ativo.current = false;
    setSegurando(false);
    acao().avisar("Segure o botão até a barra encher para confirmar.", "dica");
  };
  const tecla = (e: React.KeyboardEvent) => e.key === "Enter" || e.key === " ";

  return (
    <button
      type="button"
      aria-label={rotulo}
      aria-describedby={idDica}
      aria-disabled={carregando || undefined}
      aria-busy={carregando || undefined}
      disabled={disabled}
      title="Segure para confirmar"
      className={cx(estiloBotao(tom, pequeno), "relative touch-none overflow-hidden select-none [-webkit-touch-callout:none]", className)}
      onPointerDown={(e) => e.button === 0 && comeca()}
      onPointerUp={solta}
      onPointerLeave={solta}
      onPointerCancel={solta}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (!tecla(e)) return;
        // sem o clique que o navegador daria ao apertar: quem decide é o tempo segurado
        e.preventDefault();
        if (!e.repeat) comeca();
      }}
      onKeyUp={(e) => {
        if (!tecla(e)) return;
        e.preventDefault();
        solta();
      }}
      onBlur={solta}
      onClick={(e) => {
        // clique de mouse ou toque já passou pelo segurar; detail 0 é o clique do leitor de tela
        if (e.detail !== 0 || parado) return;
        if (Date.now() - armado.current < 5000) {
          armado.current = 0;
          onConfirma();
        } else {
          armado.current = Date.now();
          acao().avisar("Ative de novo para confirmar.", "dica");
        }
      }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 origin-left bg-current opacity-15"
        style={{ transform: `scaleX(${segurando ? 1 : 0})`, transition: `transform ${segurando ? tempo : 150}ms ${segurando ? "linear" : "ease-out"}` }}
      />
      {Icone && <Icone aria-hidden className="relative size-4 shrink-0" />}
      <span className="relative">{children}</span>
      <span id={idDica} className="sr-only">
        Segure por um segundo para confirmar. Com leitor de tela, ative duas vezes.
      </span>
      {carregando && (
        <span aria-hidden className={cx("giro-caixa absolute inset-0 grid place-items-center", corDoGiro[tom])}>
          <Giro />
        </span>
      )}
    </button>
  );
}

/** Um bloco do esqueleto, com o brilho que passa */
function Bloco({ className }: { className?: string }) {
  return <span className={cx("brilho block rounded-md bg-linho", className)} />;
}
const LARGURAS = ["w-[62%]", "w-[48%]", "w-[70%]", "w-[40%]", "w-[56%]", "w-[66%]"];
/**
 * No lugar do "Carregando…": a forma do que vem, com um brilho que passa. Quando o dado chega,
 * a tela troca o esqueleto pelo conteúdo com a classe "revela".
 */
export function Esqueleto({ linhas = 4, numeros = 0, cartao = true }: { linhas?: number; numeros?: number; cartao?: boolean }) {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Buscando os dados…</span>
      {numeros > 0 && (
        <div aria-hidden className="grid grid-cols-2 gap-x-4 gap-y-6 rounded-[var(--radius-painel)] bg-giz px-5 py-5 shadow-[var(--shadow-suave)] sm:px-7 md:grid-cols-4">
          {Array.from({ length: numeros }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: blocos fixos, sem dado
            <div key={i}>
              <Bloco className="h-7 w-24 sm:h-9" />
              <Bloco className="mt-2 h-3 w-28 max-w-full" />
            </div>
          ))}
        </div>
      )}
      <div aria-hidden className={cx("space-y-5", cartao && "rounded-[var(--radius-cartao)] bg-giz p-5 shadow-[var(--shadow-suave)]")}>
        {Array.from({ length: linhas }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: blocos fixos, sem dado
          <div key={i} className="flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <Bloco className={cx("h-4", LARGURAS[i % LARGURAS.length])} />
              <Bloco className="h-3 w-[34%]" />
            </div>
            <Bloco className="h-4 w-16 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function Cartao({ titulo, acao: ac, children, className, escuro }: { titulo?: ReactNode; acao?: ReactNode; children: ReactNode; className?: string; escuro?: boolean }) {
  return (
    <section
      className={cx(
        "min-w-0 rounded-[var(--radius-cartao)] p-5",
        escuro ? "escuro bg-carvao text-papel shadow-[var(--shadow-suave)]" : "bg-giz shadow-[var(--shadow-suave)]",
        className,
      )}
    >
      {(titulo || ac) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {titulo && <h2 className="text-[13px] font-semibold uppercase tracking-wide">{titulo}</h2>}
          {ac}
        </div>
      )}
      {children}
    </section>
  );
}

export function Numero({ valor, nome, nota, href }: { valor: ReactNode; nome: string; nota?: ReactNode; href?: string }) {
  const c = (
    <>
      <span className="block text-[26px] font-light leading-none tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-[34px]">{valor}</span>
      <span className="mt-2 block text-[13px] font-medium">{nome}</span>
      {nota && <span className="block text-[12px] text-cinza">{nota}</span>}
    </>
  );
  return href ? (
    <a href={href} className="block hover:underline decoration-nevoa underline-offset-4">
      {c}
    </a>
  ) : (
    <div>{c}</div>
  );
}

export function Numeros({ children }: { children: ReactNode }) {
  return (
    // pela largura do bloco, não da janela: com um cadastro aberto ao lado, a lista fica estreita
    <div className="@container mb-7">
      <div className="grid grid-cols-2 gap-x-4 gap-y-6 rounded-[var(--radius-painel)] bg-giz px-5 py-5 shadow-[var(--shadow-suave)] sm:px-7 @2xl:grid-cols-4">{children}</div>
    </div>
  );
}

export type Tom = "ok" | "alerta" | "erro" | "neutro" | "forte";
export function Selo({ tom = "neutro", children }: { tom?: Tom; children: ReactNode }) {
  const I = tom === "ok" ? Check : tom === "alerta" ? CircleAlert : tom === "erro" ? AlertTriangle : null;
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-medium",
        tom === "ok" && "bg-okf text-ok",
        tom === "alerta" && "bg-alertaf text-alerta",
        tom === "erro" && "bg-errof text-erro",
        tom === "neutro" && "border border-linha text-cinza",
        tom === "forte" && "bg-carvao text-papel",
      )}
    >
      {I && <I size={12} strokeWidth={2.4} aria-hidden />}
      {children}
    </span>
  );
}

export function Fita({ parte, total, rotulo }: { parte: number; total: number; rotulo?: string }) {
  const p = total ? Math.min(100, Math.round((parte / total) * 100)) : 0;
  return (
    <div>
      <div className="fita" role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} aria-label={rotulo ?? "Andamento"}>
        <i style={{ width: `${p}%` }} />
      </div>
      {rotulo && (
        <p className="mt-1 text-[12px] text-cinza">
          {rotulo}: {parte} de {total}
        </p>
      )}
    </div>
  );
}

export const Costura = ({ className }: { className?: string }) => <div className={cx("costura text-nevoa", className)} aria-hidden />;

/** Tabela no computador, cartões no celular: cada célula leva o nome da coluna */
export function Tabela({ className, children }: { className?: string; children: ReactNode }) {
  const r = useRef<HTMLTableElement>(null);
  useLayoutEffect(() => {
    const t = r.current;
    if (!t) return;
    const nomes = [...t.querySelectorAll("thead th")].map((h) => h.textContent?.trim() ?? "");
    for (const l of t.querySelectorAll("tbody tr")) for (const [i, c] of [...l.children].entries()) c.setAttribute("data-coluna", nomes[i] ?? "");
  });
  return (
    <div className="md:overflow-x-auto">
      <table ref={r} className={cx("tabela", className)}>
        {children}
      </table>
    </div>
  );
}

/** Etapas lado a lado no computador, com rolagem por teclado; empilhadas no celular */
export function Quadro({ nome, children }: { nome: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: área com rolagem precisa receber o teclado
    <section aria-label={nome} tabIndex={0} className="pb-2 md:overflow-x-auto">
      {children}
    </section>
  );
}

export function Vazio({ children, acao: ac }: { children: ReactNode; acao?: ReactNode }) {
  return (
    <div className="rounded-[var(--radius-cartao)] border border-dashed border-nevoa bg-giz/60 px-5 py-9 text-center text-cinza">
      <p className="mx-auto max-w-md text-pretty">{children}</p>
      {ac && <div className="mt-3">{ac}</div>}
    </div>
  );
}

export function Nota({ tom = "neutro", children }: { tom?: Tom; children: ReactNode }) {
  return (
    <div
      className={cx(
        "rounded-xl px-4 py-3 text-[13px]",
        tom === "neutro" && "bg-linho",
        tom === "ok" && "bg-okf text-ok",
        tom === "alerta" && "bg-alertaf text-alerta",
        tom === "erro" && "bg-errof text-erro",
        tom === "forte" && "bg-carvao text-papel",
      )}
    >
      {children}
    </div>
  );
}

export function Abas<T extends string>({ itens, atual, onMuda }: { itens: { id: T; nome: string; n?: number }[]; atual: T; onMuda: (t: T) => void }) {
  const lista = useRef<HTMLDivElement>(null);
  const marca = useRef<HTMLSpanElement>(null);
  const antes = useRef<{ x: number; w: number } | null>(null);
  // no celular a lista rola: a aba aberta por link ou aviso não pode ficar escondida
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda quando a aba muda; a medida vem da tela
  useLayoutEffect(() => {
    const l = lista.current;
    if (!l) return;
    const mostra = () => {
      const b = l.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!b || !l.clientWidth) return;
      if (b.offsetLeft < l.scrollLeft || b.offsetLeft + b.offsetWidth > l.scrollLeft + l.clientWidth) l.scrollLeft = b.offsetLeft - (l.clientWidth - b.offsetWidth) / 2;
    };
    // dentro da gaveta a lista só tem largura depois que ela abre
    const ro = new ResizeObserver(mostra);
    ro.observe(l);
    return () => ro.disconnect();
  }, [atual]);
  // o marcador desliza até a aba escolhida: só transform, medido depois de desenhar
  useLayoutEffect(() => {
    const l = lista.current;
    const m = marca.current;
    if (!l || !m) return;
    const posiciona = () => {
      const b = l.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!b) return null;
      m.style.width = `${b.offsetWidth}px`;
      m.style.height = `${b.offsetHeight}px`;
      m.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
      l.dataset.marca = "";
      return { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth };
    };
    const agora = posiciona();
    const de = antes.current;
    antes.current = agora;
    if (agora && de && de.x !== agora.x && agora.w && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      m.animate([{ transform: `translate(${de.x}px, ${agora.y}px) scaleX(${de.w / agora.w})` }, { transform: `translate(${agora.x}px, ${agora.y}px)` }], {
        duration: 220,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
      });
    }
    // fonte que chega ou tela que muda de largura: reposiciona sem animar
    const ro = new ResizeObserver(() => {
      antes.current = posiciona();
    });
    ro.observe(l);
    return () => ro.disconnect();
  });
  return (
    <div ref={lista} className="group relative mb-5 flex w-fit max-w-full gap-1 overflow-x-auto overflow-y-hidden rounded-full bg-linho p-1" role="tablist">
      <span
        ref={marca}
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 origin-top-left rounded-full bg-carvao opacity-0 shadow-[0_1px_2px_rgb(38_38_38/0.25)] group-data-[marca]:opacity-100"
      />
      {itens.map((i) => (
        <button
          key={i.id}
          type="button"
          role="tab"
          aria-selected={i.id === atual}
          onClick={() => onMuda(i.id)}
          className={cx(
            "relative min-h-10 whitespace-nowrap rounded-full px-4 transition-colors duration-150 pointer-coarse:min-h-11",
            // antes de medir (página vinda do servidor), a própria aba faz o papel do marcador
            i.id === atual
              ? "bg-carvao font-semibold text-papel shadow-[0_1px_2px_rgb(38_38_38/0.25)] group-data-[marca]:bg-transparent group-data-[marca]:shadow-none"
              : "text-cinza hover:bg-papel hover:text-carvao",
          )}
        >
          {i.nome}
          {i.n != null && <span className={cx("ml-1.5 tabular-nums", i.id === atual ? "text-nevoa" : "text-cinza")}>{i.n}</span>}
        </button>
      ))}
    </div>
  );
}

/** O último toque na tela: a camada que abre logo depois nasce dali */
let toque: { x: number; y: number; t: number } | null = null;
let ouvindo = false;
function ouvirToques() {
  if (ouvindo || typeof document === "undefined") return;
  ouvindo = true;
  document.addEventListener("pointerdown", (e) => (toque = { x: e.clientX, y: e.clientY, t: performance.now() }), { capture: true, passive: true });
}
/** De onde a camada nasce: o toque recente ou, pelo teclado, o meio de quem tem o foco */
function pontoDeOrigem(): { x: number; y: number } | null {
  if (toque && performance.now() - toque.t < 1000) return toque;
  const f = document.activeElement;
  if (!(f instanceof HTMLElement) || f === document.body) return null;
  const r = f.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
function nascerDe(el: HTMLElement, p: { x: number; y: number } | null) {
  const r = el.getBoundingClientRect();
  el.style.transformOrigin = p ? `${Math.round(p.x - r.left)}px ${Math.round(p.y - r.top)}px` : "";
}
/** Abre o diálogo crescendo a partir do botão que o chamou. Fora do modal, o resto da página segue vivo. */
function abrirDialogo(d: HTMLDialogElement, modal = true) {
  const p = pontoDeOrigem();
  if (modal) d.showModal();
  else d.show();
  nascerDe(d, p);
}
/** Para camada que não é diálogo (o menu do celular): nasce do botão que a abriu */
export function useNasce(ref: React.RefObject<HTMLElement | null>, aberto: boolean) {
  useEffect(ouvirToques, []);
  useLayoutEffect(() => {
    if (aberto && ref.current) nascerDe(ref.current, pontoDeOrigem());
  }, [aberto, ref]);
}

/** Do tamanho em que o menu lateral fica fixo: a partir daí a gaveta de tela divide o espaço com ele */
const COM_MENU = "(min-width: 1024px)";
/** Abaixo disso, a lista e o painel lado a lado ficam apertados demais para ler */
const CABE_AO_LADO = "(min-width: 1280px)";
function ouvirLargura(aviso: () => void) {
  const ms = [COM_MENU, CABE_AO_LADO].map((q) => matchMedia(q));
  for (const m of ms) m.addEventListener("change", aviso);
  return () => {
    for (const m of ms) m.removeEventListener("change", aviso);
  };
}

type Janela = "cheia" | "lado";
const CHAVE_JANELA = "sarto-janela";
/** Tela cheia ou painel ao lado: a última escolha vale para as próximas, neste aparelho */
function useJanela(tela: boolean | "inteira" | undefined): [Janela | null, ((j: Janela) => void) | null] {
  const espaco = useSyncExternalStore(
    ouvirLargura,
    () => (matchMedia(CABE_AO_LADO).matches ? 2 : matchMedia(COM_MENU).matches ? 1 : 0),
    () => 0,
  );
  const [janela, setJanela] = useState<Janela>(() => {
    try {
      return localStorage.getItem(CHAVE_JANELA) === "lado" ? "lado" : "cheia";
    } catch {
      return "cheia";
    }
  });
  const mudar = (j: Janela) => {
    setJanela(j);
    try {
      localStorage.setItem(CHAVE_JANELA, j);
    } catch {
      // aparelho sem espaço ou em modo privado: vale só para agora
    }
  };
  if (!tela || !espaco) return [null, null];
  return tela === "inteira" || espaco === 1 ? ["cheia", null] : [janela, mudar];
}

const IR = "sarto-ir";
/** O menu e a busca geral levam a uma seção: se ela é a mesma da tela cheia aberta, a tela sai da frente */
export const avisarQueVai = () => window.dispatchEvent(new Event(IR));

/**
 * `tela`: para o cadastro grande. No computador ocupa tudo ao lado do menu e pode ser reduzida a um
 * painel à direita, com a lista visível e em uso atrás. No celular, abre por cima como as outras.
 * `chave`: o que está aberto. Com a lista em uso, dá para trocar de cadastro sem fechar: o miolo recomeça.
 */
export function Gaveta({
  aberta,
  titulo,
  sub,
  onFecha,
  children,
  rodape,
  larga,
  tela,
  chave,
}: {
  aberta: boolean;
  titulo: string;
  sub?: ReactNode;
  onFecha: () => void;
  children: ReactNode;
  rodape?: ReactNode;
  larga?: boolean;
  /** "inteira": uma escolha que precisa da tela toda; ignora o painel ao lado enquanto dura */
  tela?: boolean | "inteira";
  chave?: string;
}) {
  const r = useRef<HTMLDialogElement>(null);
  const miolo = useRef<HTMLDivElement>(null);
  const id = useId();
  const [janela, setJanela] = useJanela(tela);
  const fecha = useRef(onFecha);
  useEffect(() => {
    fecha.current = onFecha;
  });
  useEffect(ouvirToques, []);
  useEffect(() => {
    const d = r.current;
    if (!d) return;
    if (!aberta) {
      if (d.open) d.close();
      return;
    }
    if (!d.open) return abrirDialogo(d, !janela);
    if (d.matches(":modal") === !janela) return;
    // a janela mudou de tamanho com a gaveta aberta (o tablet virou): reabre do outro jeito, no mesmo ponto
    const foco = document.activeElement;
    const rolagem = miolo.current?.scrollTop ?? 0;
    d.close();
    abrirDialogo(d, !janela);
    if (foco instanceof HTMLElement && d.contains(foco)) foco.focus({ preventScroll: true });
    miolo.current?.scrollTo({ top: rolagem });
  }, [aberta, janela]);

  // fora do modal, o navegador não fecha com Esc nem tira a página de trás do caminho do teclado
  useEffect(() => {
    if (!aberta || !janela) return;
    const pagina = janela === "cheia" ? document.querySelector("main") : null;
    if (pagina) pagina.inert = true;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog:modal")) return;
      // com a lista em uso ao lado, o Esc de quem escreve na busca ou num filtro dela não fecha o contrato
      const foco = document.activeElement;
      if (r.current?.contains(foco) || !foco?.closest("input, select, textarea, [aria-expanded='true']")) fecha.current();
    };
    const ir = () => janela === "cheia" && fecha.current();
    window.addEventListener("keydown", esc);
    window.addEventListener(IR, ir);
    return () => {
      if (pagina) pagina.inert = false;
      window.removeEventListener("keydown", esc);
      window.removeEventListener(IR, ir);
    };
  }, [aberta, janela]);

  const dialogo = (
    <dialog
      ref={r}
      aria-labelledby={id}
      className={cx("gaveta", larga && "larga", janela)}
      onCancel={(e) => {
        // o "cancel" de um campo de arquivo (escolha cancelada) sobe até aqui: só o Esc da própria gaveta fecha
        if (e.target !== r.current) return;
        e.preventDefault();
        onFecha();
      }}
      onMouseDown={(e) => e.target === r.current && onFecha()}
      // a gaveta não rola por inteiro (só o miolo): se algo a rolar, volta ao topo
      onScroll={(e) => {
        if (e.target === r.current) r.current.scrollTop = 0;
      }}
    >
      {aberta && (
        <div className="flex h-full flex-col">
          <div className={cx("escuro flex justify-between gap-4 bg-carvao px-5 text-papel sm:px-7", janela ? "items-center py-2.5" : "items-start py-4 sm:py-5")}>
            <div className="min-w-0">
              <h2 id={id} className="text-[18px] font-semibold leading-snug">
                {titulo}
              </h2>
              {sub && <div className="mt-0.5 text-[13px] text-nevoa">{sub}</div>}
            </div>
            <div className="-mr-2 flex shrink-0 items-center gap-1">
              {setJanela && (
                <button
                  type="button"
                  className="flex min-h-11 items-center gap-2 rounded-full px-3 text-[13px] transition-colors hover:bg-tecido"
                  title={janela === "cheia" ? "Deixar ao lado, com a lista à vista" : "Ocupar a tela toda"}
                  onClick={() => setJanela(janela === "cheia" ? "lado" : "cheia")}
                >
                  {janela === "cheia" ? <PanelRight size={18} aria-hidden /> : <Maximize2 size={16} aria-hidden />}
                  {janela === "cheia" ? "Reduzir" : "Tela cheia"}
                </button>
              )}
              <button type="button" onClick={onFecha} aria-label="Fechar" className="grid size-11 place-items-center rounded-full transition-colors hover:bg-tecido">
                <X size={20} />
              </button>
            </div>
          </div>
          <div key={chave} ref={miolo} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-6 sm:px-7">
            {janela ? <div className="mx-auto max-w-[1400px]">{children}</div> : children}
          </div>
          {rodape && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-linha/70 bg-giz px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:*:flex-auto sm:px-7">
              {rodape}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
  // fora do <main>: na tela cheia ele fica inerte, e a gaveta não pode ficar junto
  return tela && typeof document !== "undefined" ? createPortal(dialogo, document.body) : dialogo;
}

export function Confirmar({
  aberta,
  titulo,
  texto,
  sim,
  nao = "Cancelar",
  onSim,
  onNao,
}: {
  aberta: boolean;
  titulo: string;
  texto: ReactNode;
  sim: string;
  /** quando a própria ação é "cancelar", o botão de desistir precisa de outra palavra */
  nao?: string;
  onSim: () => void;
  onNao: () => void;
}) {
  const r = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  useEffect(ouvirToques, []);
  useEffect(() => {
    const d = r.current;
    if (!d) return;
    if (aberta && !d.open) abrirDialogo(d);
    if (!aberta && d.open) d.close();
  }, [aberta]);
  return (
    <dialog
      ref={r}
      className="caixa"
      aria-labelledby={idTitulo}
      onCancel={(e) => {
        if (e.target !== r.current) return;
        e.preventDefault();
        onNao();
      }}
    >
      {aberta && (
        <div className="p-6">
          <h2 id={idTitulo} className="text-[17px] font-semibold">
            {titulo}
          </h2>
          <div className="mt-2 text-cinza">{texto}</div>
          <div className="mt-5 flex justify-end gap-2">
            <Botao onClick={onNao}>{nao}</Botao>
            <Botao tom="erro" onClick={onSim}>
              {sim}
            </Botao>
          </div>
        </div>
      )}
    </dialog>
  );
}

/** Lista de itens que guarda quem marcou e quando */
/** Item que o painel marca sozinho (ex.: certidões em dia), com o que falta e onde resolver */
export interface ItemAuto {
  texto: string;
  /** a regra que marca o item, em uma frase */
  regra?: string;
  falta?: string[];
  href?: string;
  link?: string;
  /** o que dizer a quem clica no item ainda aberto; sem ele, valem o `texto` e a `falta` */
  aviso?: string;
  /** leva ao que falta: vira um botão embaixo do item, e o clique no item faz o mesmo */
  ir?: { nome: string; faz: () => void };
}

/** O item que o painel marca não muda com o clique: o clique diz de onde vem a marca, ou o que falta, e leva até lá */
function explicarItem(a: ItemAuto, feito: boolean) {
  if (feito) return acao().avisar(a.texto, "dica");
  acao().avisar(a.aviso ?? [a.texto, textoDaFalta(a.falta)].filter(Boolean).join(". "), "erro");
  a.ir?.faz();
}

/** O item de certidões: marcado pelo painel quando o dossiê está em dia */
export const autoCertidoes = (c: CobrancaCert): ItemAuto => ({
  texto: c.texto,
  regra: "O painel marca este item quando cada certidão tem o PDF guardado e está dentro da validade. As certidões sobem na aba Dossiê.",
  falta: c.falta,
});

/** Onde o arquivo fica no bucket; a pasta decide quem pode baixar */
export type Pasta = "doc" | "cert" | "contrato" | "venda" | "captdoc" | "conta" | "documento" | "reserva" | "despejo";

/**
 * Anexa PDFs ou fotos, conferidos pelo conteúdo. Um item aceita vários arquivos; tirar um apaga o
 * arquivo. Com comObs, o item ganha uma observação (ex.: o que o laudo de vistoria apontou).
 */
export function Anexar({
  anexo,
  pasta,
  rotulo,
  onMuda,
  travado,
  comObs,
}: {
  anexo?: Anexo;
  pasta: Pasta;
  rotulo: string;
  onMuda: (a: Anexo | undefined) => void;
  travado?: boolean;
  comObs?: boolean;
}) {
  const [indo, setIndo] = useState(false);
  const [obs, setObs] = useState(anexo?.obs ?? "");
  useEffect(() => setObs(anexo?.obs ?? ""), [anexo?.obs]);
  const id = useId();
  const idObs = useId();
  const lista = arquivosDe(anexo);
  const subir = async (fs: File[]) => {
    if (!fs.length) return;
    for (const f of fs) {
      const ruim = await conferir(f, ["pdf", "jpeg", "png", "webp", "heic"]);
      if (ruim) return acao().avisar(fs.length > 1 ? `${f.name}: ${ruim}` : ruim, "erro");
    }
    setIndo(true);
    const novos: Arquivo[] = [];
    try {
      for (const f of fs) novos.push({ chave: await guardar(f, pasta), nome: f.name.slice(0, 120), ...acao().feito() });
    } catch (e) {
      acao().avisar((e as Error).message, "erro");
    } finally {
      setIndo(false);
      // o que subiu antes de um erro fica guardado
      if (novos.length) onMuda(juntarArquivos([...lista, ...novos], anexo?.obs));
    }
  };
  const aoLado = useVerAoLado();
  const ver = (x: Arquivo) => {
    const fora = () => void abrirFora(x);
    if (!aoLado?.({ chave: x.chave, nome: x.nome, ler: () => pegar(x.chave), abrir: fora })) fora();
  };
  const abrirFora = async (x: Arquivo) => {
    if (!(await abrir(x.chave, x.nome).catch(() => false))) acao().avisar("Não consegui abrir: o arquivo é de quem vê RH ou não está neste aparelho.", "erro");
  };
  const tirar = (x: Arquivo) => {
    void apagar(x.chave).catch(() => undefined);
    onMuda(
      juntarArquivos(
        lista.filter((y) => y.chave !== x.chave),
        anexo?.obs,
      ),
    );
  };
  return (
    <div className="space-y-2 text-[13px]">
      {(lista.length > 0 || !travado) && (
        <div className="flex flex-wrap items-center gap-2">
          {lista.map((x) => (
            <span key={x.chave} className="flex items-center gap-1">
              <button type="button" className={estiloBotao("linha", true)} onClick={() => ver(x)} title={`${x.por}, ${brHora(x.em)}`}>
                <Paperclip size={14} aria-hidden /> <span className="max-w-48 truncate">{x.nome}</span>
              </button>
              {!travado && (
                <button
                  type="button"
                  className={estiloBotao("texto", true)}
                  aria-label={lista.length > 1 ? `Tirar ${x.nome} de ${rotulo}` : `Tirar o anexo de ${rotulo}`}
                  onClick={() => tirar(x)}
                >
                  <X size={14} aria-hidden /> Tirar
                </button>
              )}
            </span>
          ))}
          {!travado && (
            <label htmlFor={id} className={cx(estiloBotao("linha", true), "cursor-pointer", indo && "opacity-60")}>
              <Paperclip size={14} aria-hidden /> {indo ? "Enviando…" : lista.length ? "Anexar mais" : "Anexar arquivo"}
              <input
                id={id}
                type="file"
                multiple
                accept=".pdf,image/*"
                aria-label={`Anexar ${rotulo}`}
                className="sr-only"
                disabled={indo}
                onChange={(e) => {
                  void subir([...(e.target.files ?? [])]);
                  e.target.value = "";
                }}
              />
            </label>
          )}
        </div>
      )}
      {comObs &&
        lista.length > 0 &&
        (travado ? (
          obs && <p className="text-cinza">Observação: {obs}</p>
        ) : (
          <div>
            <label htmlFor={idObs} className="mb-1 block text-[12px] font-medium">
              Observação sobre {rotulo.toLowerCase()}
            </label>
            <textarea
              id={idObs}
              className="campo"
              rows={2}
              value={obs}
              placeholder="Ex.: parede da sala com trinca, registrada nas fotos 12 a 14"
              onChange={(e) => setObs(e.target.value)}
              onBlur={() => obs.trim() !== (anexo?.obs ?? "") && onMuda(juntarArquivos(lista, obs))}
            />
          </div>
        ))}
    </div>
  );
}

export function Itens({
  itens,
  check,
  onMuda,
  travado,
  auto,
  anexos,
  pasta,
  onAnexos,
  embaixo,
}: {
  itens: { id: string; nome: string; quem?: string; doc?: boolean; obs?: boolean }[];
  check: Checklist;
  onMuda: (c: Checklist) => void;
  travado?: boolean;
  auto?: Record<string, ItemAuto>;
  /** itens com doc: true ganham campo de anexo; anexar marca o item */
  anexos?: Anexos;
  pasta?: Pasta;
  onAnexos?: (a: Anexos, c: Checklist) => void;
  /** o que fica logo abaixo de um item, como os documentos que o provam */
  embaixo?: Record<string, ReactNode>;
}) {
  return (
    <ul className="divide-y divide-linha">
      {itens.map((i) => {
        const f = check[i.id];
        const a = auto?.[i.id];
        return (
          <li key={i.id}>
            <label className={cx("flex min-h-11 items-center gap-3 py-1.5", travado ? "cursor-default" : "cursor-pointer")}>
              <input
                type="checkbox"
                className="size-[18px] shrink-0 accent-carvao"
                checked={!!f}
                disabled={travado}
                aria-readonly={!!a || undefined}
                aria-describedby={a ? `${i.id}-auto` : undefined}
                onChange={(e) => {
                  if (a) return explicarItem(a, !!f);
                  const n = { ...check };
                  if (e.target.checked) n[i.id] = acao().feito();
                  else delete n[i.id];
                  onMuda(n);
                }}
              />
              <span className={cx("flex-1", f && "text-cinza")}>{i.nome}</span>
              {!a && <span className="text-right text-[12px] text-cinza">{f ? `${f.por}, ${brHora(f.em)}` : i.quem}</span>}
            </label>
            {a && (
              <div id={`${i.id}-auto`} className="pb-2 pl-[30px] text-[12px] leading-relaxed text-cinza">
                <p className="font-medium text-carvao">{a.texto}</p>
                {a.regra && <p>{a.regra}</p>}
                {a.falta && a.falta.length > 0 && (
                  <ul className="mt-1 list-disc pl-4 text-carvao">
                    {a.falta.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                )}
                {a.ir && !f && (
                  <button type="button" className="mt-1 flex min-h-11 items-center font-medium text-carvao underline underline-offset-4" onClick={a.ir.faz}>
                    {a.ir.nome}
                  </button>
                )}
                {a.href && (
                  <a href={a.href} className="mt-1 inline-flex min-h-11 items-center font-medium text-carvao underline underline-offset-4">
                    {a.link ?? "Abrir"}
                  </a>
                )}
              </div>
            )}
            {embaixo?.[i.id] && <div className="pb-3 sm:pl-[30px]">{embaixo[i.id]}</div>}
            {i.doc && pasta && onAnexos && (
              <div className="pb-2 pl-[30px]">
                <Anexar
                  anexo={anexos?.[i.id]}
                  pasta={pasta}
                  rotulo={i.nome}
                  travado={travado}
                  comObs={i.obs}
                  onMuda={(x) => {
                    const n = { ...anexos, [i.id]: x };
                    if (!x) delete n[i.id];
                    onAnexos(n, x && !f ? { ...check, [i.id]: acao().feito() } : check);
                  }}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export interface Barra {
  nome: string;
  valor: number;
  rotulo?: string;
  nota?: string;
}
/** Barras horizontais de uma série só, com o valor escrito na ponta */
export function Barras({ dados, vazio = "Sem dados ainda." }: { dados: Barra[]; vazio?: string }) {
  const max = Math.max(...dados.map((d) => d.valor), 0);
  if (!dados.length || max <= 0) return <p className="text-[13px] text-cinza">{vazio}</p>;
  return (
    <ul className="space-y-2.5">
      {dados.map((d) => (
        <li key={d.nome} title={d.nota ?? `${d.nome}: ${d.rotulo ?? d.valor}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="truncate">{d.nome}</span>
            <span className="tabular-nums font-medium">{d.rotulo ?? d.valor}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-linha">
            {/* a barra muda de tamanho só com transform: trocar o filtro faz ela crescer ou encolher, sem piscar */}
            <div
              className="h-full w-full origin-left rounded-full bg-carvao transition-transform duration-[250ms] ease-[var(--ease-saida)]"
              style={{ transform: `scaleX(${Math.max(d.valor > 0 ? 0.015 : 0, d.valor / max)})` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Colunas por mês, uma série só */
export function Colunas({ dados, formato }: { dados: { nome: string; valor: number }[]; formato: (v: number) => string }) {
  const max = Math.max(...dados.map((d) => d.valor), 1);
  return (
    <ul className="flex items-end gap-2">
      {dados.map((d, i) => (
        <li key={d.nome} className="group flex min-w-0 flex-1 flex-col items-center" title={`${d.nome}: ${formato(d.valor)}`}>
          <span className={cx("mb-1 whitespace-nowrap text-[11px] tabular-nums group-hover:visible", i === dados.length - 1 ? "font-semibold" : "invisible")}>
            {formato(d.valor)}
          </span>
          <div className="flex h-28 w-full items-end justify-center border-b border-carvao">
            <div
              className={cx(
                "h-full w-full max-w-9 origin-bottom rounded-t-[4px] transition-transform duration-[250ms] ease-[var(--ease-saida)] group-hover:bg-carvao",
                i === dados.length - 1 ? "bg-carvao" : "bg-nevoa",
              )}
              style={{ transform: `scaleY(${Math.max(d.valor > 0 ? 0.02 : 0, d.valor / max)})` }}
            />
          </div>
          <span className="mt-1 text-[11px] text-cinza">{d.nome}</span>
        </li>
      ))}
    </ul>
  );
}

export function Busca({ valor, onMuda, placeholder = "Buscar" }: { valor: string; onMuda: (v: string) => void; placeholder?: string }) {
  return <input type="search" className="campo sm:max-w-xs" value={valor} onChange={(e) => onMuda(e.target.value)} placeholder={placeholder} aria-label={placeholder} />;
}

export function Escolha<T extends string>({
  valor,
  onMuda,
  opcoes,
  rotulo,
  className,
}: {
  valor: T;
  onMuda: (v: T) => void;
  opcoes: { id: T; nome: string }[];
  rotulo: string;
  className?: string;
}) {
  return (
    <select
      className={cx("campo max-w-full max-sm:min-w-[44%] max-sm:flex-1 sm:w-auto", className)}
      value={valor}
      onChange={(e) => onMuda(e.target.value as T)}
      aria-label={rotulo}
    >
      {opcoes.map((o) => (
        <option key={o.id} value={o.id}>
          {o.nome}
        </option>
      ))}
    </select>
  );
}

export function Copiar({ texto, children, pequeno = true }: { texto: string; children: ReactNode; pequeno?: boolean }) {
  const [ok, setOk] = useState(false);
  return (
    <Botao
      pequeno={pequeno}
      disabled={!texto}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setOk(true);
          setTimeout(() => setOk(false), 1600);
        } catch {
          acao().avisar("O navegador não deixou copiar. Selecione o texto e copie na mão.", "erro");
        }
      }}
    >
      {ok ? <Check aria-hidden className="size-4 shrink-0" /> : <Copy aria-hidden className="size-4 shrink-0" />}
      {ok ? "Copiado" : children}
    </Botao>
  );
}

export function ListaInfo({ itens }: { itens: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(96px,auto)_1fr] gap-x-4 sm:gap-x-5 gap-y-1.5 text-[13px]">
      {itens.map(([k, v], i) => (
        // o mesmo rótulo pode repetir ("Contato" do inquilino e do proprietário)
        // biome-ignore lint/suspicious/noArrayIndexKey: a lista é fixa; a posição completa a chave
        <div key={`${i}-${k}`} className="contents">
          <dt className="text-cinza">{k}</dt>
          <dd className="min-w-0 break-words">{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export { cx };
