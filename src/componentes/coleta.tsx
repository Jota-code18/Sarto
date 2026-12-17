"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { estimarBusca, limitesPermitidos } from "@/lib/custoVarredura";
import { brHora, hoje } from "@/lib/datas";
import { brl, num } from "@/lib/formato";
import { marcarSaidos, type PedidoAvulso, planoAvulso, TAMANHOS_AVULSA, type Tamanho, totalAvulso } from "@/lib/planoVarredura";
import { acao, CHAVE_COLETAS, useSarto } from "@/lib/store";
import { anunciosMudados, type Bruto, mesclar, normalizar, type PedidoBusca, type PortalBusca } from "@/lib/varredura";
import { Botao } from "./ui";

interface Estado {
  ligada?: boolean;
  falta?: string[];
  rodando?: boolean;
  prontas?: { id: string; inicio: string; pedida?: boolean; inteira?: { portal: PortalBusca; negocio: "venda" | "aluguel"; limite: number } }[];
  falhou?: boolean;
  gasto?: number;
  teto?: number;
  /** o que a busca com filtro pode gastar sem tirar das varreduras de segunda */
  paraBuscas?: number;
  /** o que sobra do crédito do mês, contando o das varreduras de segunda */
  livreNoMes?: number;
  /** o tamanho medido de cada busca, para a tela estimar a varredura avulsa */
  tamanhos?: Record<string, Tamanho>;
  /** o limite da conta na Apify, quando é menor que o APIFY_TETO_MES */
  limiteConta?: number;
  tetoPedido?: number;
  pago?: boolean;
  erro?: string;
}

async function ler(u: string, init?: RequestInit) {
  const r = await fetch(u, { cache: "no-store", ...init });
  if (!/json/.test(r.headers.get("content-type") ?? "")) throw new Error("Entre de novo no painel");
  const j = await r.json();
  if (j.erro) throw new Error(j.erro);
  return j;
}

/** Há filtro para levar aos portais: sem nenhum, a busca seria a própria varredura da cidade */
const temFiltro = (p: PedidoBusca) => !!(p.portais?.length || p.modelo || p.empreendimento || p.bairro || p.min || p.max || p.quartos || p.areaMin || p.areaMax);

/**
 * Inicia, acompanha e traz a varredura, sem sair do painel: a da cidade e a busca com os filtros da tela.
 * `onChegaram` recebe as rodadas que trouxeram imóveis novos, para a tela mostrar só eles.
 */
export function useColeta(onChegaram?: (rodadas: string[], novos: number) => void) {
  const [s, setS] = useState<Estado | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [lendo, setLendo] = useState(false);
  const trava = useRef(false);
  // por ref: a função da tela muda a cada desenho e não deve refazer a consulta
  const chegaram = useRef(onChegaram);
  chegaram.current = onChegaram;

  const atualizar = useCallback(async () => {
    try {
      const e: Estado = await ler("/api/coleta");
      setS(e);
      // lê por cima do que veio do banco: antes disso, juntaria numa cópia velha e gravaria por cima
      if (trava.current || useSarto.getState().banco === "conectando") return;
      const lidas: string[] = JSON.parse(localStorage.getItem(CHAVE_COLETAS) ?? "[]");
      const novas = (e.prontas ?? []).filter((r) => !lidas.includes(r.id));
      if (novas.length) {
        trava.current = true;
        setLendo(true);
        let novos = 0;
        let baixaram = 0;
        let sairam = 0;
        const trouxeram: string[] = [];
        try {
          for (const { id, inteira } of novas) {
            const todos: unknown[] = [];
            for (let o = 0; o < 20000; o += 400) {
              const { itens } = await ler(`/api/coleta?rodada=${id}&offset=${o}`);
              todos.push(...itens);
              if (itens.length < 400) break;
            }
            const st = useSarto.getState();
            const r = mesclar(
              st.dados.anuncios,
              todos.map(normalizar).filter((x): x is Bruto => !!x),
              st.regras.padraoCidade,
              undefined,
              id,
            );
            // veio menos que o limite: a rodada trouxe o portal inteiro, e o que faltou saiu do ar
            const s = inteira && todos.length < inteira.limite ? marcarSaidos(r.lista, inteira.portal, inteira.negocio, hoje()) : { lista: r.lista, sairam: 0 };
            sairam += s.sairam;
            // pelo varios: o que mudou vai para o banco, e todos veem a mesma lista
            const mudados = anunciosMudados(st.dados.anuncios, s.lista);
            if (mudados.length) acao().varios("anuncios", mudados);
            novos += r.novos;
            if (r.novos) trouxeram.push(id);
            baixaram += r.baixaram;
            lidas.push(id);
            localStorage.setItem(CHAVE_COLETAS, JSON.stringify(lidas.slice(-60)));
          }
          const saidos = sairam ? `, ${sairam} saíram do ar` : "";
          acao().registrar("Varredura", `${novos} novos, ${baixaram} baixaram de preço${saidos}`);
          acao().avisar(
            novos || sairam ? `Varredura: ${novos} imóveis novos, ${baixaram} baixaram de preço${saidos}` : "Varredura: nenhum imóvel novo. Os que vieram já estavam na lista.",
          );
          if (trouxeram.length) chegaram.current?.(trouxeram, novos);
        } finally {
          trava.current = false;
          setLendo(false);
        }
      }
    } catch (x) {
      setS((a) => ({ ...a, erro: x instanceof Error ? x.message : "Sem conexão" }));
    }
  }, []);

  // e de novo quando o banco termina de carregar
  const banco = useSarto((x) => x.banco);
  useEffect(() => {
    if (banco !== "conectando") atualizar();
  }, [atualizar, banco]);
  useEffect(() => {
    if (!s?.rodando) return;
    const t = setInterval(atualizar, 10000);
    return () => clearInterval(t);
  }, [s?.rodando, atualizar]);

  const enviar = async (corpo: object) => {
    setOcupado(true);
    try {
      const r = await ler("/api/coleta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      if (r.motivo) acao().avisar(r.motivo, r.ok ? "ok" : "erro");
      await atualizar();
    } catch (x) {
      acao().avisar(x instanceof Error ? x.message : "Não consegui iniciar", "erro");
    }
    setOcupado(false);
  };

  const varrer = (p: PedidoBusca) => enviar({ pedido: p });
  const varrerAvulsa = (a: PedidoAvulso) => enviar({ avulsa: a });

  const livre = !!s?.ligada && !s.rodando && !lendo && !ocupado;
  return { s, lendo, ocupado, livre, varrer, varrerAvulsa };
}
export type ColetaViva = ReturnType<typeof useColeta>;

const usd = (x: number) => `US$ ${num(x, 2)}`;
const mil = (x: number) => (x >= 1000 ? `${num(x / 1000, x % 1000 ? 1 : 0)} mil` : num(x));

/** O que vai para os portais, em palavras: "Venda · Apartamento · Jundiaí · até R$ 500 mil" */
function resumoDoPedido(p: PedidoBusca): string {
  return [
    p.negocio === "aluguel" ? "Aluguel" : "Venda",
    p.modelo,
    p.empreendimento,
    p.bairro,
    p.min && p.max ? `${brl(p.min, false)} a ${brl(p.max, false)}` : p.min ? `a partir de ${brl(p.min, false)}` : p.max ? `até ${brl(p.max, false)}` : "",
    p.quartos ? `${p.quartos}+ quartos` : "",
    p.areaMin && p.areaMax ? `${p.areaMin} a ${p.areaMax} m²` : p.areaMin ? `a partir de ${p.areaMin} m²` : p.areaMax ? `até ${p.areaMax} m²` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Varredura com os filtros da lista, na hora. Antes de rodar mostra quantos anúncios cada portal deve trazer
 * e quanto isso custa, pelo que as varreduras recentes acharam com os mesmos filtros; a reserva é o máximo
 * que a Apify pode cobrar. O servidor refaz a conta e não passa do teto do mês.
 */
function ComFiltros({ c, pedido, s }: { c: ColetaViva; pedido: PedidoBusca; s: Estado }) {
  const { livre, ocupado, varrer } = c;
  const anuncios = useSarto((x) => x.dados.anuncios);
  const pago = !!s.pago;
  const [limite, setLimite] = useState<number | null>(null);
  const idLimite = useId();
  const opcoes = limitesPermitidos(pago);
  const p = { ...pedido, limite: limite && opcoes.some((n) => n === limite) ? limite : undefined };
  const e = estimarBusca(p, pago, anuncios, hoje());
  const sobra = s.paraBuscas ?? Math.max(0, (s.teto ?? 0) - (s.gasto ?? 0));
  // o servidor roda os portais em ordem enquanto a reserva couber; a tela mostra o mesmo
  let reservado = 0;
  const cabe = e.portais.map((x) => {
    const ok = reservado + x.reserva <= sobra;
    if (ok) reservado += x.reserva;
    return ok;
  });
  const nenhum = !cabe.some(Boolean);
  return (
    <>
      <div className="max-w-60">
        <label htmlFor={idLimite} className="mb-1 block text-[12px] font-medium">
          Até quantos anúncios por portal
        </label>
        <select id={idLimite} className="campo" value={e.limite} onChange={(x) => setLimite(Number(x.target.value))}>
          {opcoes.map((n) => (
            <option key={n} value={n}>
              {num(n)}
            </option>
          ))}
        </select>
      </div>
      <ul className="space-y-1 text-[13px]">
        {e.portais.map((x, i) => (
          <li key={x.id} className={cabe[i] ? "" : "text-cinza line-through"}>
            <b className="font-semibold">{x.nome}:</b>{" "}
            {x.temHistorico
              ? `cerca de ${mil(x.previstos)} anúncios (${num(x.parecidos)} na última varredura)`
              : `sem varredura recente, conta com até ${mil(x.previstos)} anúncios`}
            , gasto provável {usd(x.provavel)}, no máximo {usd(x.reserva)}
            {!cabe[i] && " (não cabe: o resto do crédito é das varreduras de segunda)"}
          </li>
        ))}
      </ul>
      <p className="text-[13px]">
        <b className="font-semibold">Estimativa: {usd(e.provavel)}</b>, no máximo {usd(e.reserva)}. Livre para buscas no mês: {usd(sobra)}.
      </p>
      <Botao tom="cheio" carregando={ocupado} disabled={!ocupado && (!livre || nenhum)} onClick={() => varrer({ ...p, limite: e.limite })}>
        Varrer com esses filtros
      </Botao>
    </>
  );
}

const PORTAIS_AVULSA: { id: PortalBusca; nome: string }[] = [
  { id: "olx", nome: "OLX" },
  { id: "zap", nome: "ZAP" },
  { id: "vivareal", nome: "Viva Real" },
];
const NEGOCIOS_AVULSA = [
  { id: "venda", nome: "Venda" },
  { id: "aluguel", nome: "Aluguel" },
] as const;
const alterna = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);

/** Como a varredura está: a última, o uso do mês e o que impede de varrer */
function Situacao({ c }: { c: ColetaViva }) {
  const { s, lendo } = c;
  const ultima = s?.prontas?.at(-1);
  if (!s) return <p className="text-[13px] text-cinza">Consultando a varredura…</p>;
  if (s.erro) return <p className="text-[13px] text-erro">{s.erro}</p>;
  if (!s.ligada) return <p className="text-[13px]">Varredura desligada. Falta na Vercel: {s.falta?.join(" e ")}.</p>;
  return (
    <div className="text-[13px] text-cinza">
      {lendo
        ? "Trazendo os anúncios…"
        : s.rodando
          ? "Varrendo os portais. Pode sair desta tela: o resultado entra sozinho quando você voltar."
          : `${ultima ? `Última varredura: ${brHora(ultima.inicio)}` : "Nenhuma varredura ainda"}. Uso do mês: US$ ${num(s.gasto ?? 0, 2)} de ${num(s.teto ?? 5, 0)}.`}
      {s.falhou && <span className="block text-erro">A tentativa mais recente falhou.</span>}
      {s.limiteConta !== undefined && (
        <span className="block text-erro">
          A conta da Apify está limitada a US$ {num(s.limiteConta, 2)} por mês, abaixo dos US$ {num(s.tetoPedido ?? 0, 0)} combinados. O painel usa esse limite até ele subir na
          Apify, em Billing, Limits.
        </span>
      )}
    </div>
  );
}

/**
 * O único lugar de varrer: a cidade inteira nos portais e negócios escolhidos, ou só o que bate com os
 * filtros da lista, logo abaixo. Mostra o custo antes de rodar, com a mesma conta do servidor.
 */
export function VarrerPortais({ c, pedido }: { c: ColetaViva; pedido: PedidoBusca }) {
  const { s } = c;
  const id = useId();
  const [escolha, setEscolha] = useState<"cidade" | "filtros" | null>(null);
  const filtrado = temFiltro(pedido);
  // com filtro na lista, a varredura sugere os mesmos filtros; quem quer a cidade inteira troca
  const modo = filtrado ? (escolha ?? "filtros") : "cidade";
  return (
    <section className="rounded-[var(--radius-cartao)] mb-6 space-y-3 border border-linha bg-giz px-5 py-4" aria-label="Varrer os portais" aria-live="polite">
      <div>
        <h2 className="text-[15px] font-semibold">Varrer os portais</h2>
        <Situacao c={c} />
      </div>
      {s?.ligada && (
        <>
          {filtrado && (
            <fieldset className="flex flex-wrap gap-x-5">
              <legend className="text-[12px] font-medium">O que varrer</legend>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px]">
                <input type="radio" name={`${id}-modo`} checked={modo === "filtros"} onChange={() => setEscolha("filtros")} />
                Só com os filtros da lista ({resumoDoPedido(pedido)})
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px]">
                <input type="radio" name={`${id}-modo`} checked={modo === "cidade"} onChange={() => setEscolha("cidade")} />A cidade inteira
              </label>
            </fieldset>
          )}
          {modo === "filtros" ? <ComFiltros c={c} pedido={pedido} s={s} /> : <CidadeInteira c={c} s={s} />}
          {!s.pago && <p className="text-[13px] text-cinza">No crédito gratuito a varredura vai só na OLX. Com o plano pago, também no ZAP e no Viva Real.</p>}
        </>
      )}
    </section>
  );
}

/** A cidade inteira, sem filtro: OLX, ZAP e Viva Real, venda e aluguel, o portal inteiro ou os N mais novos */
function CidadeInteira({ c, s }: { c: ColetaViva; s: Estado }) {
  const { livre, ocupado, varrerAvulsa } = c;
  const id = useId();
  const [portais, setPortais] = useState<PortalBusca[]>(["olx"]);
  const [negocios, setNegocios] = useState<("venda" | "aluguel")[]>(["venda"]);
  const [tamanho, setTamanho] = useState(0);
  const [telefone, setTelefone] = useState(false);
  const [usarSegundas, setUsarSegundas] = useState(false);
  const pago = !!s.pago;
  const escolhidos = pago ? portais : portais.filter((p) => p === "olx");
  const itens = planoAvulso({ portais: escolhidos, negocios, tamanho, telefone }, s.tamanhos ?? {});
  const t = totalAvulso(itens);
  const paraBuscas = s.paraBuscas ?? 0;
  const livreNoMes = s.livreNoMes ?? Math.max(0, (s.teto ?? 0) - (s.gasto ?? 0));
  const passaDoMes = t.reserva > livreNoMes;
  const tiraDasSegundas = !passaDoMes && t.reserva > paraBuscas;
  const pode = livre && itens.length > 0 && !passaDoMes && (!tiraDasSegundas || usarSegundas);
  const caixa = "flex min-h-11 cursor-pointer items-center gap-2 text-[13px]";
  return (
    <>
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        <fieldset className="flex flex-wrap gap-x-4">
          <legend className="text-[12px] font-medium">Portais</legend>
          {PORTAIS_AVULSA.map((p) => (
            <label key={p.id} className={caixa}>
              <input type="checkbox" checked={escolhidos.includes(p.id)} disabled={!pago && p.id !== "olx"} onChange={() => setPortais(alterna(portais, p.id))} />
              {p.nome}
            </label>
          ))}
        </fieldset>
        <fieldset className="flex flex-wrap gap-x-4">
          <legend className="text-[12px] font-medium">Negócio</legend>
          {NEGOCIOS_AVULSA.map((n) => (
            <label key={n.id} className={caixa}>
              <input type="checkbox" checked={negocios.includes(n.id)} onChange={() => setNegocios(alterna(negocios, n.id))} />
              {n.nome}
            </label>
          ))}
        </fieldset>
        <div>
          <label htmlFor={`${id}-t`} className="block text-[12px] font-medium">
            Tamanho por portal
          </label>
          <select id={`${id}-t`} className="campo mt-1" value={tamanho} onChange={(e) => setTamanho(Number(e.target.value))}>
            {TAMANHOS_AVULSA.map((n) => (
              <option key={n} value={n}>
                {n ? `Os ${num(n)} mais novos` : "Inteiro"}
              </option>
            ))}
          </select>
        </div>
      </div>
      {escolhidos.includes("olx") && (
        <label className={caixa}>
          <input type="checkbox" checked={telefone} onChange={() => setTelefone(!telefone)} />
          OLX com telefone do dono (lê a descrição de cada anúncio, quase o triplo do preço)
        </label>
      )}
      {itens.length ? (
        <ul className="space-y-1 text-[13px]">
          {itens.map((i) => (
            <li key={i.id}>
              <b className="font-semibold">{i.nome}:</b> {i.inteiro ? "inteiro" : `os ${num(i.limite)} mais novos`}, cerca de {num(Math.min(i.limite, i.estimado))} anúncios
              {i.medido ? "" : " (estimado)"}, gasto provável {usd(i.custo)}, no máximo {usd(i.reserva)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-cinza">Escolha pelo menos um portal e um negócio.</p>
      )}
      <p className="text-[13px]">
        <b className="font-semibold">Total: {usd(t.custo)}</b>, no máximo {usd(t.reserva)}. Crédito livre no mês: {usd(livreNoMes)}, dos quais {usd(paraBuscas)} fora das varreduras
        de segunda.
      </p>
      {passaDoMes && <p className="text-[13px] text-erro">Não cabe no crédito do mês. Diminua o tamanho ou tire um portal.</p>}
      {tiraDasSegundas && (
        <label className={caixa}>
          <input type="checkbox" checked={usarSegundas} onChange={() => setUsarSegundas(!usarSegundas)} />
          Pode usar {usd(t.reserva - paraBuscas)} do dinheiro das próximas varreduras de segunda
        </label>
      )}
      <Botao tom="cheio" carregando={ocupado} disabled={!ocupado && !pode} onClick={() => varrerAvulsa({ portais: escolhidos, negocios, tamanho, telefone, usarSegundas })}>
        Varrer agora
      </Botao>
    </>
  );
}
