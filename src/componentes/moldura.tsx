"use client";
import {
  BadgeCheck,
  BookUser,
  Building2,
  CalendarCheck,
  ChartColumn,
  Check,
  CircleCheck,
  ClipboardList,
  Droplets,
  FilePen,
  FileText,
  Files,
  Gavel,
  Handshake,
  House,
  HousePlus,
  IdCard,
  Info,
  Key,
  KeyRound,
  Landmark,
  ListTodo,
  type LucideIcon,
  Megaphone,
  Menu,
  Moon,
  Newspaper,
  Plug,
  Radar,
  Receipt,
  RotateCw,
  Scale,
  Settings,
  ShieldCheck,
  SquareKanban,
  Star,
  TrendingUp,
  TriangleAlert,
  UserCog,
  UserPlus,
  UsersRound,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { pendenciasDe } from "@/lib/hoje";
import { PERFIS } from "@/lib/regras";
import { acao, aoMudarEmOutraAba, enviar, esquecerEsteAparelho, leadsSoAqui, nomeAtual, useSarto } from "@/lib/store";
import { MENU, podeVer, vePagina } from "@/lib/telas";
import type { Perfil, Sessao } from "@/lib/tipos";
import { BuscaGeral } from "./busca";
import { Logo } from "./logo";
import { TrocarSenha } from "./senha";
import { avisarQueVai, Botao, Confirmar, cx, useNasce } from "./ui";

const SEM_ACESSO: string[] = [];

/** Um ícone por tela, como no JetImob e no Aloed: ajuda a achar a seção de relance */
const ICONES: Record<string, LucideIcon> = {
  "/": House,
  "/aprovacoes": BadgeCheck,
  "/captacao": HousePlus,
  "/locacao/funil": Key,
  "/leads": UsersRound,
  "/carteira": Star,
  "/lancamentos": Building2,
  "/varredura": Radar,
  "/corretores": IdCard,
  "/locacao": FileText,
  "/locacao/cobrancas": Receipt,
  "/locacao/encargos": Droplets,
  "/locacao/relatorios": ChartColumn,
  "/locacao/resultado": TrendingUp,
  "/locacao/contratacao": SquareKanban,
  "/locacao/atendimento": Wrench,
  "/locacao/obrigacoes": Landmark,
  "/pos-venda": ClipboardList,
  "/pos-venda/contrato": FilePen,
  "/vendidos": Handshake,
  "/certidoes": ShieldCheck,
  "/minutas": Files,
  "/despejos": Gavel,
  "/consulta": Newspaper,
  "/financeiro": Wallet,
  "/marketing": Megaphone,
  "/rotina": CalendarCheck,
  "/pessoas": BookUser,
  "/senhas": KeyRound,
  "/custos": Plug,
  "/pendencias": ListTodo,
  "/usuarios": UserCog,
  "/config": Settings,
};

function Navegacao({ onIr }: { onIr?: () => void }) {
  const path = usePathname();
  const perfil = useSarto((s) => s.perfil);
  const acessos = useSarto((s) => s.sessao?.acessos ?? SEM_ACESSO);
  const dados = useSarto((s) => s.dados);
  const regras = useSarto((s) => s.regras);
  const n = pendenciasDe(perfil, dados, regras).reduce((a, p) => a + (p.aprovar ? (p.qtd ?? 1) : 0), 0);
  return (
    <nav aria-label="Seções" className="rolagem-escura flex-1 overflow-y-auto px-5 pb-6">
      {MENU.map((g) => {
        const itens = g.itens.filter((i) => vePagina(perfil, acessos, i));
        if (!itens.length) return null;
        return (
          <div key={g.grupo || "topo"} className="mt-5">
            {g.grupo && <p className="mb-1 text-[11px] uppercase tracking-wide text-nevoa">#{g.grupo}</p>}
            <ul>
              {itens.map((i) => {
                const on = path === i.href;
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      onClick={() => {
                        onIr?.();
                        if (on) avisarQueVai();
                      }}
                      aria-current={on ? "page" : undefined}
                      className={cx(
                        "-mx-2 flex min-h-11 items-center justify-between gap-2 rounded-xl px-3 transition-colors lg:min-h-9",
                        on ? "bg-papel font-semibold text-carvao shadow-[0_1px_2px_rgb(0_0_0/0.3)]" : "text-papel/85 hover:bg-tecido",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        {(() => {
                          const I = ICONES[i.href];
                          return I ? <I aria-hidden className={cx("size-4 shrink-0", on ? "text-carvao" : "text-papel/60")} /> : null;
                        })()}
                        <span>{i.nome}</span>
                      </span>
                      {i.href === "/aprovacoes" && n > 0 && (
                        <span className={cx("min-w-5 rounded-full px-1.5 text-center text-[12px] tabular-nums", on ? "bg-carvao text-papel" : "bg-papel text-carvao")}>{n}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

const ATALHO: Record<Perfil, { href: string; nome: string; icone: LucideIcon }> = {
  socios: { href: "/varredura", nome: "Varredura", icone: Radar },
  comercial: { href: "/varredura", nome: "Varredura", icone: Radar },
  locacao: { href: "/locacao", nome: "Locação", icone: KeyRound },
  juridico: { href: "/certidoes", nome: "Certidões", icone: Scale },
  marketing: { href: "/marketing", nome: "Marketing", icone: UserPlus },
  corretor: { href: "/leads", nome: "Leads", icone: UserPlus },
  administrativo: { href: "/financeiro", nome: "Financeiro", icone: Wallet },
};

/** Ao alcance do polegar: o que mais se abre, e o menu inteiro */
function BarraInferior({ menu, onMenu }: { menu: boolean; onMenu: () => void }) {
  const path = usePathname();
  const perfil = useSarto((s) => s.perfil);
  const acessos = useSarto((s) => s.sessao?.acessos ?? SEM_ACESSO);
  const atalho = podeVer(perfil, ATALHO[perfil].href, acessos) ? ATALHO[perfil] : null;
  const itens = [
    { href: "/", nome: "Início", icone: House },
    atalho,
    podeVer(perfil, "/aprovacoes", acessos) ? { href: "/aprovacoes", nome: "Aprovações", icone: CircleCheck } : null,
  ].filter((x) => x !== null);
  const estilo = (on: boolean) =>
    cx(
      "flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] transition-colors",
      on ? "bg-tecido font-semibold text-papel" : "text-nevoa",
    );
  return (
    <nav
      aria-label="Atalhos"
      className="escuro nao-imprime fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-40 flex rounded-[1.25rem] bg-carvao p-1 shadow-[var(--shadow-flutua)] lg:hidden"
    >
      {itens.map(({ href, nome, icone: I }) => {
        const on = !menu && path === href;
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined} className={estilo(on)} onClick={() => menu && onMenu()}>
            <I size={20} aria-hidden strokeWidth={on ? 2.3 : 1.8} />
            {nome}
          </Link>
        );
      })}
      <button type="button" className={estilo(menu)} aria-expanded={menu} aria-controls="menu-celular" onClick={onMenu}>
        {menu ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden strokeWidth={1.8} />}
        {menu ? "Fechar" : "Menu"}
      </button>
    </nav>
  );
}

/** Liga e desliga o modo escuro neste aparelho; a troca é um cruzamento curto (sem ele, com movimento reduzido) */
function Tema() {
  const [escuro, setEscuro] = useState(false);
  useEffect(() => setEscuro(document.documentElement.dataset.tema === "escuro"), []);
  const trocar = () => {
    const novo = !escuro;
    const aplica = () => {
      if (novo) document.documentElement.dataset.tema = "escuro";
      else delete document.documentElement.dataset.tema;
      setEscuro(novo);
    };
    const seguro = location.protocol === "https:" ? "; secure" : "";
    // biome-ignore lint/suspicious/noDocumentCookie: o cookieStore ainda falta em parte dos navegadores; o valor é fixo, sem nada vindo de fora
    document.cookie = `sarto-tema=${novo ? "escuro" : "claro"}; path=/; max-age=31536000; samesite=lax${seguro}`;
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(aplica);
    else aplica();
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={escuro}
      onClick={trocar}
      className="mt-3 flex min-h-11 w-full items-center gap-2 rounded-xl border border-tecido px-3 text-[13px] text-papel/85 hover:bg-tecido lg:min-h-9"
    >
      <Moon size={15} aria-hidden />
      <span className="flex-1 text-left">Modo escuro</span>
      <span aria-hidden className={cx("relative h-5 w-9 rounded-full transition-colors duration-200", escuro ? "bg-papel" : "bg-tecido")}>
        <span
          className={cx(
            "absolute top-0.5 left-0.5 size-4 rounded-full transition-transform duration-200 ease-[var(--ease-saida)]",
            escuro ? "translate-x-4 bg-carvao" : "bg-nevoa",
          )}
        />
      </span>
    </button>
  );
}

function Sair() {
  const [conf, setConf] = useState(false);
  const r = useRef<HTMLFormElement>(null);
  const comLogin = useSarto((s) => !!s.sessao);
  const sair = async () => {
    // com login, a cópia deste navegador sai junto: a próxima pessoa não vê nada de quem saiu
    if (comLogin) await esquecerEsteAparelho();
    r.current?.submit();
  };
  return (
    <form ref={r} method="post" action="/sair" className="mt-3">
      <button
        type="button"
        onClick={() => (comLogin && leadsSoAqui() ? setConf(true) : void sair())}
        className="min-h-11 w-full rounded-xl border border-tecido text-[13px] text-papel/85 hover:bg-tecido lg:min-h-9"
      >
        Sair deste aparelho
      </button>
      <Confirmar
        aberta={conf}
        titulo="Sair e apagar os leads deste aparelho?"
        texto={`${leadsSoAqui()} lead(s) ainda não foram para o JetImob e moram só aqui. Ao sair, eles somem deste aparelho.`}
        sim="Sair mesmo assim"
        onNao={() => setConf(false)}
        onSim={() => void sair()}
      />
    </form>
  );
}

function QuemSou() {
  const perfil = useSarto((s) => s.perfil);
  const usuarioId = useSarto((s) => s.usuarioId);
  const usuarios = useSarto((s) => s.dados.usuarios);
  const sessao = useSarto((s) => s.sessao);
  if (sessao)
    return (
      <div className="border-t border-tecido px-5 py-4 text-[12px] text-nevoa">
        Entrou como
        <p className="mt-0.5 truncate text-[14px] font-medium text-papel">{sessao.nome}</p>
        <p className="truncate">{PERFIS[sessao.perfil].area}</p>
        <Tema />
        <Sair />
      </div>
    );
  const ativos = usuarios.filter((u) => u.ativo);
  const valor = ativos.some((u) => u.id === usuarioId) ? `u:${usuarioId}` : `p:${perfil}`;
  return (
    <div className="border-t border-tecido px-5 py-4 text-[12px] text-nevoa">
      <label className="block">
        Usando como
        <select
          className="mt-1 block min-h-11 w-full rounded-xl border border-tecido bg-carvao px-3 text-[14px] text-papel lg:min-h-9"
          value={valor}
          onChange={(e) => {
            const [t, id] = e.target.value.split(":");
            if (t === "u") acao().setUsuario(id);
            else acao().setPerfil(id as Perfil);
          }}
        >
          {ativos.map((u) => (
            <option key={u.id} value={`u:${u.id}`}>
              {u.nome} ({PERFIS[u.perfil].area})
            </option>
          ))}
          {(Object.keys(PERFIS) as Perfil[])
            .filter((p) => !ativos.some((u) => u.perfil === p) || valor === `p:${p}`)
            .map((p) => (
              <option key={p} value={`p:${p}`}>
                {PERFIS[p].nome} ({PERFIS[p].area})
              </option>
            ))}
        </select>
      </label>
      <Tema />
      <Sair />
    </div>
  );
}

function SemPermissao() {
  const nome = useSarto(nomeAtual);
  return (
    <div className="py-16 text-center">
      <p className="text-[18px] font-semibold">Esta seção não faz parte do perfil de {nome}.</p>
      <p className="mx-auto mt-2 max-w-md text-cinza">Um dos sócios ou o administrativo pode mudar o perfil em Usuários.</p>
      <Link href="/" className="mt-4 inline-flex min-h-11 items-center underline underline-offset-4">
        Voltar ao início
      </Link>
    </div>
  );
}

function Aviso() {
  const a = useSarto((s) => s.aviso);
  const [vis, setVis] = useState(false);
  const r = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!a) return;
    setVis(true);
    // com Desfazer, o aviso fica mais tempo: dá para ler, pensar e voltar atrás
    const t = setTimeout(() => setVis(false), a.tom === "erro" || a.desfazer ? 6500 : 3200);
    return () => clearTimeout(t);
  }, [a]);
  const desfazer = a && vis ? a.desfazer : undefined;
  const voltar = useCallback(() => {
    if (!desfazer) return;
    setVis(false);
    desfazer();
    acao().avisar("Desfeito.");
  }, [desfazer]);
  // Ctrl+Z (⌘Z no Mac) desfaz enquanto o aviso está na tela, fora de um campo de texto
  useEffect(() => {
    if (!desfazer) return;
    const tecla = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || e.shiftKey) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      voltar();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [desfazer, voltar]);
  // a gaveta aberta fica na camada de cima da página: o aviso entra nessa camada depois dela, por cima
  useEffect(() => {
    const el = r.current;
    if (!el || typeof el.showPopover !== "function") return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (a && vis) el.showPopover();
  }, [a, vis]);
  return (
    <div
      ref={r}
      popover="manual"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-auto bottom-[calc(84px+env(safe-area-inset-bottom))] m-0 w-full overflow-visible border-0 bg-transparent p-0 lg:bottom-5"
    >
      {a && vis && (
        <div className="flex justify-center px-4">
          <div
            className={cx(
              "escuro revela flex max-w-full items-center gap-2 rounded-full py-2.5 pl-5 text-papel shadow-[var(--shadow-flutua)]",
              a.tom === "erro" ? "bg-erro" : "bg-carvao",
              desfazer ? "pr-1.5" : "pr-5",
            )}
          >
            {a.tom === "erro" ? (
              <TriangleAlert size={16} aria-hidden className="shrink-0" />
            ) : a.tom === "dica" ? (
              <Info size={16} aria-hidden className="shrink-0" />
            ) : (
              <Check size={16} aria-hidden className="shrink-0" />
            )}
            <span className="min-w-0">{a.texto}</span>
            {desfazer && (
              <button
                type="button"
                onClick={voltar}
                title="Ctrl+Z"
                className="pointer-events-auto -my-1.5 ml-1 min-h-11 shrink-0 rounded-full px-4 font-semibold underline decoration-nevoa underline-offset-4 hover:bg-tecido"
              >
                Desfazer
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Com login por pessoa, quem entrou vem do servidor antes de a tela abrir. false: foi para a entrada. */
async function lerSessao(): Promise<boolean> {
  try {
    const r = await fetch("/api/conta", { cache: "no-store" });
    if (r.status === 401) {
      window.location.replace("/entrar");
      return false;
    }
    if (r.ok) {
      const j = (await r.json()) as { login: boolean; eu?: Sessao };
      acao().setSessao(j.login && j.eu ? j.eu : null);
    }
  } catch {
    // sem rede: abre com a cópia deste navegador
  }
  return true;
}

function PrimeiroAcesso() {
  const nome = useSarto((s) => s.sessao?.nome ?? "");
  return (
    <div className="mx-auto max-w-sm py-8">
      <p className="text-[13px] font-semibold uppercase tracking-wide text-cinza">Primeiro acesso de {nome.split(" ")[0]}</p>
      <h1 className="mt-1 mb-6 text-[24px] font-semibold leading-tight">Crie a sua senha</h1>
      <TrocarSenha primeira />
    </div>
  );
}

export function Moldura({ children }: { children: React.ReactNode }) {
  const [pronto, setPronto] = useState(false);
  const [menu, setMenu] = useState(false);
  const camadaMenu = useRef<HTMLDivElement>(null);
  // o menu do celular nasce do botão Menu, lá embaixo
  useNasce(camadaMenu, menu);
  const path = usePathname();
  const perfil = useSarto((s) => s.perfil);
  const sessao = useSarto((s) => s.sessao);

  // menu aberto: a página de trás não rola e Esc fecha
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.documentElement.style.overflow = "hidden";
    window.addEventListener("keydown", esc);
    return () => {
      document.documentElement.style.overflow = "";
      window.removeEventListener("keydown", esc);
    };
  }, [menu]);

  useEffect(() => {
    Promise.resolve(useSarto.persist.rehydrate())
      .then(lerSessao)
      .then((ok) => {
        if (!ok) return;
        setPronto(true);
        if (!useSarto.getState().sessao?.trocarSenha) void acao().conectar();
      });
    // outra aba mudou os dados: recarrega para não sobrescrever
    const pararDeOuvir = aoMudarEmOutraAba(() => void useSarto.persist.rehydrate());
    // com o banco: ao sair da aba, sobe o que falta; ao voltar e a cada minuto, lê o que os outros mudaram
    const aba = () => (document.visibilityState === "hidden" ? void enviar(true) : void acao().conectar());
    const minuto = setInterval(() => document.visibilityState === "visible" && void acao().conectar(), 60000);
    const sair = () => void enviar(true);
    document.addEventListener("visibilitychange", aba);
    window.addEventListener("pagehide", sair);
    return () => {
      pararDeOuvir();
      document.removeEventListener("visibilitychange", aba);
      window.removeEventListener("pagehide", sair);
      clearInterval(minuto);
    };
  }, []);

  return (
    <div className="moldura min-h-dvh lg:pl-[252px]">
      <aside className="escuro nao-imprime fixed inset-y-0 left-0 hidden w-[252px] flex-col bg-carvao text-papel lg:flex">
        <Link href="/" className="block px-5 pb-1 pt-6" aria-label="Painel Sarto, início">
          <Logo className="h-9" />
        </Link>
        {pronto && (
          <div className="px-5 pt-3 pb-2">
            <BuscaGeral />
          </div>
        )}
        {pronto && <Navegacao />}
        {pronto && <QuemSou />}
      </aside>

      <div className="escuro nao-imprime sticky top-0 z-30 flex items-center bg-carvao px-4 pt-[env(safe-area-inset-top)] text-papel lg:hidden">
        <Link href="/" aria-label="Painel Sarto, início" className="flex min-h-13 items-center">
          <Logo className="h-7" />
        </Link>
        {pronto && <BuscaGeral compacto />}
      </div>
      {menu && pronto && (
        <div
          ref={camadaMenu}
          id="menu-celular"
          className="nasce escuro fixed inset-x-0 top-0 bottom-0 z-40 flex flex-col bg-carvao pt-[env(safe-area-inset-top)] pb-[calc(76px+env(safe-area-inset-bottom))] text-papel lg:hidden"
        >
          <Navegacao onIr={() => setMenu(false)} />
          <QuemSou />
        </div>
      )}
      {pronto && <BarraInferior menu={menu} onMenu={() => setMenu(!menu)} />}

      <main key={path} className="mx-auto max-w-[1240px] px-4 pt-6 pb-[calc(100px+env(safe-area-inset-bottom))] sm:px-8 sm:pt-9 lg:pb-9">
        {!pronto ? (
          <p className="py-20 text-center text-cinza">Abrindo o painel…</p>
        ) : sessao?.trocarSenha ? (
          <PrimeiroAcesso />
        ) : podeVer(perfil, path, sessao?.acessos) ? (
          children
        ) : (
          <SemPermissao />
        )}
      </main>
      <Aviso />
    </div>
  );
}

export function ErroTela({ onRepetir }: { onRepetir: () => void }) {
  return (
    <div className="py-16 text-center">
      <p className="text-[18px] font-semibold">Esta tela falhou ao abrir.</p>
      <p className="mx-auto mt-2 max-w-md text-cinza">Os dados continuam salvos neste navegador. Tente de novo; se repetir, exporte o backup em Configurações.</p>
      <div className="mt-4 flex justify-center gap-2">
        <Botao tom="cheio" onClick={onRepetir} icone={RotateCw}>
          Tentar de novo
        </Botao>
      </div>
    </div>
  );
}
