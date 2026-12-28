"use client";
import { ArrowLeftRight, Check, ChevronLeft, ChevronRight, Plus, Repeat, Tag, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { useRascunho } from "@/componentes/rascunho";
import { Abas, Botao, Cartao, Escolha, Esqueleto, Gaveta, Nota, Numero, Numeros, Segurar, Selo, Tabela, Vazio } from "@/componentes/ui";
import type { Falta } from "@/lib/falta";
import { br, brComp, brCompLongo, brCurto, competencia, hoje, maisComp } from "@/lib/datas";
import { reais } from "@/lib/fin/dinheiro";
import { CONTA_A_CLASSIFICAR, CONTA_SALDOS_INICIAIS } from "@/lib/fin/lancamentos";
import type { PainelMes } from "@/lib/fin/painel";
import { AREAS, type Area, type Titulo } from "@/lib/fin/tipos";
import { brl, lerValor } from "@/lib/formato";
import { FREQUENCIAS } from "@/lib/recorrencia";
import { useSarto } from "@/lib/store";
import type { Frequencia } from "@/lib/tipos";

/**
 * O financeiro novo (docs: Arquitetura do financeiro, "Três datas e a tela do mês"). Lê e grava só
 * pela rota /api/financeiro, que calcula tudo no servidor e mostra a cada um só a área dele.
 * A aba antiga fica até os números das duas baterem.
 */

const dinheiro = (c: number) => brl(reais(c));
/** nos números do topo, sem centavos, para caber no celular */
const redondo = (c: number) => brl(reais(c), false);
const paraCentavos = (t: string) => Math.round(lerValor(t) * 100);
const nomeArea = (a: Area) => AREAS.find((x) => x.id === a)?.nome ?? a;

async function chamar<T>(corpo?: unknown, mes?: string): Promise<T> {
  const r = await fetch(corpo ? "/api/financeiro" : `/api/financeiro?mes=${mes}`, {
    method: corpo ? "POST" : "GET",
    cache: "no-store",
    headers: corpo ? { "Content-Type": "application/json" } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const j = (await r.json().catch(() => ({}))) as T & { erro?: string };
  if (!r.ok) throw new Error(j.erro ?? "Não consegui falar com o financeiro");
  return j;
}

interface NovaConta {
  id: string;
  fixa: boolean;
  lado: "pagar" | "receber";
  descricao: string;
  area: Area;
  contaId: string;
  valor: string;
  vencimento: string;
  competencia: string;
  quem: string;
  documento: string;
  obs: string;
  freq: Frequencia;
  vezes: string;
  principal: string;
  bancoId: string;
}

/** transferência entre bancos da Sarto (ex.: do Inter para o Sicoob, antes de a parcela sair) */
const faltaNaTransferencia = (x: EmTransferencia | null): Falta =>
  x?.de && x.de === x.para
    ? "Escolha bancos diferentes: um de onde sai e outro para onde vai."
    : [!x?.de && "saiu de qual banco", !x?.para && "entrou em qual banco", paraCentavos(x?.valor ?? "") <= 0 && "valor"];

interface EmTransferencia {
  pedido: string;
  de: string;
  para: string;
  valor: string;
  data: string;
  descricao: string;
}

/** um movimento do extrato que ainda não tem categoria; os iguais do mês podem ir junto */
interface EmClassificacao {
  pedido: string;
  eventoId: string;
  data: string;
  /** como no banco: negativo saiu */
  valor: number;
  original: string;
  iguais: string[];
  juntos: boolean;
  contaId: string;
  area: Area;
  descricao: string;
}

type LinhaDoCaixa = NonNullable<PainelMes["caixa"]>["linhas"][number];
const mesmoTexto = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

interface EmPagamento {
  t: Titulo;
  pedido: string;
  contaId: string;
  data: string;
  juros: string;
  multa: string;
  desconto: string;
}

export function MesNovo() {
  const avisar = useSarto((s) => s.avisar);
  const [mes, setMes] = useState(() => competencia(hoje()));
  const [p, setP] = useState<PainelMes | null>(null);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState<"mes" | "proximos">("mes");
  const [ed, setEd] = useState<NovaConta | null>(null);
  const [salvas, setSalvas] = useState<NovaConta[]>([]);
  const [pg, setPg] = useState<EmPagamento | null>(null);
  const [tr, setTr] = useState<EmTransferencia | null>(null);
  const [cl, setCl] = useState<EmClassificacao | null>(null);
  const [soFalta, setSoFalta] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erroGaveta, setErroGaveta] = useState("");
  const avisoRascunho = useRascunho("fin-conta", ed, setEd, salvas);
  const ids = useId();

  const ler = useCallback(async () => {
    try {
      setP(await chamar<PainelMes>(undefined, mes));
      setErro("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui ler o financeiro");
    }
  }, [mes]);
  useEffect(() => {
    void ler();
  }, [ler]);

  /** grava, lê de novo e devolve se deu certo; o erro fica na tela de onde veio */
  async function enviar(corpo: unknown, feito: string, onErro: (m: string) => void) {
    setOcupado(true);
    try {
      await chamar(corpo);
      avisar(feito);
      await ler();
      return true;
    } catch (e) {
      onErro(e instanceof Error ? e.message : "Não consegui gravar");
      return false;
    } finally {
      setOcupado(false);
    }
  }

  if (erro && !p) return <Nota tom="erro">{erro}</Nota>;
  if (!p) return <Esqueleto numeros={4} linhas={4} />;

  const areaInicial = p.areas[0];
  const novaConta = (fixa: boolean) => {
    setErroGaveta("");
    setEd({
      id: crypto.randomUUID(),
      fixa,
      lado: "pagar",
      descricao: "",
      area: areaInicial,
      contaId: "",
      valor: "",
      vencimento: p.mes === competencia(hoje()) ? hoje() : `${p.mes}-10`,
      competencia: "",
      quem: "",
      documento: "",
      obs: "",
      freq: "mensal",
      vezes: "",
      principal: "",
      bancoId: "",
    });
  };
  const abrirPagamento = (t: Titulo) => {
    setErroGaveta("");
    const banco = p.bancos.find((b) => b.tipo === "banco");
    setPg({ t, pedido: crypto.randomUUID(), contaId: banco?.id ?? "", data: hoje(), juros: "", multa: "", desconto: "" });
  };
  const contasDeBanco = p.bancos.filter((b) => b.tipo === "banco");
  const abrirTransferencia = () => {
    setErroGaveta("");
    setTr({ pedido: crypto.randomUUID(), de: contasDeBanco[0]?.id ?? "", para: contasDeBanco[1]?.id ?? "", valor: "", data: hoje(), descricao: "" });
  };
  const situacao = p.classificacao;
  const faltamNoMes = p.caixa ? new Set(p.caixa.linhas.filter((l) => situacao[l.eventoId] === null).map((l) => l.eventoId)).size : 0;
  const linhasCaixa = p.caixa ? p.caixa.linhas.filter((l) => !soFalta || situacao[l.eventoId] === null) : [];
  const abrirClassificacao = (l: LinhaDoCaixa) => {
    setErroGaveta("");
    // a mesma tarifa ou o mesmo Pix, no mesmo sentido, ainda sem categoria
    const iguais = new Set(
      (p.caixa?.linhas ?? [])
        .filter((x) => x.eventoId !== l.eventoId && situacao[x.eventoId] === null && x.valor < 0 === l.valor < 0 && mesmoTexto(x.descricao, l.descricao))
        .map((x) => x.eventoId),
    );
    setCl({
      pedido: crypto.randomUUID(),
      eventoId: l.eventoId,
      data: l.data,
      valor: l.valor,
      original: l.descricao,
      iguais: [...iguais],
      juntos: iguais.size > 0,
      contaId: "",
      area: "administrativo",
      descricao: "",
    });
  };
  // saída não vira receita e entrada não vira despesa; empréstimo serve para a parcela paga
  const categoriasDoMovimento = cl
    ? [
        ...p.categorias.filter((c) => c.id !== CONTA_A_CLASSIFICAR && c.id !== CONTA_SALDOS_INICIAIS && c.natureza !== (cl.valor < 0 ? "receita" : "despesa")),
        ...p.bancos.filter((b) => b.tipo === "emprestimo").map((b) => ({ id: b.id, nome: b.nome, grupo: "Empréstimos" })),
      ]
    : [];
  const gruposDoMovimento = [...new Set(categoriasDoMovimento.map((c) => c.grupo))];
  const vazio =
    !p.vence.pagar.length && !p.vence.receber.length && !p.vence.atrasados.length && !p.resultado.receitas.length && !p.resultado.despesas.length && !p.caixa?.linhas.length;
  const nomeConta = (id: string) => p.bancos.find((b) => b.id === id)?.nome ?? p.categorias.find((c) => c.id === id)?.nome ?? id;

  const linhaTitulo = (t: Titulo, atrasado = false) => {
    // repasse de comissão: só se aprova e paga depois que a parte da incorporadora entrar
    const espera = p.espera.includes(t.id);
    const falta = t.lado === "pagar" && !t.aprovado && !espera;
    return (
      <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-linha py-3 last:border-0">
        <div className="min-w-0">
          <p className="break-words font-medium">{t.descricao}</p>
          <p className="text-[13px] text-cinza">
            {atrasado ? `venceu ${br(t.vencimento)}` : `vence ${brCurto(t.vencimento)}`}
            {t.quem ? ` · ${t.quem.nome}` : ""}
            {p.areas.length > 1 ? ` · ${nomeArea(t.area)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <b className={t.lado === "pagar" ? "text-erro" : "text-ok"}>{dinheiro(t.valor)}</b>
          {espera && <Selo>Espera a comissão entrar</Selo>}
          {falta && <Selo tom="alerta">Falta aprovar</Selo>}
          {falta && p.aprova.includes(t.area) && (
            <Botao pequeno icone={Check} disabled={ocupado} onClick={() => void enviar({ acao: "aprovar", id: t.id }, "Conta aprovada", (m) => avisar(m, "erro"))}>
              Aprovar
            </Botao>
          )}
          {p.veTudo && !falta && !espera && (
            <Botao pequeno tom="cheio" disabled={ocupado} onClick={() => abrirPagamento(t)}>
              {t.lado === "pagar" ? "Pagar" : "Receber"}
            </Botao>
          )}
          {p.aprova.includes(t.area) && (
            <Segurar
              pequeno
              tom="texto"
              icone={X}
              aria-label={`Cancelar ${t.descricao}`}
              disabled={ocupado}
              onConfirma={() => void enviar({ acao: "cancelar", id: t.id }, "Conta cancelada", (m) => avisar(m, "erro"))}
            >
              Cancelar
            </Segurar>
          )}
        </div>
      </li>
    );
  };

  const categorias = ed ? p.categorias.filter((c) => c.natureza !== (ed.lado === "pagar" ? "receita" : "despesa") && c.natureza !== "patrimonio") : [];
  const emprestimos = ed?.fixa && ed.lado === "pagar" ? p.bancos.filter((b) => b.tipo === "emprestimo") : [];
  const ehEmprestimo = !!ed && emprestimos.some((b) => b.id === ed.contaId);
  const muda = (x: Partial<NovaConta>) => ed && setEd({ ...ed, ...x });

  async function salvarConta() {
    if (!ed) return;
    setErroGaveta("");
    const comum = { lado: ed.lado, descricao: ed.descricao, area: ed.area, contaId: ed.contaId, valor: paraCentavos(ed.valor), ...(ed.quem.trim() ? { quem: ed.quem } : {}) };
    const corpo = ed.fixa
      ? {
          acao: "compromisso",
          ...comum,
          freq: ed.freq,
          inicio: ed.vencimento,
          ...(ed.vezes ? { vezes: Number(ed.vezes) } : {}),
          ...(ehEmprestimo && ed.principal ? { principal: paraCentavos(ed.principal) } : {}),
          ...(ed.bancoId ? { bancoId: ed.bancoId } : {}),
        }
      : {
          acao: "conta",
          ...comum,
          vencimento: ed.vencimento,
          ...(ed.competencia ? { competencia: ed.competencia } : {}),
          ...(ed.documento.trim() ? { documento: ed.documento } : {}),
          ...(ed.obs.trim() ? { obs: ed.obs } : {}),
        };
    const salvo = ed;
    if (await enviar(corpo, ed.fixa ? "Conta fixa criada" : "Conta lançada", setErroGaveta)) {
      setSalvas((s) => [...s, salvo]);
      setEd(null);
    }
  }

  async function pagar() {
    if (!pg) return;
    setErroGaveta("");
    const corpo = {
      acao: "pagar",
      id: pg.t.id,
      pedido: pg.pedido,
      contaId: pg.contaId,
      data: pg.data,
      juros: paraCentavos(pg.juros),
      multa: paraCentavos(pg.multa),
      desconto: paraCentavos(pg.desconto),
    };
    if (await enviar(corpo, pg.t.lado === "pagar" ? "Conta paga" : "Recebimento lançado", setErroGaveta)) setPg(null);
  }
  async function transferirAgora() {
    if (!tr) return;
    setErroGaveta("");
    const corpo = { acao: "transferir", pedido: tr.pedido, de: tr.de, para: tr.para, valor: paraCentavos(tr.valor), data: tr.data, descricao: tr.descricao };
    if (await enviar(corpo, "Transferência lançada", setErroGaveta)) setTr(null);
  }
  async function classificarAgora() {
    if (!cl) return;
    setErroGaveta("");
    const eventos = cl.juntos ? [cl.eventoId, ...cl.iguais] : [cl.eventoId];
    const corpo = { acao: "classificar", pedido: cl.pedido, eventos, contaId: cl.contaId, area: cl.area, descricao: cl.descricao.trim() || undefined };
    if (await enviar(corpo, eventos.length > 1 ? `${eventos.length} movimentos classificados` : "Movimento classificado", setErroGaveta)) setCl(null);
  }
  const totalPg = pg ? pg.t.valor + paraCentavos(pg.juros) + paraCentavos(pg.multa) - paraCentavos(pg.desconto) : 0;

  const campo = (id: string, rotulo: string, filho: React.ReactNode, dica?: string) => (
    <div>
      <label htmlFor={id} className="mb-1 block text-[12px] font-medium">
        {rotulo}
      </label>
      {filho}
      {dica && <p className="mt-1 text-[12px] text-cinza">{dica}</p>}
    </div>
  );

  return (
    <div className="revela space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Botao tom="texto" icone={ChevronLeft} aria-label="Mês anterior" onClick={() => setMes(maisComp(mes, -1))} />
          <h2 className="min-w-[10rem] text-center text-[18px] font-semibold first-letter:uppercase">{brCompLongo(mes)}</h2>
          <Botao tom="texto" icone={ChevronRight} aria-label="Próximo mês" onClick={() => setMes(maisComp(mes, 1))} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Botao tom="cheio" icone={Plus} onClick={() => novaConta(false)}>
            Nova conta
          </Botao>
          {p.aprova.length > 0 && (
            <Botao icone={Repeat} onClick={() => novaConta(true)}>
              Conta fixa
            </Botao>
          )}
          {p.veTudo && contasDeBanco.length > 1 && (
            <Botao icone={ArrowLeftRight} onClick={abrirTransferencia}>
              Transferir
            </Botao>
          )}
        </div>
      </div>

      {erro && <Nota tom="erro">{erro}</Nota>}
      {p.fechadoAte && (
        <p className="text-[13px] text-cinza">Fechado até {brCompLongo(p.fechadoAte)}: conta de mês fechado entra no primeiro mês aberto, marcada com o mês dela.</p>
      )}

      <Abas atual={aba} onMuda={setAba} itens={[{ id: "mes", nome: "Mês" }, ...(p.previsao ? [{ id: "proximos" as const, nome: "Próximos meses" }] : [])]} />

      {aba === "proximos" && p.previsao && (
        <Cartao titulo="Próximos meses">
          <p className="mb-3 text-[13px] text-cinza">
            Contas em aberto e as próximas vezes das contas fixas, a partir do saldo de hoje nos bancos. O atrasado entra no primeiro mês.
          </p>
          <Tabela>
            <thead>
              <tr>
                <th>Mês</th>
                <th className="text-right">A entrar</th>
                <th className="text-right">A sair</th>
                <th className="text-right">Saldo no fim</th>
              </tr>
            </thead>
            <tbody>
              {p.previsao.map((m) => (
                <tr key={m.mes}>
                  <td className="capitalize">{brComp(m.mes)}</td>
                  <td className="text-right text-ok">{dinheiro(m.aEntrar)}</td>
                  <td className="text-right text-erro">{dinheiro(m.aSair)}</td>
                  <td className={`text-right font-semibold ${m.saldo < 0 ? "text-erro" : ""}`}>{dinheiro(m.saldo)}</td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        </Cartao>
      )}

      {aba === "mes" && (
        <>
          <Numeros>
            <Numero nome="Falta pagar no mês" valor={redondo(p.vence.totais.pagar)} />
            <Numero nome="Falta receber no mês" valor={redondo(p.vence.totais.receber)} />
            <Numero nome="Resultado do mês" valor={redondo(p.resultado.totais.resultado)} nota={`${dinheiro(p.resultado.totais.realizado)} já realizado`} />
            {p.veTudo && <Numero nome="Nos bancos hoje" valor={redondo(p.bancos.filter((b) => b.tipo === "banco").reduce((s, b) => s + b.saldo, 0))} />}
          </Numeros>

          {vazio && (
            <Vazio
              acao={
                <Botao tom="cheio" icone={Plus} onClick={() => novaConta(false)}>
                  Nova conta
                </Botao>
              }
            >
              Nada neste mês ainda. Lance a primeira conta{p.veTudo && !p.bancos.length ? "; os bancos e os saldos de partida entram na próxima etapa do financeiro novo" : ""}.
            </Vazio>
          )}

          {p.vence.atrasados.length > 0 && (
            <Cartao titulo={`Atrasadas · ${dinheiro(p.vence.totais.atrasadoPagar + p.vence.totais.atrasadoReceber)}`} className="border border-erro/40">
              <ul>{p.vence.atrasados.map((t) => linhaTitulo(t, true))}</ul>
            </Cartao>
          )}

          {(p.vence.pagar.length > 0 || p.vence.receber.length > 0) && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Cartao titulo={`A pagar em ${brComp(mes)} · ${dinheiro(p.vence.totais.pagar)}`}>
                {p.vence.pagar.length ? <ul>{p.vence.pagar.map((t) => linhaTitulo(t))}</ul> : <p className="text-cinza">Nada a pagar.</p>}
              </Cartao>
              <Cartao titulo={`A receber em ${brComp(mes)} · ${dinheiro(p.vence.totais.receber)}`}>
                {p.vence.receber.length ? <ul>{p.vence.receber.map((t) => linhaTitulo(t))}</ul> : <p className="text-cinza">Nada a receber.</p>}
              </Cartao>
            </div>
          )}

          {p.caixa && p.caixa.linhas.length > 0 && (
            <Cartao titulo="Entrou e saiu dos bancos">
              <p className="mb-3 text-[13px] text-cinza">
                Pelo dia em que o dinheiro passou no banco. Da Sarto: entrou <b className="text-ok">{dinheiro(p.caixa.sarto.entrou)}</b>, saiu{" "}
                <b className="text-erro">{dinheiro(p.caixa.sarto.saiu)}</b>
                {p.caixa.terceiros.entrou || p.caixa.terceiros.saiu
                  ? ` · de terceiros: entrou ${dinheiro(p.caixa.terceiros.entrou)}, saiu ${dinheiro(p.caixa.terceiros.saiu)}`
                  : ""}
                .
              </p>
              {p.aClassificar > 0 && (
                <div className="mb-3 space-y-2">
                  <Nota tom="alerta">
                    {p.aClassificar === 1 ? "1 movimento do banco está sem categoria" : `${p.aClassificar} movimentos do banco estão sem categoria`} e ainda não entra
                    {p.aClassificar === 1 ? "" : "m"} no resultado.{" "}
                    {faltamNoMes ? `Neste mês: ${faltamNoMes}. Classifique cada um; os iguais podem ir juntos.` : "Nenhum neste mês: veja os meses anteriores."}
                  </Nota>
                  {faltamNoMes > 0 && (
                    <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-[13px]">
                      <input type="checkbox" className="size-4 accent-carvao" checked={soFalta} onChange={(e) => setSoFalta(e.target.checked)} />
                      Mostrar só os sem categoria ({faltamNoMes})
                    </label>
                  )}
                </div>
              )}
              <Tabela>
                <thead>
                  <tr>
                    <th>Dia</th>
                    <th>O quê</th>
                    <th>Banco</th>
                    <th className="text-right">Valor</th>
                    <th>
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {linhasCaixa.map((l) => (
                    <tr key={`${l.eventoId}-${l.contaId}`}>
                      <td>{brCurto(l.data)}</td>
                      <td className="break-words">
                        {l.descricao || "—"} {l.transferencia && <Selo>transferência</Selo>} {l.terceiros && <Selo>terceiros</Selo>}{" "}
                        {l.referente && <Selo tom="alerta">ref. {brComp(l.referente)}</Selo>} {situacao[l.eventoId] === null && <Selo tom="alerta">sem categoria</Selo>}
                        {situacao[l.eventoId] && <span className="block text-[12px] text-cinza">em {nomeConta(situacao[l.eventoId]?.contaId ?? "")}</span>}
                      </td>
                      <td>{nomeConta(l.contaId)}</td>
                      <td className={`text-right ${l.valor < 0 ? "text-erro" : "text-ok"}`}>{dinheiro(l.valor)}</td>
                      <td className="text-right">
                        {situacao[l.eventoId] === null ? (
                          <Botao pequeno icone={Tag} disabled={ocupado} onClick={() => abrirClassificacao(l)} aria-label={`Classificar ${l.descricao || "o movimento"}`}>
                            Classificar
                          </Botao>
                        ) : situacao[l.eventoId] ? (
                          <Segurar
                            pequeno
                            tom="texto"
                            icone={Undo2}
                            aria-label={`Desfazer a categoria de ${l.descricao || "o movimento"}`}
                            disabled={ocupado}
                            onConfirma={() =>
                              void enviar({ acao: "estornar", eventoId: situacao[l.eventoId]?.eventoId }, "Categoria desfeita: o movimento voltou para sem categoria", (m) =>
                                avisar(m, "erro"),
                              )
                            }
                          >
                            Desfazer
                          </Segurar>
                        ) : (
                          <Segurar
                            pequeno
                            tom="texto"
                            icone={Undo2}
                            aria-label={`Estornar ${l.descricao || "o lançamento"}`}
                            disabled={ocupado}
                            onConfirma={() => void enviar({ acao: "estornar", eventoId: l.eventoId }, "Lançamento estornado", (m) => avisar(m, "erro"))}
                          >
                            Estornar
                          </Segurar>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tabela>
            </Cartao>
          )}

          {(p.resultado.receitas.length > 0 || p.resultado.despesas.length > 0) && (
            <Cartao titulo={`Resultado de ${brCompLongo(mes)}`}>
              <p className="mb-3 text-[13px] text-cinza">
                Pelo mês a que cada conta pertence, paga ou não. Sem dinheiro de terceiros, transferência entre bancos e devolução de empréstimo.
              </p>
              <Tabela>
                <thead>
                  <tr>
                    <th>Conta</th>
                    <th className="text-right">Realizado</th>
                    <th className="text-right">Em aberto</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["Receitas", p.resultado.receitas, p.resultado.totais.receitas],
                      ["Despesas", p.resultado.despesas, p.resultado.totais.despesas],
                    ] as const
                  ).flatMap(([nome, linhas, total]) => [
                    <tr key={nome} className="bg-linho">
                      <th scope="rowgroup" className="text-left">
                        {nome}
                      </th>
                      <td colSpan={2} className="text-right font-semibold">
                        {dinheiro(total)}
                      </td>
                    </tr>,
                    ...linhas.map((x) => (
                      <tr key={x.contaId}>
                        <td className="break-words">
                          {x.nome} <span className="text-[12px] text-cinza">{x.grupo}</span>
                          {x.referentes.map((r) => (
                            <span key={r} className="ml-2">
                              <Selo tom="alerta">ref. {brComp(r)}</Selo>
                            </span>
                          ))}
                        </td>
                        <td className="text-right">{dinheiro(x.realizado)}</td>
                        <td className="text-right text-cinza">{dinheiro(x.previsto)}</td>
                      </tr>
                    )),
                  ])}
                  <tr>
                    <th scope="row" className="text-left">
                      Resultado
                    </th>
                    <td colSpan={2} className={`text-right font-semibold ${p.resultado.totais.resultado < 0 ? "text-erro" : "text-ok"}`}>
                      {dinheiro(p.resultado.totais.resultado)}
                    </td>
                  </tr>
                </tbody>
              </Tabela>
            </Cartao>
          )}

          {p.compromissos.length > 0 && (
            <Cartao titulo="Contas fixas">
              <ul>
                {p.compromissos.map((c) => (
                  <li key={c.id} className="flex flex-wrap justify-between gap-x-4 border-b border-linha py-2 last:border-0">
                    <span className="min-w-0 break-words">
                      {c.descricao}
                      <span className="text-[13px] text-cinza">
                        {" "}
                        · {FREQUENCIAS.find((f) => f.id === c.freq)?.nome.toLowerCase()} desde {br(c.inicio)}
                        {c.vezes ? ` · ${c.vezes} vezes` : ""}
                      </span>
                    </span>
                    <b>{dinheiro(c.valor)}</b>
                  </li>
                ))}
              </ul>
            </Cartao>
          )}
        </>
      )}

      <Gaveta
        aberta={!!ed}
        titulo={ed?.fixa ? "Conta fixa" : "Nova conta"}
        sub={ed?.fixa ? "Aprovada uma vez aqui: cada vez nasce aprovada no mês dela." : undefined}
        onFecha={() => setEd(null)}
        rodape={
          <Botao tom="cheio" carregando={ocupado} onClick={() => void salvarConta()}>
            Salvar
          </Botao>
        }
      >
        {ed && (
          <div className="space-y-4">
            {avisoRascunho}
            {erroGaveta && <Nota tom="erro">{erroGaveta}</Nota>}
            <Escolha
              rotulo="Pagar ou receber"
              valor={ed.lado}
              onMuda={(lado) => muda({ lado, contaId: "" })}
              opcoes={[
                { id: "pagar", nome: "A pagar" },
                { id: "receber", nome: "A receber" },
              ]}
            />
            {campo(`${ids}d`, "O que é", <input id={`${ids}d`} className="campo" maxLength={200} value={ed.descricao} onChange={(e) => muda({ descricao: e.target.value })} />)}
            <div className="grid gap-3 sm:grid-cols-2">
              {campo(
                `${ids}c`,
                ehEmprestimo ? "Empréstimo" : "Categoria",
                <select id={`${ids}c`} className="campo" value={ed.contaId} onChange={(e) => muda({ contaId: e.target.value })}>
                  <option value="">Escolha</option>
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome} ({c.grupo})
                    </option>
                  ))}
                  {emprestimos.map((b) => (
                    <option key={b.id} value={b.id}>
                      Parcela: {b.nome}
                    </option>
                  ))}
                </select>,
              )}
              {p.areas.length > 1 &&
                campo(
                  `${ids}a`,
                  "Área",
                  <select id={`${ids}a`} className="campo" value={ed.area} onChange={(e) => muda({ area: e.target.value as Area })}>
                    {(ed.fixa ? p.aprova : p.areas).map((a) => (
                      <option key={a} value={a}>
                        {nomeArea(a)}
                      </option>
                    ))}
                  </select>,
                )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {campo(
                `${ids}v`,
                ed.fixa ? "Valor de cada vez" : "Valor",
                <input id={`${ids}v`} className="campo" inputMode="decimal" placeholder="0,00" value={ed.valor} onChange={(e) => muda({ valor: e.target.value })} />,
              )}
              {campo(
                `${ids}ve`,
                ed.fixa ? "Primeiro vencimento" : "Vencimento",
                <input id={`${ids}ve`} type="date" className="campo" value={ed.vencimento} onChange={(e) => muda({ vencimento: e.target.value })} />,
              )}
            </div>
            {ed.fixa ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {campo(
                  `${ids}f`,
                  "Repete",
                  <select id={`${ids}f`} className="campo" value={ed.freq} onChange={(e) => muda({ freq: e.target.value as Frequencia })}>
                    {FREQUENCIAS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nome}
                      </option>
                    ))}
                  </select>,
                )}
                {campo(
                  `${ids}n`,
                  "Quantas vezes",
                  <input id={`${ids}n`} className="campo" inputMode="numeric" value={ed.vezes} onChange={(e) => muda({ vezes: e.target.value.replace(/\D/g, "").slice(0, 3) })} />,
                  "Em branco: até alguém encerrar",
                )}
                {ehEmprestimo &&
                  campo(
                    `${ids}pr`,
                    "Quanto entrou no banco",
                    <input id={`${ids}pr`} className="campo" inputMode="decimal" value={ed.principal} onChange={(e) => muda({ principal: e.target.value })} />,
                    "Com ele, cada parcela se divide em juros (despesa) e dívida paga",
                  )}
                {p.bancos.some((b) => b.tipo === "banco") &&
                  campo(
                    `${ids}b`,
                    "Sai de qual banco",
                    <select id={`${ids}b`} className="campo" value={ed.bancoId} onChange={(e) => muda({ bancoId: e.target.value })}>
                      <option value="">Na hora de pagar</option>
                      {p.bancos
                        .filter((b) => b.tipo === "banco")
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.nome}
                          </option>
                        ))}
                    </select>,
                  )}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {campo(
                  `${ids}m`,
                  "Mês a que pertence",
                  <input
                    id={`${ids}m`}
                    type="month"
                    className="campo"
                    value={ed.competencia || ed.vencimento.slice(0, 7)}
                    onChange={(e) => muda({ competencia: e.target.value })}
                  />,
                  "Conta de novembro paga em dezembro: novembro",
                )}
                {campo(
                  `${ids}doc`,
                  "Nº do documento",
                  <input id={`${ids}doc`} className="campo" maxLength={60} value={ed.documento} onChange={(e) => muda({ documento: e.target.value })} />,
                )}
              </div>
            )}
            {campo(
              `${ids}q`,
              ed.lado === "pagar" ? "Para quem" : "De quem",
              <input id={`${ids}q`} className="campo" maxLength={120} value={ed.quem} onChange={(e) => muda({ quem: e.target.value })} />,
            )}
            {!ed.fixa &&
              campo(
                `${ids}o`,
                "Observação",
                <textarea id={`${ids}o`} className="campo min-h-20" maxLength={2000} value={ed.obs} onChange={(e) => muda({ obs: e.target.value })} />,
              )}
            {!ed.fixa && ed.lado === "pagar" && !p.aprova.includes(ed.area) && <Nota>Entra como "Falta aprovar" até Pedro, Cris ou Verônica aprovarem.</Nota>}
          </div>
        )}
      </Gaveta>

      <Gaveta
        aberta={!!pg}
        titulo={pg?.t.lado === "receber" ? "Receber" : "Pagar"}
        sub={pg ? `${pg.t.descricao} · ${dinheiro(pg.t.valor)}` : undefined}
        onFecha={() => setPg(null)}
        rodape={
          <Botao tom="cheio" carregando={ocupado} falta={[!pg?.contaId && (pg?.t.lado === "pagar" ? "saiu de qual banco" : "entrou em qual banco")]} onClick={() => void pagar()}>
            {`${pg?.t.lado === "receber" ? "Receber" : "Pagar"} ${dinheiro(totalPg)}`}
          </Botao>
        }
      >
        {pg && (
          <div className="space-y-4">
            {erroGaveta && <Nota tom="erro">{erroGaveta}</Nota>}
            {!p.bancos.length && <Nota tom="alerta">Nenhum banco cadastrado no financeiro novo ainda: eles entram com os saldos de partida.</Nota>}
            <div className="grid gap-3 sm:grid-cols-2">
              {campo(
                `${ids}pb`,
                pg.t.lado === "pagar" ? "Saiu de" : "Entrou em",
                <select id={`${ids}pb`} className="campo" value={pg.contaId} onChange={(e) => setPg({ ...pg, contaId: e.target.value })}>
                  <option value="">Escolha</option>
                  {p.bancos
                    .filter((b) => b.tipo === "banco" || (b.tipo === "cartao" && pg.t.lado === "pagar"))
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.nome}
                      </option>
                    ))}
                </select>,
              )}
              {campo(`${ids}pd`, "Dia", <input id={`${ids}pd`} type="date" className="campo" value={pg.data} onChange={(e) => setPg({ ...pg, data: e.target.value })} />)}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {campo(
                `${ids}pj`,
                "Juros",
                <input id={`${ids}pj`} className="campo" inputMode="decimal" placeholder="0,00" value={pg.juros} onChange={(e) => setPg({ ...pg, juros: e.target.value })} />,
              )}
              {campo(
                `${ids}pm`,
                "Multa",
                <input id={`${ids}pm`} className="campo" inputMode="decimal" placeholder="0,00" value={pg.multa} onChange={(e) => setPg({ ...pg, multa: e.target.value })} />,
              )}
              {campo(
                `${ids}pde`,
                "Desconto",
                <input
                  id={`${ids}pde`}
                  className="campo"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={pg.desconto}
                  onChange={(e) => setPg({ ...pg, desconto: e.target.value })}
                />,
              )}
            </div>
          </div>
        )}
      </Gaveta>

      <Gaveta
        aberta={!!tr}
        titulo="Transferir entre bancos"
        sub="Não é receita nem despesa: o dinheiro só muda de banco."
        onFecha={() => setTr(null)}
        rodape={
          <Botao tom="cheio" carregando={ocupado} falta={faltaNaTransferencia(tr)} onClick={() => void transferirAgora()}>
            {`Transferir ${dinheiro(tr ? Math.max(paraCentavos(tr.valor), 0) : 0)}`}
          </Botao>
        }
      >
        {tr && (
          <div className="space-y-4">
            {erroGaveta && <Nota tom="erro">{erroGaveta}</Nota>}
            <div className="grid gap-3 sm:grid-cols-2">
              {campo(
                `${ids}td`,
                "Saiu de",
                <select id={`${ids}td`} className="campo" value={tr.de} onChange={(e) => setTr({ ...tr, de: e.target.value })}>
                  {contasDeBanco.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nome}
                    </option>
                  ))}
                </select>,
              )}
              {campo(
                `${ids}tp`,
                "Entrou em",
                <select id={`${ids}tp`} className="campo" value={tr.para} onChange={(e) => setTr({ ...tr, para: e.target.value })}>
                  {contasDeBanco.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nome}
                    </option>
                  ))}
                </select>,
                tr.de && tr.de === tr.para ? "Escolha um banco diferente do de saída" : undefined,
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {campo(
                `${ids}tv`,
                "Valor",
                <input id={`${ids}tv`} className="campo" inputMode="decimal" placeholder="0,00" value={tr.valor} onChange={(e) => setTr({ ...tr, valor: e.target.value })} />,
              )}
              {campo(`${ids}tdia`, "Dia", <input id={`${ids}tdia`} type="date" className="campo" value={tr.data} onChange={(e) => setTr({ ...tr, data: e.target.value })} />)}
            </div>
            {campo(
              `${ids}tdesc`,
              "Para quê (opcional)",
              <input
                id={`${ids}tdesc`}
                className="campo"
                maxLength={200}
                placeholder="Ex.: parcela do empréstimo"
                value={tr.descricao}
                onChange={(e) => setTr({ ...tr, descricao: e.target.value })}
              />,
            )}
          </div>
        )}
      </Gaveta>

      <Gaveta
        aberta={!!cl}
        titulo="Classificar movimento"
        sub={cl ? `${br(cl.data)} · ${cl.original || "Sem descrição"} · ${cl.valor < 0 ? "saiu" : "entrou"} ${dinheiro(Math.abs(cl.valor))}` : undefined}
        onFecha={() => setCl(null)}
        rodape={
          <Botao tom="cheio" icone={Check} carregando={ocupado} falta={[!cl?.contaId && "categoria"]} onClick={() => void classificarAgora()}>
            {cl?.juntos && cl.iguais.length ? `Classificar ${cl.iguais.length + 1} movimentos` : "Classificar"}
          </Botao>
        }
      >
        {cl && (
          <div className="space-y-4">
            {erroGaveta && <Nota tom="erro">{erroGaveta}</Nota>}
            {campo(
              `${ids}cc`,
              cl.valor < 0 ? "Para onde foi o dinheiro" : "De onde veio o dinheiro",
              <select id={`${ids}cc`} className="campo" value={cl.contaId} onChange={(e) => setCl({ ...cl, contaId: e.target.value })}>
                <option value="">Escolha a categoria</option>
                {gruposDoMovimento.map((g) => (
                  <optgroup key={g} label={g}>
                    {categoriasDoMovimento
                      .filter((c) => c.grupo === g)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>,
              "O banco não muda: o valor só sai de “sem categoria” e entra no resultado do mês do movimento.",
            )}
            {campo(
              `${ids}ca`,
              "Área",
              <select id={`${ids}ca`} className="campo" value={cl.area} onChange={(e) => setCl({ ...cl, area: e.target.value as Area })}>
                {AREAS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome}
                  </option>
                ))}
              </select>,
            )}
            {campo(
              `${ids}cd`,
              "Nome no financeiro (opcional)",
              <input
                id={`${ids}cd`}
                className="campo"
                maxLength={200}
                placeholder={cl.original || "Ex.: tarifa do Pix"}
                value={cl.descricao}
                onChange={(e) => setCl({ ...cl, descricao: e.target.value })}
              />,
              "Vazio, fica o texto do extrato.",
            )}
            {cl.iguais.length > 0 && (
              <label className="flex min-h-11 cursor-pointer items-start gap-2 text-[13px]">
                <input type="checkbox" className="mt-0.5 size-4 accent-carvao" checked={cl.juntos} onChange={(e) => setCl({ ...cl, juntos: e.target.checked })} />
                <span>
                  Classificar junto {cl.iguais.length === 1 ? "o outro movimento" : `os outros ${cl.iguais.length} movimentos`} deste mês com o mesmo texto do extrato e no mesmo
                  sentido
                </span>
              </label>
            )}
          </div>
        )}
      </Gaveta>
    </div>
  );
}
