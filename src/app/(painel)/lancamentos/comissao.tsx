"use client";
import { Ban, HandCoins } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";
import { CampoNumero } from "@/componentes/formulario";
import { Botao, Confirmar, Fita, Nota, Selo } from "@/componentes/ui";
import { agora, br, hoje } from "@/lib/datas";
import { areasVisiveis } from "@/lib/fin/acesso";
import { type ComissaoLancada, type Comissoes, comissaoDa, impedeComissao, MAX_VEZES, parcelasDaComissao, regraDa } from "@/lib/fin/comissao";
import { reais } from "@/lib/fin/dinheiro";
import { brl } from "@/lib/formato";
import { situacaoReserva } from "@/lib/reservas";
import { acao, enviar, useSarto } from "@/lib/store";
import type { Empreendimento, ReservaLancamento } from "@/lib/tipos";

/** a comissão é do financeiro: só para quem vê a área Vendas dele; o servidor confere de novo */
export const useVeComissao = () => useSarto((s) => areasVisiveis(s.perfil, s.sessao?.acessos ?? []).includes("vendas"));

async function pedir<T>(url: string, corpo?: unknown): Promise<T> {
  const r = await fetch(url, {
    method: corpo ? "POST" : "GET",
    cache: "no-store",
    headers: corpo ? { "Content-Type": "application/json" } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const j = (await r.json().catch(() => ({}))) as T & { erro?: string };
  if (!r.ok) throw Object.assign(new Error(j.erro ?? "Não consegui falar com o financeiro."), { status: r.status });
  return j;
}
const frase = (e: unknown) => (e instanceof Error ? e.message.replace(/[^.]$/, "$&.") : "Não consegui falar com o financeiro.");

/** O que já está no financeiro, lido do servidor ao abrir: a tela não supõe o que foi lançado ou recebido */
export function useComissoes(ligado: boolean) {
  const [estado, setEstado] = useState<{ dados: Comissoes | null; erro: string }>({ dados: null, erro: "" });
  const ler = useCallback(async () => {
    if (!ligado) return;
    try {
      setEstado({ dados: await pedir<Comissoes>("/api/financeiro/comissao"), erro: "" });
    } catch (e) {
      setEstado((s) => ({ dados: s.dados, erro: frase(e) }));
    }
  }, [ligado]);
  useEffect(() => {
    void ler();
  }, [ler]);
  return { ...estado, ler };
}

export const dinheiro = (centavos: number) => brl(reais(centavos));
const PAPEL = { corretor: "Corretor", gestor: "Gestor" } as const;

/** Uma parcela no financeiro: quanto, quando, se entrou e a quem a Sarto repassa */
function Parcela({ p, hoje: h }: { p: ComissaoLancada; hoje: string }) {
  const atrasada = !p.recebida && p.vencimento < h;
  return (
    <li className="py-2 text-[14px]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="tabular-nums">{br(p.vencimento)}</span>
        <span className="flex items-center gap-2">
          <b className="font-semibold tabular-nums">{dinheiro(p.valor)}</b>
          <Selo tom={p.recebida ? "ok" : atrasada ? "erro" : "neutro"}>{p.recebida ? "Recebida" : atrasada ? "Atrasada" : "A receber"}</Selo>
        </span>
      </div>
      <ul className="text-[12px] text-cinza">
        {p.repasses.map((x) => (
          <li key={x.papel}>
            {PAPEL[x.papel]}, {x.nome}: <span className="tabular-nums">{dinheiro(x.valor)}</span>
            {x.pago ? ", pago" : p.recebida ? ", a pagar" : ""}
          </li>
        ))}
      </ul>
    </li>
  );
}

/**
 * A comissão da venda: quanto dá, o que falta para lançar e, depois de lançada, o que entrou e o que falta. Os
 * valores são calculados de novo no servidor, com a reserva que está no banco.
 */
export function ComissaoDaReserva({ e, r, naoSalva }: { e: Empreendimento; r: ReservaLancamento; naoSalva: boolean }) {
  const ve = useVeComissao();
  const corretores = useSarto((s) => s.dados.corretores);
  const { dados, erro, ler } = useComissoes(ve);
  const [vezes, setVezes] = useState(Math.min(Math.max(r.entradaVezes || 1, 1), MAX_VEZES));
  const [primeiro, setPrimeiro] = useState(hoje);
  const [indo, setIndo] = useState(false);
  const [cancela, setCancela] = useState(false);
  const ids = useId();
  const lancadas = dados?.reservas[r.id] ?? [];
  const noFinanceiro = lancadas.length > 0;

  // o lembrete da reserva acompanha o que o servidor diz: some da lista de pendências quando a comissão entrou
  useEffect(() => {
    if (!dados || noFinanceiro === !!r.comissaoEm) return;
    const atual = acao().dados.reservas.find((x) => x.id === r.id);
    if (atual) acao().salvar("reservas", { ...atual, comissaoEm: noFinanceiro ? agora() : undefined });
  }, [dados, noFinanceiro, r.id, r.comissaoEm]);

  const s = situacaoReserva(r, agora());
  const promessa = s === "promessa";
  if (!ve) return promessa ? <p className="text-[13px] text-cinza">A comissão desta venda é lançada por quem tem o acesso de financeiro.</p> : null;
  if (!noFinanceiro && !["confirmada", "paga", "promessa"].includes(s)) return null;

  const regra = regraDa(e);
  const d = comissaoDa(r, regra);
  const corretor = corretores.find((c) => c.id === r.corretorId) ?? null;
  const impede = impedeComissao({ reserva: r, empreendimento: e, corretor }, []);
  const certo = Number.isInteger(vezes) && vezes >= 1 && vezes <= MAX_VEZES && !!primeiro;
  const parcelas = certo && d.total ? parcelasDaComissao(d, vezes, primeiro) : [];
  const recebidas = lancadas.filter((p) => p.recebida);
  const soma = (ps: ComissaoLancada[]) => ps.reduce((t, p) => t + p.valor, 0);

  const mandar = async (corpo: Record<string, unknown>, feito: string) => {
    setIndo(true);
    try {
      for (let tentativa = 1; ; tentativa++) {
        // a promessa e o corretor precisam estar no banco antes: o servidor calcula com o que está lá
        await enviar();
        try {
          await pedir("/api/financeiro", { ...corpo, reservaId: r.id });
          break;
        } catch (x) {
          if ((x as { status?: number }).status !== 409 || tentativa > 1) throw x;
          await new Promise((ok) => setTimeout(ok, 1500));
        }
      }
      acao().avisar(feito, "ok");
    } catch (x) {
      acao().avisar(frase(x), "erro");
    } finally {
      await ler();
      setIndo(false);
    }
  };

  return (
    <section aria-label="Comissão" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[13px] font-semibold uppercase tracking-wide">Comissão</h3>
        {noFinanceiro && (
          <Selo tom={recebidas.length === lancadas.length ? "ok" : "neutro"}>{recebidas.length === lancadas.length ? "Recebida por inteiro" : "No financeiro"}</Selo>
        )}
      </div>

      {erro && (
        <Nota tom="alerta">
          <span className="flex flex-wrap items-center justify-between gap-2">
            {erro}
            <Botao pequeno onClick={() => void ler()}>
              Tentar de novo
            </Botao>
          </span>
        </Nota>
      )}

      {!noFinanceiro && d.total > 0 && (
        <p className="text-[14px]">
          {regra.pct.toLocaleString("pt-BR")}% do preço da unidade: <b className="font-semibold tabular-nums">{dinheiro(d.total)}</b>.{" "}
          <span className="text-cinza">
            Corretor {dinheiro(d.corretor)}, gestor {dinheiro(d.gestor)}, Sarto {dinheiro(d.sarto)}.
          </span>
        </p>
      )}
      {!noFinanceiro && dados && impede && <p className="text-[13px] text-cinza">{impede}</p>}

      {!noFinanceiro && dados && !impede && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${ids}v`} className="mb-1 block text-[12px] font-medium">
                Em quantas parcelas a Sarto recebe
              </label>
              <CampoNumero id={`${ids}v`} valor={vezes} onMuda={setVezes} />
              <p className="mt-1 text-[12px] text-cinza">As mesmas da entrada do cliente, uma por mês.</p>
            </div>
            <div>
              <label htmlFor={`${ids}d`} className="mb-1 block text-[12px] font-medium">
                Primeiro recebimento
              </label>
              <input id={`${ids}d`} type="date" className="campo" value={primeiro} onChange={(x) => setPrimeiro(x.target.value)} />
            </div>
          </div>
          {!certo && <p className="text-[13px] text-erro">Informe a data e de 1 a {MAX_VEZES} parcelas.</p>}
          {parcelas.length > 1 && (
            <ul className="max-h-60 divide-y divide-linha overflow-y-auto rounded-[var(--radius-campo)] border border-linha px-3" aria-label="Parcelas da comissão">
              {parcelas.map((p) => (
                <li key={p.vencimento} className="flex justify-between gap-3 py-2 text-[14px] tabular-nums">
                  <span>{br(p.vencimento)}</span>
                  <span>{dinheiro(p.total)}</span>
                </li>
              ))}
            </ul>
          )}
          {naoSalva && <p className="text-[13px] text-cinza">Salve a reserva antes de lançar: a comissão usa o que está salvo.</p>}
          <Botao
            tom="cheio"
            icone={HandCoins}
            carregando={indo}
            falta={naoSalva ? "Salve a reserva antes de lançar." : [!certo && (primeiro ? `em quantas parcelas a Sarto recebe, de 1 a ${MAX_VEZES}` : "primeiro recebimento")]}
            onClick={() => void mandar({ acao: "comissao", vezes, primeiro }, "Comissão lançada no financeiro.")}
          >
            Lançar no financeiro
          </Botao>
        </>
      )}

      {noFinanceiro && (
        <>
          <div>
            <Fita parte={soma(recebidas)} total={soma(lancadas)} />
            <p className="mt-1 text-[13px] text-cinza tabular-nums">
              {dinheiro(soma(recebidas))} recebidos de {dinheiro(soma(lancadas))}
            </p>
          </div>
          <ul className="divide-y divide-linha" aria-label="Parcelas da comissão">
            {lancadas.map((p) => (
              <Parcela key={p.vencimento} p={p} hoje={hoje()} />
            ))}
          </ul>
          <p className="text-[13px] text-cinza">
            O recebimento é marcado no{" "}
            <Link className="underline underline-offset-4" href="/financeiro">
              Financeiro
            </Link>
            , em Mês (novo). Corretor e gestor só são pagos depois que a parcela entra.
          </p>
          {dados?.podeCancelar && recebidas.length < lancadas.length && (
            <Botao tom="texto" icone={Ban} carregando={indo} onClick={() => setCancela(true)}>
              Cancelar o que falta receber
            </Botao>
          )}
        </>
      )}

      <Confirmar
        aberta={cancela}
        titulo="Cancelar a comissão a receber?"
        texto={`${dinheiro(soma(lancadas) - soma(recebidas))} saem do que a Sarto tem a receber, com os repasses dessas parcelas. O que já entrou continua como está.`}
        sim="Cancelar a comissão"
        onSim={() => {
          setCancela(false);
          void mandar({ acao: "cancelarComissao" }, "Comissão a receber cancelada.");
        }}
        onNao={() => setCancela(false)}
      />
    </section>
  );
}
