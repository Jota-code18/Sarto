"use client";
import { Check } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { cx } from "./ui";

export interface SecaoDoIndice {
  /** o id do elemento na página */
  id: string;
  nome: string;
  /** contagem curta, como "2 de 5" */
  nota?: string;
  feito?: boolean;
  /** o que falta ali, dito ao leitor de tela; aparece como um ponto */
  falta?: string;
  /** parte de uma seção maior */
  dentro?: boolean;
}

/** Quem rola de verdade: o miolo da gaveta, não a janela */
function rolagemDe(el: HTMLElement | null): HTMLElement {
  for (let p = el?.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p;
  return document.documentElement;
}

/** Leva a uma seção de ComIndice, parando logo abaixo do índice quando ele fica em cima */
export function irPara(id: string) {
  const alvo = document.getElementById(id);
  if (!alvo) return;
  const nav = alvo.closest("[data-com-indice]")?.querySelector("nav");
  const rolagem = rolagemDe(alvo);
  const aoLado = !nav || nav.offsetWidth < rolagem.clientWidth / 2;
  alvo.focus({ preventScroll: true });
  rolagem.scrollTo({
    top: rolagem.scrollTop + alvo.getBoundingClientRect().top - rolagem.getBoundingClientRect().top - (aoLado ? 20 : nav.offsetHeight + 12),
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
}

/**
 * Página comprida com o índice sempre à vista: em tela larga ele fica ao lado; no celular, vira uma
 * linha que rola de lado, presa no topo. Marca a seção que está na tela e leva a qualquer uma.
 * É a mesma peça no formulário e nos dois checklists.
 */
export function ComIndice({ rotulo, secoes, topo, children }: { rotulo: string; secoes: SecaoDoIndice[]; topo?: ReactNode; children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const [atual, setAtual] = useState("");
  /** a rolagem do clique não pode trocar a seção escolhida no caminho */
  const parado = useRef(0);
  const ids = secoes.map((s) => s.id).join(" ");

  useEffect(() => {
    const rolagem = rolagemDe(nav.current);
    const lista = ids.split(" ");
    let quadro = 0;
    const mede = () => {
      quadro = 0;
      // gaveta ainda fechada: tudo mede zero, e a última seção pareceria a da vez
      if (Date.now() < parado.current || !nav.current?.offsetWidth) return;
      // a seção da vez é a última que já passou da faixa de cima, logo abaixo do índice quando ele não está ao lado
      const n = nav.current;
      const linha = rolagem.getBoundingClientRect().top + (n && n.offsetWidth >= rolagem.clientWidth / 2 ? n.offsetHeight + 56 : 72);
      const passou = lista.filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY) <= linha);
      const noFim = rolagem.scrollTop > 0 && rolagem.scrollTop + rolagem.clientHeight >= rolagem.scrollHeight - 2;
      setAtual((noFim ? lista.at(-1) : passou.at(-1)) ?? lista[0] ?? "");
    };
    const pede = () => {
      quadro ||= requestAnimationFrame(mede);
    };
    mede();
    rolagem.addEventListener("scroll", pede, { passive: true });
    // a gaveta abre depois, e o conteúdo muda de altura
    const tamanho = new ResizeObserver(pede);
    if (nav.current) tamanho.observe(nav.current);
    return () => {
      tamanho.disconnect();
      rolagem.removeEventListener("scroll", pede);
      cancelAnimationFrame(quadro);
    };
  }, [ids]);

  // no celular, a seção da vez não pode ficar escondida na linha
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda quando a seção muda; a medida vem da tela
  useEffect(() => {
    const l = lista.current;
    const b = l?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!l || !b) return;
    if (b.offsetLeft < l.scrollLeft || b.offsetLeft + b.offsetWidth > l.scrollLeft + l.clientWidth) l.scrollLeft = b.offsetLeft - (l.clientWidth - b.offsetWidth) / 2;
    if (b.offsetTop < l.scrollTop || b.offsetTop + b.offsetHeight > l.scrollTop + l.clientHeight) l.scrollTop = b.offsetTop - (l.clientHeight - b.offsetHeight) / 2;
  }, [atual]);

  const ir = (id: string) => {
    parado.current = Date.now() + 700;
    setAtual(id);
    irPara(id);
  };

  return (
    <div className="@container" data-com-indice>
      <div className="@3xl:grid @3xl:grid-cols-[12.5rem_minmax(0,1fr)] @3xl:gap-x-8">
        <nav
          ref={nav}
          aria-label={rotulo}
          className="sticky -top-6 z-10 -mx-5 mb-6 border-b border-linha bg-papel px-5 py-2 sm:-mx-7 sm:px-7 @3xl:top-0 @3xl:mx-0 @3xl:mb-0 @3xl:self-start @3xl:border-0 @3xl:p-0"
        >
          {topo && <div className="mb-1 @3xl:mb-3">{topo}</div>}
          <ul ref={lista} className="relative -mx-1 flex gap-1 overflow-x-auto @3xl:mx-0 @3xl:max-h-[calc(100dvh-17rem)] @3xl:flex-col @3xl:gap-0 @3xl:overflow-y-auto">
            {secoes.map((s) => (
              <li key={s.id} className="shrink-0">
                <button
                  type="button"
                  aria-current={atual === s.id ? "true" : undefined}
                  className={cx(
                    "toque flex w-full items-center gap-1.5 rounded-full px-3 text-left text-[13px] leading-snug transition-colors hover:bg-linho hover:text-tinta @3xl:rounded-[var(--radius-campo)] @3xl:py-1.5",
                    s.dentro && "@3xl:pl-6",
                    atual === s.id ? "bg-linho font-medium text-tinta" : "text-cinza",
                  )}
                  onClick={() => ir(s.id)}
                >
                  <span className="@3xl:flex-1">{s.nome}</span>
                  {s.falta && <span className="size-1.5 shrink-0 rounded-full bg-erro" role="img" aria-label={s.falta} />}
                  {s.feito ? (
                    <Check className="size-3.5 shrink-0" role="img" aria-label="completo" />
                  ) : (
                    s.nota && <span className="shrink-0 text-[12px] font-normal tabular-nums text-cinza">{s.nota}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}

/** Uma seção do índice: recebe o foco quando se vai até ela, e o leitor de tela ouve o título */
export function SecaoComTitulo({ id, titulo, nota, children }: { id: string; titulo: string; nota?: string; children: ReactNode }) {
  const nome = useId();
  return (
    <section id={id} tabIndex={-1} aria-labelledby={nome} className="border-t border-linha pt-5 outline-none first:border-t-0 first:pt-0">
      <header className="mb-1 flex items-baseline justify-between gap-3">
        <h3 id={nome} className="text-[15px] font-semibold text-tinta">
          {titulo}
        </h3>
        {nota && <span className="shrink-0 text-[12px] tabular-nums text-cinza">{nota}</span>}
      </header>
      {children}
    </section>
  );
}
