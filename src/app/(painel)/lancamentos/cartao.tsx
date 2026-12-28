"use client";
import { Ban, ChartNoAxesColumn, ChevronDown, CircleCheck, Clock, LayoutGrid, Pencil, Plus, RefreshCw, TrendingUp, Upload, UserRound } from "lucide-react";
import { type ChangeEvent, type ReactNode, useEffect, useId, useState } from "react";
import { Dinheiro, Informacao } from "@/componentes/formulario";
import { Botao, Confirmar, cx, Escolha, estiloBotao, Gaveta, ListaInfo, Nota, Selo, type Tom, Vazio } from "@/componentes/ui";
import { useAgora } from "@/componentes/uso";
import { bate } from "@/lib/busca";
import { agora, br, brHora, hoje, prazo } from "@/lib/datas";
import { comDesconto, condicoesComDesconto, pctTexto } from "@/lib/descontos";
import {
  andares,
  FILTRO_VAZIO,
  type FiltroEspelho,
  grandeDemais,
  MARCAVEIS,
  marcarSituacao,
  menorValor,
  resumoDoEspelho,
  SITUACOES,
  type SituacaoAoVivo,
  type SituacaoNoEspelho,
  situacaoDa,
  tabelaDasAbas,
  temFiltro,
} from "@/lib/espelho";
import { brl, brlInteiro, mascaraDoc, num } from "@/lib/formato";
import { lerAbasXlsx } from "@/lib/planilha";
import { comPrecoDaUnidade, tabelaDaPlanta } from "@/lib/planta";
import { avisoDoRegistro, bloqueadaAte, filaDa, novaReserva, ocupa, resumoDasReservas, SITUACAO_RESERVA, situacaoReserva, valorFinal, vezDaFila } from "@/lib/reservas";
import { comOSite, lugarDaUnidade, type SiteDoLancamento } from "@/lib/siteLancamento";
import { acao } from "@/lib/store";
import { LIMITE_ARQUIVO, LIMITE_MB } from "@/lib/tipoArquivo";
import type { Empreendimento, ReservaLancamento, SituacaoUnidade, TabelaVendas, UnidadeVenda } from "@/lib/tipos";
import { TOM_RESERVA } from "./andamento";
import { FiltrosDoEspelho } from "./filtros";
import { type Leitura, useLeitura } from "./leitura";
import { MensagemAoCliente } from "./mensagem";
import { PlantaMarcada } from "./planta";
import { GavetaReserva } from "./reserva";
import { GavetaResultado } from "./resultado";
import { GavetaRitmo } from "./ritmo";
import { NovidadesDoLancamento, tabelaConferida } from "./site";

type ReservaNumerada = ReservaLancamento & { numero: number };

const COR: Record<SituacaoNoEspelho, string> = {
  livre: "bg-okf text-ok",
  reservada: "bg-alertaf text-alerta",
  vendida: "bg-errof text-erro",
  indisponivel: "bg-linho text-cinza",
  "sem-leitura": "border border-dashed border-linha text-cinza",
};
const ICONE = { reservada: Clock, vendida: CircleCheck, indisponivel: Ban } as const;
const TOM: Record<SituacaoNoEspelho, Tom> = { livre: "ok", reservada: "alerta", vendida: "erro", indisponivel: "neutro", "sem-leitura": "neutro" };
const LEITURA = 2 * 60_000;
/** a tabela e as plantas mudam pouco: basta conferir de vez em quando */
const LEITURA_DO_SITE = 30 * 60_000;
const FOLGA_DO_SITE = 10 * 60_000;

const dinheiro = (v: number) => brl(v, !Number.isInteger(v));
const m2 = (v: number) => (v ? `${num(v, 2)} m²` : "");

/**
 * Um lançamento: nome, resumo sempre à vista e, aberto pela setinha, o espelho por andar com filtros.
 * Cada card lê a própria situação ao vivo.
 */
export function CartaoLancamento({
  e,
  grava,
  aberto,
  onAlterna,
  onEditar,
  onMontar,
  reservas,
  gravaReservas,
  reservaInicial,
}: {
  e: Empreendimento;
  grava: boolean;
  aberto: boolean;
  onAlterna: (aberto: boolean) => void;
  onEditar: () => void;
  onMontar: () => void;
  /** as reservas que a Sarto fez neste lançamento, numeradas */
  reservas: ReservaNumerada[];
  gravaReservas: boolean;
  /** vindo da busca geral: a reserva que abre ao chegar */
  reservaInicial?: string;
}) {
  const { salvar, avisar } = acao();
  const viva = useLeitura<SituacaoAoVivo>("/api/dados/situacao", e.id, e.fonteSituacao, LEITURA);
  const doSite = useLeitura<SiteDoLancamento>("/api/dados/site", e.id, e.fonteTour, LEITURA_DO_SITE, FOLGA_DO_SITE);
  const instante = useAgora();
  const corpo = useId();
  const [filtro, setFiltro] = useState<FiltroEspelho>(FILTRO_VAZIO);
  const [q, setQ] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  const [trocar, setTrocar] = useState<{ tabela: TabelaVendas; avisos: string[] } | null>(null);
  const [lendoArquivo, setLendoArquivo] = useState(false);
  const [resultado, setResultado] = useState(false);
  const [ritmo, setRitmo] = useState(false);
  const [reservaEd, setReservaEd] = useState<ReservaLancamento | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: só na chegada pela busca geral
  useEffect(() => {
    const r = reservaInicial && reservas.find((x) => x.id === reservaInicial);
    if (r) setReservaEd(r);
  }, [reservaInicial]);

  const aoVivo = e.fonteSituacao ? viva.dados : null;
  const resumo = resumoDoEspelho(e, aoVivo);
  const pisos = aberto
    ? andares(e, aoVivo, filtro)
        .map((a) => ({ ...a, unidades: a.unidades.filter((u) => bate(q, u.n, u.tipologia, u.vista)) }))
        .filter((a) => a.unidades.length)
    : [];
  const mostradas = pisos.reduce((s, a) => s + a.unidades.length, 0);
  const filtrando = temFiltro(filtro) || !!q;
  const menor = filtrando
    ? menorValor(
        pisos.flatMap((a) => a.unidades),
        filtro,
      )
    : 0;
  const unidade = e.tabela?.unidades.find((u) => u.n === aberta) ?? null;
  const site = e.fonteTour ? doSite.dados : null;
  const lugar = unidade && site ? lugarDaUnidade(site.plantas, unidade) : null;
  const descontos = condicoesComDesconto(e.descontos);
  const daSarto = new Map(reservas.filter((r) => ocupa(r) !== null).map((r) => [r.unidade, r]));
  const somaReservas = resumoDasReservas(reservas);
  const reservar = (n = "") => {
    setAberta(null);
    setReservaEd(novaReserva(e.id, hoje(), n));
  };
  const abrirReserva = (r: ReservaLancamento) => {
    setAberta(null);
    setResultado(false);
    setReservaEd(r);
  };

  const gravar = (novo: Empreendimento, aviso: string, tom: "ok" | "dica" = "ok") => {
    if (grandeDemais(novo)) return avisar("A tabela ficou grande demais para gravar. Confira se o arquivo é só a tabela de vendas.", "erro");
    salvar("empreendimentos", novo);
    avisar(aviso, tom);
  };
  const gravarTabela = (tabela: TabelaVendas, avisos: string[]) =>
    gravar({ ...e, tabela, planta: undefined }, [`Tabela ${tabela.versao || "nova"} com ${tabela.unidades.length} unidades.`, ...avisos].join(" "), avisos.length ? "dica" : "ok");

  const aplicarSite = (s: SiteDoLancamento) => gravar(comOSite(e, s), s.tabela ? `Tabela ${s.tabela.versao || "nova"} do site no painel.` : "Condições com desconto atualizadas.");

  const lerTabela = async (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    ev.target.value = "";
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) return avisar("Envie a tabela em Excel (.xlsx).", "erro");
    if (f.size > LIMITE_ARQUIVO) return avisar(`O arquivo passa de ${LIMITE_MB} MB. Envie só a tabela de vendas.`, "erro");
    setLendoArquivo(true);
    try {
      const r = tabelaDasAbas(await lerAbasXlsx(await f.arrayBuffer()), f.name, agora());
      if ("erro" in r) return avisar(r.erro, "erro");
      if (e.tabela) setTrocar(r);
      else gravarTabela(r.tabela, r.avisos);
    } catch {
      avisar("Não consegui ler o arquivo. Abra no Excel, salve como .xlsx e envie de novo.", "erro");
    } finally {
      setLendoArquivo(false);
    }
  };

  const marcar = (u: UnidadeVenda, s: SituacaoUnidade) => gravar(marcarSituacao(e, u.n, s), `Unidade ${u.n}: ${SITUACOES[s].toLowerCase()}.`);

  const mudarPreco = (u: UnidadeVenda, valor: number | null) => {
    if (!e.planta) return;
    const planta = comPrecoDaUnidade(e.planta, u.n, valor);
    gravar({ ...e, planta, tabela: tabelaDaPlanta(planta, agora()) }, valor ? `Unidade ${u.n}: preço salvo.` : `Unidade ${u.n}: volta ao preço do m².`);
  };

  const subir = (
    <label className={cx(estiloBotao(), "cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-carvao", lendoArquivo && "pointer-events-none opacity-60")}>
      <Upload size={16} aria-hidden /> {lendoArquivo ? "Lendo a planilha…" : e.tabela ? "Trocar pela planilha" : "Subir planilha (Excel)"}
      <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" disabled={lendoArquivo} onChange={lerTabela} />
    </label>
  );
  const verRitmo = e.fonteSituacao && (
    <Botao icone={TrendingUp} onClick={() => setRitmo(true)}>
      Ritmo de vendas
    </Botao>
  );
  const acoes = grava ? (
    <div className="flex flex-wrap gap-2">
      <Botao tom={e.tabela ? "linha" : "cheio"} icone={LayoutGrid} onClick={onMontar}>
        {e.planta ? "Ajustar a tabela" : "Montar a tabela"}
      </Botao>
      {subir}
      <Botao icone={Pencil} onClick={onEditar}>
        Editar cadastro
      </Botao>
      {e.tabela && verRitmo}
    </div>
  ) : (
    e.tabela && verRitmo
  );

  return (
    <section id={`lancamento-${e.id}`} className="scroll-mt-4 rounded-[var(--radius-painel)] bg-giz px-4 py-4 shadow-[var(--shadow-suave)] sm:px-6 sm:py-5">
      <h2 className="text-[19px] leading-tight font-semibold">
        {e.tabela ? (
          <button
            type="button"
            aria-expanded={aberto}
            aria-controls={corpo}
            onClick={() => onAlterna(!aberto)}
            className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 text-left focus-visible:outline-2 focus-visible:outline-carvao"
          >
            <ChevronDown size={20} aria-hidden className={cx("shrink-0 text-cinza transition-transform duration-200", !aberto && "-rotate-90")} />
            <span className="min-w-0">
              {e.nome}
              {e.incorporadora && <span className="font-normal text-cinza"> · {e.incorporadora}</span>}
              <span className="sr-only">{aberto ? ", esconder o espelho" : ", mostrar o espelho"}</span>
            </span>
          </button>
        ) : (
          <>
            {e.nome}
            {e.incorporadora && <span className="font-normal text-cinza"> · {e.incorporadora}</span>}
          </>
        )}
      </h2>

      <div className="mt-1 space-y-1 text-[13px] text-cinza">
        {!e.tabela && <p>Sem tabela de vendas ainda.</p>}
        <LinhaSituacao e={e} viva={viva} conferida={grava ? tabelaConferida(e, doSite) : undefined} />
        <LinhaRegistro e={e} />
        {grava && <NovidadesDoLancamento e={e} leitura={doSite} onAplica={aplicarSite} />}
      </div>

      {!e.tabela ? (
        <div className="mt-4 space-y-3">
          <p className="max-w-prose text-[14px]">
            Monte a tabela aqui, com andares, unidades, tipologias, vistas, preço do m², vaga e condições de pagamento, ou suba a planilha que a incorporadora mandou.
          </p>
          {acoes}
        </div>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
            <Dado nome="Livres" valor={resumo.conta.livre} nota={`de ${resumo.total} unidades`} />
            <Dado nome="Reservadas" valor={resumo.conta.reservada} />
            <Dado
              nome="Vendidas"
              valor={resumo.conta.vendida}
              nota={resumo.conta.indisponivel ? `${resumo.conta.indisponivel} ${resumo.conta.indisponivel === 1 ? "indisponível" : "indisponíveis"}` : undefined}
            />
            <Dado
              nome="VGV livre"
              valor={brlInteiro(resumo.vgvLivre)}
              nota={`de ${brlInteiro(resumo.vgv)}${e.tabela.blocos.length > 1 ? ` (${e.tabela.blocos[0]?.nome.toLowerCase()})` : ""}`}
            />
            {resumo.vagasLivres !== null ? (
              <Dado nome="Vagas livres" valor={resumo.vagasLivres} nota={`de ${e.totalVagas}`} />
            ) : (
              resumo.vagasOcupadas !== null && <Dado nome="Vagas ocupadas" valor={resumo.vagasOcupadas} nota="Informe o total de vagas no cadastro" />
            )}
            {gravaReservas && <Dado nome="Reservas da Sarto" valor={somaReservas.total} nota={somaReservas.total ? `VGV ${brlInteiro(somaReservas.vgv)}` : undefined} />}
          </dl>

          <div id={corpo} hidden={!aberto} className="mt-5 border-t border-linha pt-4">
            {aberto && (
              <>
                <div className="mb-4">{acoes}</div>
                {gravaReservas && (
                  <ListaReservas
                    e={e}
                    reservas={reservas}
                    aoVivo={aoVivo}
                    instante={instante}
                    onNova={() => reservar()}
                    onAbre={abrirReserva}
                    onResultado={() => setResultado(true)}
                  />
                )}
                <FiltrosDoEspelho
                  e={e}
                  filtro={filtro}
                  onMuda={setFiltro}
                  q={q}
                  onBusca={setQ}
                  onLimpar={
                    filtrando
                      ? () => {
                          setFiltro(FILTRO_VAZIO);
                          setQ("");
                        }
                      : undefined
                  }
                />

                <Legenda comSarto={gravaReservas && daSarto.size > 0} />
                <p className="mb-3 text-[13px] text-cinza" role="status">
                  {filtrando
                    ? `${mostradas} de ${resumo.total} unidades com esses filtros.${menor ? ` ${e.tabela.blocos[filtro.bloco]?.colunas[filtro.coluna] || "Valor"} a partir de ${dinheiro(menor)}.` : ""}`
                    : `${resumo.total} unidades em ${pisos.length} andares.`}
                </p>

                {pisos.length === 0 ? (
                  <Vazio>Nenhuma unidade com esses filtros.</Vazio>
                ) : (
                  <div className="space-y-2">
                    {pisos.map((a) => (
                      <section key={a.pavimento} className="flex gap-2 border-b border-linha pb-2 last:border-b-0" aria-label={a.pavimento ? `${a.pavimento}º andar` : "Térreo"}>
                        <h3 className="w-10 shrink-0 pt-3 text-right text-[13px] font-semibold tabular-nums text-cinza">{a.pavimento ? `${a.pavimento}º` : "T"}</h3>
                        <ul className="flex min-w-0 flex-wrap gap-1.5">
                          {a.unidades.map((u) => {
                            const s = situacaoDa(e, u.n, aoVivo);
                            const I = s in ICONE ? ICONE[s as keyof typeof ICONE] : null;
                            const sarto = gravaReservas && daSarto.has(u.n);
                            return (
                              <li key={u.n}>
                                <button
                                  type="button"
                                  onClick={() => setAberta(u.n)}
                                  aria-label={`Unidade ${u.n}, ${u.tipologia || "sem tipologia"}, ${SITUACOES[s].toLowerCase()}${sarto ? ", reserva da Sarto" : ""}`}
                                  className={cx(
                                    "inline-flex min-h-11 min-w-14 items-center justify-center gap-1 rounded-lg px-2 text-[14px] font-medium tabular-nums",
                                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-carvao",
                                    COR[s],
                                    sarto && "ring-2 ring-carvao ring-inset",
                                  )}
                                >
                                  {u.n}
                                  {I && <I size={12} aria-hidden />}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}

      <Gaveta
        aberta={!!unidade}
        titulo={unidade ? `Unidade ${unidade.n}` : ""}
        sub={unidade && <Selo tom={TOM[situacaoDa(e, unidade.n, aoVivo)]}>{SITUACOES[situacaoDa(e, unidade.n, aoVivo)]}</Selo>}
        onFecha={() => setAberta(null)}
      >
        {unidade && e.tabela && (
          <div className="space-y-6">
            <ListaInfo
              itens={[
                ["Andar", unidade.pavimento ? `${unidade.pavimento}º` : "Térreo"],
                ["Tipologia", unidade.tipologia],
                ["Área privativa", m2(unidade.area)],
                ["Varanda", m2(unidade.varanda)],
                ["Vista", unidade.vista],
              ]}
            />
            {e.tabela.blocos.map((b, i) => (
              <section key={b.nome + String(i)}>
                <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">{b.nome}</h3>
                <ListaInfo
                  itens={[
                    ...b.colunas.map((c, k): [string, string] => [c || `Coluna ${k + 1}`, dinheiro(unidade.precos[i]?.[k] ?? 0)]),
                    ...descontos.map((d): [string, string] => [`${d.nome} (${pctTexto(d.pct)} de desconto)`, dinheiro(comDesconto(unidade.precos[i]?.[0] ?? 0, d.pct))]),
                  ]}
                />
              </section>
            ))}
            {lugar && (
              <section aria-label="Lugar na planta">
                <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Lugar na planta</h3>
                <PlantaMarcada key={unidade.n} id={e.id} planta={lugar.planta} x={lugar.x} y={lugar.y} rotulo={`a unidade ${unidade.n}`} />
                {site?.tour && (
                  <a className={cx(estiloBotao(), "mt-2")} href={site.tour} target="_blank" rel="noopener noreferrer">
                    Abrir o tour 360°
                  </a>
                )}
              </section>
            )}
            {gravaReservas && (
              <ReservaDaUnidade
                unidade={unidade.n}
                reserva={daSarto.get(unidade.n)}
                fila={filaDa(e.id, unidade.n, reservas)}
                instante={instante}
                onAbre={abrirReserva}
                onReserva={() => reservar(unidade.n)}
              />
            )}
            <MensagemAoCliente key={unidade.n} e={e} unidade={unidade.n} site={site} />
            {e.planta && grava && (
              <PrecoDaUnidade
                key={`${unidade.n}-${e.planta.precos[unidade.n] ?? ""}`}
                unidade={unidade}
                manual={e.planta.precos[unidade.n]}
                onMuda={(v) => mudarPreco(unidade, v)}
              />
            )}
            {e.fonteSituacao ? (
              <Nota>A situação vem do site da incorporadora e se atualiza sozinha.</Nota>
            ) : (
              grava && (
                <section>
                  <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Situação</h3>
                  <Escolha
                    rotulo="Situação da unidade"
                    valor={e.situacaoManual?.[unidade.n] ?? "livre"}
                    onMuda={(s) => marcar(unidade, s)}
                    opcoes={MARCAVEIS.map((s) => ({ id: s, nome: SITUACOES[s] }))}
                  />
                  <p className="mt-1 text-[12px] text-cinza">Sem endereço da situação no cadastro, a situação é marcada à mão.</p>
                </section>
              )
            )}
          </div>
        )}
      </Gaveta>

      {resultado && <GavetaResultado e={e} reservas={reservas} instante={instante} onFecha={() => setResultado(false)} onAbre={abrirReserva} />}
      {ritmo && <GavetaRitmo e={e} aoVivo={aoVivo} onFecha={() => setRitmo(false)} />}
      <GavetaReserva e={e} aoVivo={aoVivo} site={site} reserva={reservaEd} instante={instante} onFecha={() => setReservaEd(null)} />

      <Confirmar
        aberta={!!trocar}
        titulo="Trocar a tabela de vendas?"
        texto={
          trocar && e.tabela
            ? `${e.planta ? "A tabela montada no painel" : `A tabela ${e.tabela.versao || "atual"}`} sai e entra a ${trocar.tabela.versao || "da planilha"}, com ${trocar.tabela.unidades.length} unidades.`
            : ""
        }
        sim="Trocar"
        onSim={() => {
          if (trocar) gravarTabela(trocar.tabela, trocar.avisos);
          setTrocar(null);
        }}
        onNao={() => setTrocar(null)}
      />
    </section>
  );
}

function Dado({ nome, valor, nota }: { nome: string; valor: ReactNode; nota?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] font-medium text-cinza">{nome}</dt>
      <dd className="text-[22px] leading-tight font-light tabular-nums [overflow-wrap:anywhere]">{valor}</dd>
      {nota && <dd className="text-[12px] text-cinza">{nota}</dd>}
    </div>
  );
}

/** Na tabela montada no painel, o preço de uma unidade pode fugir da regra do m² */
function PrecoDaUnidade({ unidade, manual, onMuda }: { unidade: UnidadeVenda; manual?: number; onMuda: (v: number | null) => void }) {
  const id = useId();
  const [valor, setValor] = useState(manual ?? unidade.precos[0]?.[0] ?? 0);
  return (
    <section>
      <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Preço desta unidade</h3>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-[13px]" htmlFor={id}>
          Valor final, sem vaga
          <Dinheiro id={id} valor={valor} onMuda={setValor} className="w-44" />
        </label>
        <Botao onClick={() => onMuda(valor)} falta={[!(valor > 0) && "valor final"]}>
          Salvar preço
        </Botao>
        {manual !== undefined && (
          <Botao tom="texto" onClick={() => onMuda(null)}>
            Voltar ao preço do m²
          </Botao>
        )}
      </div>
      <p className="mt-1 text-[12px] text-cinza">
        {manual !== undefined
          ? "Preço escrito à mão: não segue o preço do m² nem o acréscimo por andar."
          : "Segue o preço do m². Mude aqui só se esta unidade tiver preço próprio."}
      </p>
    </section>
  );
}

/**
 * À vista fica só o "Ler agora"; de onde veio a tabela e quando o site foi lido ficam no "i". Quem pede a leitura vê a
 * hora dela quando chega. Erro aparece sempre.
 */
function LinhaSituacao({ e, viva, conferida }: { e: Empreendimento; viva: Leitura<SituacaoAoVivo>; conferida?: string }) {
  // a leitura que estava na tela no clique: a hora aparece quando chega outra no lugar dela
  const [noClique, setNoClique] = useState<SituacaoAoVivo | null>();
  const t = e.tabela;
  const lida = e.fonteSituacao && viva.dados ? `Situação do site lida em ${brHora(viva.dados.em)}.` : undefined;
  const sobre = [
    t && `Tabela ${t.versao || "sem versão"}, ${e.planta ? `montada no painel em ${br(t.importadaEm)}` : `importada em ${br(t.importadaEm)} (${t.arquivo})`}.`,
    lida,
    conferida,
  ].filter((x) => !!x);
  return (
    <div className="relative flex flex-wrap items-center gap-x-2">
      {e.fonteSituacao ? (
        <Botao
          pequeno
          tom="texto"
          icone={RefreshCw}
          carregando={viva.lendo}
          onClick={() => {
            setNoClique(viva.dados);
            viva.ler();
          }}
        >
          Ler agora
        </Botao>
      ) : (
        <span>Situação marcada à mão: toque na unidade para mudar.</span>
      )}
      {sobre.length > 0 && (
        <Informacao
          naLinha
          sobre="a tabela e a situação"
          texto={sobre.map((x) => (
            <span key={x} className="block">
              {x}
            </span>
          ))}
        />
      )}
      <span role="status">
        {viva.erro ? (
          <span className="text-erro">
            {viva.erro}
            {viva.dados && " Mostrando a última leitura."}
          </span>
        ) : (
          noClique !== undefined && viva.dados !== noClique && lida
        )}
      </span>
    </div>
  );
}

/** Até quando a incorporadora precisa registrar a incorporação: antes disso a reserva não vira promessa */
function LinhaRegistro({ e }: { e: Empreendimento }) {
  if (e.registradoEm) return <p>Incorporação registrada em {br(e.registradoEm)}.</p>;
  if (!e.registroAte) return null;
  const aviso = avisoDoRegistro(e, hoje());
  return (
    <p className={cx(aviso && "font-medium", aviso && (aviso.grave ? "text-erro" : "text-alerta"))}>
      Registro da incorporação até {br(e.registroAte)} ({prazo(e.registroAte)}).
    </p>
  );
}

function Legenda({ comSarto }: { comSarto: boolean }) {
  const itens: SituacaoNoEspelho[] = ["livre", "reservada", "vendida", "indisponivel"];
  return (
    <ul className="mb-2 flex flex-wrap gap-3 text-[12px]" aria-label="Legenda">
      {comSarto && (
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-flex size-5 rounded ring-2 ring-carvao ring-inset" aria-hidden />
          Reserva da Sarto
        </li>
      )}
      {itens.map((s) => {
        const I = s in ICONE ? ICONE[s as keyof typeof ICONE] : null;
        return (
          <li key={s} className="inline-flex items-center gap-1.5">
            <span className={cx("inline-flex size-5 items-center justify-center rounded", COR[s])} aria-hidden>
              {I && <I size={11} />}
            </span>
            {SITUACOES[s]}
          </li>
        );
      })}
    </ul>
  );
}

/** As reservas da Sarto neste lançamento, como a aba de reservas da planilha, com a situação, a fila e o histórico */
function ListaReservas({
  e,
  reservas,
  aoVivo,
  instante,
  onNova,
  onAbre,
  onResultado,
}: {
  e: Empreendimento;
  reservas: ReservaNumerada[];
  aoVivo: SituacaoAoVivo | null;
  instante: string;
  onNova: () => void;
  onAbre: (r: ReservaLancamento) => void;
  onResultado: () => void;
}) {
  const soma = resumoDasReservas(reservas);
  const ativas = reservas.filter((r) => ocupa(r) !== null);
  const fila = reservas
    .filter((r) => r.filaEm && !r.encerrada)
    .sort((a, b) => a.unidade.localeCompare(b.unidade, "pt-BR", { numeric: true }) || (a.filaEm ?? "").localeCompare(b.filaEm ?? ""));
  const encerradas = reservas.filter((r) => r.encerrada);
  const posicao = (r: ReservaLancamento) => filaDa(e.id, r.unidade, reservas).findIndex((x) => x.id === r.id) + 1;
  const linha = { e, instante, onAbre };
  return (
    <section className="mb-6 rounded-[var(--radius-campo)] border border-linha p-3 sm:p-4" aria-label="Reservas da Sarto">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold">Reservas da Sarto</h3>
          {soma.total > 0 && (
            <p className="text-[13px] text-cinza">
              {soma.total} {soma.total === 1 ? "reserva" : "reservas"} · VGV {brlInteiro(soma.vgv)} · {soma.comVaga} com vaga
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {reservas.length > 0 && (
            <Botao icone={ChartNoAxesColumn} onClick={onResultado}>
              Ver resultado
            </Botao>
          )}
          <Botao icone={Plus} onClick={onNova}>
            Nova reserva
          </Botao>
        </div>
      </div>
      {vezDaFila(e, reservas, aoVivo, instante).map(({ reserva: r }) => (
        <div key={r.id} className="mb-2">
          <Nota tom="ok">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span>
                A unidade {r.unidade} está livre. {r.cliente} é o 1º da fila.
              </span>
              <Botao pequeno onClick={() => onAbre(r)}>
                Abrir
              </Botao>
            </span>
          </Nota>
        </div>
      ))}
      {ativas.length === 0 ? (
        <p className="text-[13px] text-cinza">
          {encerradas.length || fila.length ? "Nenhuma reserva ativa." : "Nenhuma reserva da Sarto ainda."} Toque numa unidade e em "Reservar esta unidade", ou use "Nova reserva".
        </p>
      ) : (
        <>
          <div aria-hidden className={cx("hidden px-2 pb-1 text-[12px] font-medium text-cinza", GRADE)}>
            <span>Nº</span>
            <span>Cliente</span>
            <span>Unidade</span>
            <span>Vaga</span>
            <span className="text-right">Valor final</span>
            <span>Opção</span>
            <span>Situação</span>
          </div>
          <ul className="divide-y divide-linha">
            {ativas.map((r) => (
              <LinhaReserva key={r.id} r={r} {...linha} />
            ))}
          </ul>
        </>
      )}
      {fila.length > 0 && (
        <>
          <h4 className="mt-4 mb-1 text-[13px] font-semibold">Na fila</h4>
          <ul className="divide-y divide-linha">
            {fila.map((r) => (
              <LinhaReserva key={r.id} r={r} posicao={posicao(r)} {...linha} />
            ))}
          </ul>
        </>
      )}
      {encerradas.length > 0 && (
        <details className="mt-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-[13px] font-medium text-cinza focus-visible:outline-2 focus-visible:outline-carvao">
            {encerradas.length} {encerradas.length === 1 ? "encerrada" : "encerradas"}
          </summary>
          <ul className="divide-y divide-linha">
            {encerradas.map((r) => (
              <LinhaReserva key={r.id} r={r} {...linha} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

const GRADE = "sm:grid sm:grid-cols-[1.5rem_minmax(0,1.6fr)_minmax(0,1fr)_3.5rem_7rem_minmax(0,0.8fr)_8.5rem] sm:items-center sm:gap-3";

/** Uma reserva na lista; na fila, a posição entra no lugar do nº */
function LinhaReserva({ e, r, instante, posicao, onAbre }: { e: Empreendimento; r: ReservaNumerada; instante: string; posicao?: number; onAbre: (r: ReservaLancamento) => void }) {
  const s = situacaoReserva(r, instante);
  const tipologia = e.tabela?.unidades.find((u) => u.n === r.unidade)?.tipologia;
  const nota = s === "bloqueada" ? `até ${brHora(bloqueadaAte(r))}` : s === "encerrada" ? r.encerrada?.motivo : "";
  const nome = posicao ? `${posicao}º da fila` : `Reserva ${r.numero}`;
  return (
    <li>
      <button
        type="button"
        onClick={() => onAbre(r)}
        aria-label={`${nome}: ${r.cliente}, unidade ${r.unidade}${r.vaga ? `, vaga ${r.vaga}` : ", sem vaga"}, ${SITUACAO_RESERVA[s].toLowerCase()}`}
        className={cx("block min-h-11 w-full rounded-lg px-2 py-2 text-left text-[14px] hover:bg-linho focus-visible:outline-2 focus-visible:outline-carvao", GRADE)}
      >
        <span className="hidden text-cinza tabular-nums sm:block">{posicao ? `${posicao}º` : r.numero}</span>
        <span className="block min-w-0">
          <span className="block truncate font-medium">
            {posicao ? <span className="sm:hidden">{posicao}º · </span> : null}
            {r.cliente}
          </span>
          <span className="block text-[12px] text-cinza tabular-nums">{mascaraDoc(r.cpf)}</span>
        </span>
        <span className="block text-[13px] text-cinza tabular-nums sm:hidden">
          Unidade {r.unidade} · {r.vaga ? `vaga ${r.vaga}` : "sem vaga"}
          {r.opcao ? ` · ${r.opcao}` : ""} · {brlInteiro(valorFinal(r))}
        </span>
        <span className="hidden min-w-0 sm:block">
          <span className="block tabular-nums">{r.unidade}</span>
          {tipologia && <span className="block truncate text-[12px] text-cinza">{tipologia}</span>}
        </span>
        <span className="hidden tabular-nums sm:block">{r.vaga || "—"}</span>
        <span className="hidden text-right tabular-nums sm:block">{brlInteiro(valorFinal(r))}</span>
        <span className="hidden truncate sm:block">{r.opcao || "—"}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 sm:mt-0 sm:block">
          <Selo tom={TOM_RESERVA[s]}>{SITUACAO_RESERVA[s]}</Selo>
          {nota && <span className="block text-[12px] text-cinza">{nota}</span>}
        </span>
      </button>
    </li>
  );
}

/** Na gaveta da unidade: a reserva da Sarto nela e quem espera, ou o botão para reservar */
function ReservaDaUnidade({
  unidade,
  reserva,
  fila,
  instante,
  onAbre,
  onReserva,
}: {
  unidade: string;
  reserva?: ReservaLancamento;
  fila: ReservaLancamento[];
  instante: string;
  onAbre: (r: ReservaLancamento) => void;
  onReserva: () => void;
}) {
  return (
    <section>
      {reserva && (
        <>
          <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Reserva da Sarto</h3>
          <ListaInfo
            itens={[
              ["Cliente", reserva.cliente],
              ["Situação", SITUACAO_RESERVA[situacaoReserva(reserva, instante)]],
              ["Vaga", reserva.vaga || "Sem vaga"],
              ["Opção", reserva.opcao || "A escolher"],
              ["Valor final", brlInteiro(valorFinal(reserva))],
            ]}
          />
        </>
      )}
      {fila.length > 0 && (
        <div className="mt-3 text-[13px]">
          <h4 className="font-semibold">Na fila</h4>
          <ol className="list-inside list-decimal">
            {fila.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onAbre(r)} className="min-h-11 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-carvao">
                  {r.cliente}
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
      <div className={cx("flex flex-wrap gap-2", (reserva || fila.length > 0) && "mt-2")}>
        {reserva && <Botao onClick={() => onAbre(reserva)}>Abrir a reserva da unidade {unidade}</Botao>}
        <Botao tom={reserva ? "linha" : "cheio"} icone={reserva ? Plus : UserRound} onClick={onReserva}>
          {reserva ? "Pôr outro cliente na fila" : "Reservar esta unidade"}
        </Botao>
      </div>
    </section>
  );
}
