"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { brHora } from "@/lib/datas";
import { num } from "@/lib/formato";
import { acao, CHAVE_COLETAS, useSarto } from "@/lib/store";
import { type Bruto, mesclar, normalizar, type PedidoBusca } from "@/lib/varredura";
import { Botao } from "./ui";

interface Estado {
  ligada?: boolean;
  falta?: string[];
  rodando?: boolean;
  prontas?: { id: string; inicio: string }[];
  falhou?: boolean;
  gasto?: number;
  teto?: number;
  erro?: string;
}

async function ler(u: string, init?: RequestInit) {
  const r = await fetch(u, { cache: "no-store", ...init });
  if (!/json/.test(r.headers.get("content-type") ?? "")) throw new Error("Entre de novo no painel");
  const j = await r.json();
  if (j.erro) throw new Error(j.erro);
  return j;
}

/** Inicia, acompanha e traz a varredura, sem sair do painel. Com `pedido`, busca nos portais com os filtros da tela. */
export function Coleta({ pedido }: { pedido?: PedidoBusca }) {
  const [s, setS] = useState<Estado | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [lendo, setLendo] = useState(false);
  const trava = useRef(false);

  const atualizar = useCallback(async () => {
    try {
      const e: Estado = await ler("/api/coleta");
      setS(e);
      if (trava.current) return;
      const lidas: string[] = JSON.parse(localStorage.getItem(CHAVE_COLETAS) ?? "[]");
      const novas = (e.prontas ?? []).filter((r) => !lidas.includes(r.id));
      if (novas.length) {
        trava.current = true;
        setLendo(true);
        let novos = 0;
        let baixaram = 0;
        try {
          for (const { id } of novas) {
            const todos: unknown[] = [];
            for (let o = 0; o < 4000; o += 400) {
              const { itens } = await ler(`/api/coleta?rodada=${id}&offset=${o}`);
              todos.push(...itens);
              if (itens.length < 400) break;
            }
            const st = useSarto.getState();
            const r = mesclar(
              st.dados.anuncios,
              todos.map(normalizar).filter((x): x is Bruto => !!x),
              st.regras.padraoCidade,
            );
            useSarto.setState({ dados: { ...st.dados, anuncios: r.lista } });
            novos += r.novos;
            baixaram += r.baixaram;
            lidas.push(id);
            localStorage.setItem(CHAVE_COLETAS, JSON.stringify(lidas.slice(-60)));
          }
          acao().registrar("Varredura", `${novos} novos, ${baixaram} baixaram de preço`);
          acao().avisar(`Varredura: ${novos} novos, ${baixaram} baixaram de preço`);
        } finally {
          trava.current = false;
          setLendo(false);
        }
      }
    } catch (x) {
      setS((a) => ({ ...a, erro: x instanceof Error ? x.message : "Sem conexão" }));
    }
  }, []);

  useEffect(() => {
    atualizar();
  }, [atualizar]);
  useEffect(() => {
    if (!s?.rodando) return;
    const t = setInterval(atualizar, 10000);
    return () => clearInterval(t);
  }, [s?.rodando, atualizar]);

  const varrer = async (p?: PedidoBusca) => {
    setOcupado(true);
    try {
      const r = await ler("/api/coleta", { method: "POST", ...(p ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pedido: p }) } : {}) });
      if (r.motivo) acao().avisar(r.motivo, r.ok ? "ok" : "erro");
      await atualizar();
    } catch (x) {
      acao().avisar(x instanceof Error ? x.message : "Não consegui iniciar", "erro");
    }
    setOcupado(false);
  };

  const ultima = s?.prontas?.at(-1);
  return (
    <section className="rounded-[var(--radius-cartao)] mb-7 flex flex-wrap items-center justify-between gap-4 bg-linho px-5 py-4" aria-live="polite">
      <div className="text-[13px]">
        {!s ? (
          "Consultando a varredura…"
        ) : s.erro ? (
          <span className="text-erro">{s.erro}</span>
        ) : !s.ligada ? (
          <span>
            <b className="font-semibold">Varredura desligada.</b> Falta na Vercel: {s.falta?.join(" e ")}.
          </span>
        ) : lendo ? (
          "Trazendo os anúncios…"
        ) : s.rodando ? (
          "Varrendo ZAP e OLX. Pode sair desta tela: o resultado entra sozinho quando você voltar."
        ) : (
          <>
            <b className="font-semibold">{ultima ? `Última varredura: ${brHora(ultima.inicio)}` : "Nenhuma varredura ainda"}</b>
            <span className="block text-cinza">
              Roda sozinha toda segunda às 5h: ZAP, Viva Real e OLX em Anápolis, venda e aluguel, sem filtro. Com filtros na tela, dá para buscar mais na OLX. Uso do mês: US${" "}
              {num(s.gasto ?? 0, 2)} de {num(s.teto ?? 5, 0)}.
            </span>
            {s.falhou && <span className="block text-erro">A tentativa mais recente falhou.</span>}
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {pedido && (pedido.modelo || pedido.empreendimento || pedido.min || pedido.max) && (
          <Botao disabled={!s?.ligada || s.rodando || lendo || ocupado} onClick={() => varrer(pedido)}>
            Buscar com esses filtros
          </Botao>
        )}
        <Botao tom="cheio" disabled={!s?.ligada || s.rodando || lendo || ocupado} onClick={() => varrer()}>
          {s?.rodando ? "Varrendo…" : "Varrer agora"}
        </Botao>
      </div>
    </section>
  );
}
