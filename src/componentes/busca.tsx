"use client";
import { ChevronRight, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { buscarTudo } from "@/lib/busca";
import { useSarto } from "@/lib/store";
import { podeVer } from "@/lib/telas";
import { avisarQueVai, Gaveta, Vazio } from "./ui";

/**
 * O termo da busca geral passa para a tela escolhida pela memória da página, não pelo endereço:
 * nome e CPF não vão para o histórico do navegador nem para o registro do servidor.
 */
let pendente: { href: string; termo: string } | null = null;

/** O texto da busca de uma tela; chega preenchido quando ela foi aberta pela busca geral */
export function useBusca(href: string): [string, (v: string) => void] {
  const [q, setQ] = useState(() => {
    if (pendente?.href !== href) return "";
    const t = pendente.termo;
    pendente = null;
    return t;
  });
  return [q, setQ];
}

/** Ctrl+K (⌘K no Mac) abre a busca de qualquer tela */
export function BuscaGeral({ escuro = true, compacto = false }: { escuro?: boolean; compacto?: boolean }) {
  const [aberta, setAberta] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      // há um botão no menu do computador e outro no topo do celular: só o que está na tela atende o atalho
      if (!botao.current?.offsetParent) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAberta(true);
      }
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);
  return (
    <>
      <button
        ref={botao}
        type="button"
        onClick={() => setAberta(true)}
        aria-label="Buscar em todo o painel"
        title="Buscar (Ctrl+K)"
        className={
          compacto
            ? "ml-auto flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-tecido/20"
            : `flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-[14px] ${escuro ? "bg-white/10 text-nevoa hover:bg-white/15" : "bg-tecido"}`
        }
      >
        <Search size={compacto ? 20 : 16} aria-hidden />
        {!compacto && (
          <>
            <span className="flex-1">Buscar</span>
            <kbd className="rounded border border-white/20 px-1.5 text-[11px]">Ctrl K</kbd>
          </>
        )}
      </button>
      {aberta && <Painel onFecha={() => setAberta(false)} />}
    </>
  );
}

function Painel({ onFecha }: { onFecha: () => void }) {
  const [termo, setTermo] = useState("");
  const dados = useSarto((s) => s.dados);
  const perfil = useSarto((s) => s.perfil);
  const acessos = useSarto((s) => s.sessao?.acessos);
  const router = useRouter();
  const campo = useRef<HTMLInputElement>(null);
  const id = useId();
  const secoes = useMemo(() => buscarTudo(dados, termo, (href) => podeVer(perfil, href, acessos)), [dados, termo, perfil, acessos]);
  // a gaveta abre (showModal) depois deste efeito e põe o foco no primeiro botão: o campo pega o foco no quadro seguinte
  useEffect(() => {
    const q = requestAnimationFrame(() => campo.current?.focus());
    return () => cancelAnimationFrame(q);
  }, []);

  const ir = (href: string) => {
    pendente = { href, termo: termo.trim() };
    onFecha();
    avisarQueVai();
    router.push(href);
  };

  return (
    <Gaveta aberta titulo="Buscar em todo o painel" sub="Contratos, captações, vendas, leads, pessoas, financeiro e o resto das seções" onFecha={onFecha}>
      <label htmlFor={id} className="sr-only">
        O que procurar
      </label>
      <input
        id={id}
        ref={campo}
        type="search"
        className="campo w-full"
        placeholder="Nome, CPF, telefone, imóvel, código…"
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && secoes[0]) ir(secoes[0].href);
        }}
      />
      <div className="mt-4 space-y-5" aria-live="polite">
        {termo.trim().length < 2 ? (
          <p className="text-[13px] text-cinza">Digite pelo menos duas letras. A busca ignora acento e acha cada palavra em qualquer ordem.</p>
        ) : secoes.length === 0 ? (
          <Vazio>Nada encontrado com “{termo.trim()}” nas telas que você pode abrir.</Vazio>
        ) : (
          secoes.map((s) => (
            <section key={s.nome}>
              <h3 className="mb-1 text-[12px] font-semibold tracking-wide text-cinza uppercase">
                {s.nome} <span className="font-normal normal-case">({s.total})</span>
              </h3>
              <ul className="divide-y divide-linha">
                {s.achados.map((a) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => ir(s.href)} className="flex min-h-11 w-full items-center gap-2 py-2 text-left hover:bg-tecido">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{a.titulo}</span>
                        {a.detalhe && <span className="block truncate text-[12px] text-cinza">{a.detalhe}</span>}
                      </span>
                      <ChevronRight size={16} aria-hidden className="shrink-0 text-cinza" />
                    </button>
                  </li>
                ))}
              </ul>
              {s.total > s.achados.length && (
                <button type="button" onClick={() => ir(s.href)} className="mt-1 min-h-11 text-[13px] font-medium underline underline-offset-4">
                  Ver os {s.total} em {s.nome}
                </button>
              )}
            </section>
          ))
        )}
      </div>
    </Gaveta>
  );
}
