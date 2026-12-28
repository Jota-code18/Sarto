"use client";
import { Check, Download, Plus, RotateCcw, Trash2, X } from "lucide-react";
import Link from "next/link";
import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";
import { usePosso } from "@/componentes/ficha";
import { Formulario, type GrupoDef } from "@/componentes/formulario";
import { useRascunho } from "@/componentes/rascunho";
import { Abas, Botao, Confirmar, estiloBotao, Gaveta, Nota, Selo, Tabela, Vazio } from "@/componentes/ui";
import { comAcordoAssinado, enviosDoCaso } from "@/lib/acordo";
import { arquivosDe } from "@/lib/anexos";
import { apagar } from "@/lib/arquivos";
import { br, brComp, hoje, prazo } from "@/lib/datas";
import {
  arrumarDespejo,
  conferirDespejo,
  type Debito,
  DESFECHOS,
  debitoDoContrato,
  diasParaSair,
  ETAPAS_DESPEJO,
  etapaDe,
  liminar,
  MOTIVOS,
  paraQuitar,
  prazosDoCaso,
  quitouAntes,
} from "@/lib/despejo";
import { baixarArquivo, brl, csv, novoId, num } from "@/lib/formato";
import { NOMES_GARANTIA, semInquilino, tipoGarantia } from "@/lib/locacao";
import { acao, useSarto } from "@/lib/store";
import { podeVer } from "@/lib/telas";
import type { Anexo, Contrato, Despejo } from "@/lib/tipos";
import { Acordo } from "./acordo";
import { Notificacao } from "./notificacao";

type AbaCaso = "prazos" | "divida" | "notificacao" | "acordo" | "dados";
const opcoes = (o: Record<string, string>) => Object.entries(o).map(([id, nome]) => ({ id, nome }));
const porDivida = (v: Record<string, unknown>) => v.motivo === "falta_pagamento";
const SEM_ACESSO: string[] = [];

const grupos = (contratos: { id: string; nome: string }[], saida: number): GrupoDef[] => [
  {
    grupo: "Caso",
    campos: [
      { k: "contratoId", nome: "Contrato", tipo: "opcoes", opcoes: contratos, col: 6, obrigatorio: true },
      { k: "motivo", nome: "Motivo", tipo: "opcoes", opcoes: opcoes(MOTIVOS), col: 3 },
      { k: "advogado", nome: "Advogado", col: 3 },
    ],
  },
  {
    grupo: "Antes da ação",
    descricao: "A etapa muda sozinha conforme as datas.",
    campos: [
      { k: "notificadoEm", nome: "Inquilino notificado em", tipo: "data", col: 3 },
      { k: "respostaAte", nome: "Prazo dado na notificação", tipo: "data", col: 3 },
      { k: "acordoEm", nome: "Acordo firmado em", tipo: "data", col: 3 },
      { k: "fiadorSaiuEm", nome: "Fiador avisou que sai em", tipo: "data", col: 3, dica: "Ele ainda responde por 120 dias" },
    ],
  },
  {
    grupo: "Ação",
    campos: [
      { k: "processo", nome: "Número do processo", col: 6, dica: "20 dígitos, com ou sem pontos" },
      { k: "vara", nome: "Vara", col: 3 },
      { k: "ajuizadaEm", nome: "Ação proposta em", tipo: "data", col: 3 },
      { k: "citadoEm", nome: "Inquilino citado em", tipo: "data", col: 3 },
      { k: "complementoEm", nome: "Chamado a completar o depósito em", tipo: "data", col: 3, se: porDivida },
    ],
  },
  {
    grupo: "Sentença e saída",
    campos: [
      { k: "sentencaEm", nome: "Sentença em", tipo: "data", col: 3 },
      { k: "intimadoSaidaEm", nome: "Ordem de saída recebida em", tipo: "data", col: 3 },
      {
        k: "diasSaida",
        nome: "Prazo para sair",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "", nome: `Pela lei: ${saida} dias` },
          { id: "15", nome: "15 dias, pela sentença" },
          { id: "30", nome: "30 dias, pela sentença" },
        ],
      },
      { k: "desocupadoEm", nome: "Imóvel desocupado em", tipo: "data", col: 3 },
    ],
  },
  {
    grupo: "Custas e honorários",
    campos: [
      { k: "custas", nome: "Custas até agora", tipo: "dinheiro", col: 2 },
      {
        k: "custasDe",
        nome: "Quem paga",
        tipo: "opcoes",
        col: 2,
        opcoes: [
          { id: "", nome: "A definir" },
          { id: "sarto", nome: "Sarto" },
          { id: "proprietario", nome: "Proprietário" },
        ],
      },
      { k: "honorariosPct", nome: "Honorários (%)", tipo: "numero", col: 2, dica: "10%, se o contrato não disser outro" },
    ],
  },
  {
    grupo: "Encerramento",
    campos: [
      { k: "fim.como", nome: "Como terminou", tipo: "opcoes", col: 3, opcoes: [{ id: "", nome: "Em andamento" }, ...opcoes(DESFECHOS)] },
      { k: "fim.em", nome: "Encerrado em", tipo: "data", col: 3, se: (v) => !!v.fim },
      { k: "obs", nome: "Observações", tipo: "area", col: 6, linhas: 3 },
    ],
  },
];

/** Todos os arquivos guardados no caso: os comprovantes de envio e o acordo assinado fora do painel */
const arquivosDoCaso = (d: Despejo) => [...(d.envios ?? []).map((e) => e.comprovante), d.acordo?.assinado].flatMap((a) => arquivosDe(a).map((x) => x.chave));

/** Ao escolher como terminou, a data vem com hoje; "Em andamento" reabre o caso */
const comFim = (d: Despejo): Despejo => {
  if (d.fim?.como) return d.fim.em ? d : { ...d, fim: { ...d.fim, em: hoje() } };
  const { fim: _, ...resto } = d;
  return resto;
};

function Divida({ d, k, debito, salvo, onMuda }: { d: Despejo; k: Contrato; debito: Debito; salvo: boolean; onMuda: (d: Despejo) => void }) {
  const q = paraQuitar(d, debito.total);
  const planilha = () =>
    baixarArquivo(
      `divida-${k.codigo.replace(/[^\w-]+/g, "-")}-${hoje()}.csv`,
      csv([
        ["Referência", "Vencimento", "Valor", "Dias de atraso", "Multa", "Juros", "Total"],
        ...debito.linhas.map((l) => [brComp(l.comp), br(l.vencimento), l.valor, l.dias, l.multa, l.juros, l.total]),
        ...(d.comContas ? debito.contas.map((c) => [`${c.nome} ${brComp(c.comp)}`, br(c.vencimento), c.valor ?? "", "", "", "", c.valor ?? ""]) : []),
        ["Total", "", "", "", "", "", debito.total],
      ]),
      "text/csv;charset=utf-8",
    );
  return (
    <div className="space-y-6">
      {debito.linhas.length === 0 ? (
        <Vazio>Nenhuma fatura vencida em aberto neste contrato.</Vazio>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <th>Fatura</th>
              <th>Vencimento</th>
              <th className="n">Valor</th>
              <th className="n">Multa</th>
              <th className="n">Juros</th>
              <th className="n">Total</th>
            </tr>
          </thead>
          <tbody>
            {debito.linhas.map((l) => (
              <tr key={l.id}>
                <td className="font-medium">{brComp(l.comp)}</td>
                <td>
                  <span>
                    {br(l.vencimento)}
                    <span className="block text-[13px] text-cinza">
                      {l.dias} {l.dias === 1 ? "dia" : "dias"}
                    </span>
                  </span>
                </td>
                <td className="n">{brl(l.valor)}</td>
                <td className="n">{brl(l.multa)}</td>
                <td className="n">{brl(l.juros)}</td>
                <td className="n font-medium">{brl(l.total)}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
      {debito.contas.length > 0 && (
        <section aria-labelledby="contas-atraso">
          <h3 id="contas-atraso" className="text-[15px] font-semibold">
            Contas do imóvel em atraso
          </h3>
          <ul className="mt-2 divide-y divide-linha border-y border-linha text-[13px]">
            {debito.contas.map((c) => (
              <li key={c.id} className="flex justify-between gap-4 py-2">
                <span>
                  {c.nome}, {brComp(c.comp)}
                </span>
                <span className="tabular-nums">{c.valor ? brl(c.valor) : "sem valor em Encargos"}</span>
              </li>
            ))}
          </ul>
          <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-3">
            <input type="checkbox" className="size-[18px] accent-carvao" checked={!!d.comContas} onChange={(e) => onMuda({ ...d, comContas: e.target.checked })} />
            <span>Somar estas contas à dívida</span>
          </label>
        </section>
      )}
      <dl className="ml-auto grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-[14px] tabular-nums">
        <dt className="font-semibold">Dívida até hoje</dt>
        <dd className="text-right font-semibold">{brl(debito.total)}</dd>
        {debito.total > 0 && d.motivo === "falta_pagamento" && (
          <>
            <dt className="text-cinza">Honorários de {num(d.honorariosPct, Number.isInteger(d.honorariosPct) ? 0 : 1)}%</dt>
            <dd className="text-right">{brl(q.honorarios)}</dd>
            <dt className="text-cinza">Custas</dt>
            <dd className="text-right">{brl(q.custas)}</dd>
            <dt className="font-semibold">Para quitar dentro da ação</dt>
            <dd className="text-right font-semibold">{brl(q.total)}</dd>
          </>
        )}
      </dl>
      <p className="text-[13px] text-cinza">
        Multa de {num(k.multaPct)}% e juros de {num(k.jurosMes)}% ao mês, do contrato. Sem correção monetária.
      </p>
      {debito.total > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Botao pequeno icone={Download} onClick={planilha}>
            Baixar planilha
          </Botao>
          {salvo ? (
            <a className={estiloBotao("linha", true)} href={`/imprimir?tipo=debito&id=${encodeURIComponent(d.id)}`} target="_blank" rel="noreferrer">
              PDF para a ação
            </a>
          ) : (
            <span className="text-[13px] text-cinza">Salve o caso para gerar o PDF.</span>
          )}
        </div>
      )}
    </div>
  );
}

/** Uma linha com data e texto: prazo ou anotação */
function Linha({
  data,
  texto,
  nome,
  longo,
  onMuda,
  onTira,
}: {
  data: string;
  texto: string;
  nome: string;
  longo?: boolean;
  onMuda: (data: string, texto: string) => void;
  onTira: () => void;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
      <input type="date" className="campo" aria-label={`Data: ${nome}`} value={data} onChange={(e) => onMuda(e.target.value, texto)} />
      {longo ? (
        <textarea className="campo max-sm:col-span-2 max-sm:row-start-2" rows={2} aria-label={`Texto: ${nome}`} value={texto} onChange={(e) => onMuda(data, e.target.value)} />
      ) : (
        <input
          className="campo max-sm:col-span-2 max-sm:row-start-2"
          aria-label={`Nome: ${nome}`}
          placeholder="Audiência, contestação"
          value={texto}
          onChange={(e) => onMuda(data, e.target.value)}
        />
      )}
      <Botao tom="texto" pequeno icone={X} aria-label={`Tirar ${nome}`} onClick={onTira} />
    </li>
  );
}

function Prazos({ d, onMuda }: { d: Despejo; onMuda: (d: Despejo) => void }) {
  const h = hoje();
  const lista = prazosDoCaso(d);
  const cumprir = (id: string) => {
    const { [id]: ja, ...resto } = d.cumpridos ?? {};
    onMuda({ ...d, cumpridos: ja ? resto : { ...resto, [id]: acao().feito() } });
  };
  return (
    <div className="space-y-8">
      <section aria-labelledby="prazos-caso">
        <h3 id="prazos-caso" className="text-[15px] font-semibold">
          Prazos
        </h3>
        {lista.length === 0 ? (
          <p className="mt-2 text-cinza">Nenhum prazo. Eles aparecem quando você preenche a notificação, a citação ou a ordem de saída em Dados.</p>
        ) : (
          <ul className="mt-2 divide-y divide-linha border-y border-linha">
            {lista.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <div className="min-w-0">
                  <p className={p.feito ? "text-cinza line-through" : "font-medium"}>{p.nome}</p>
                  <p className="text-[13px] text-cinza">
                    <span className={!p.feito && !d.fim && p.em <= h ? "font-medium text-erro" : undefined}>
                      {br(p.em)}, {prazo(p.em, h)}
                    </span>
                    {p.base && `. ${p.base}`}
                    {p.feito && `. Cumprido, marcado por ${p.feito.por}`}
                  </p>
                </div>
                <Botao pequeno icone={p.feito ? RotateCcw : Check} aria-label={`${p.feito ? "Reabrir" : "Marcar como cumprido"}: ${p.nome}`} onClick={() => cumprir(p.id)}>
                  {p.feito ? "Reabrir" : "Cumprido"}
                </Botao>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[13px] text-cinza">Contados em dias corridos, a data mais cedo. Se a contagem do processo for outra, anote a data certa abaixo.</p>
        {d.prazos.length > 0 && (
          <ul className="mt-4 space-y-3">
            {d.prazos.map((p, i) => (
              <Linha
                key={p.id}
                nome={`prazo anotado ${i + 1}`}
                data={p.em}
                texto={p.nome}
                onMuda={(em, nome) => onMuda({ ...d, prazos: d.prazos.map((x) => (x.id === p.id ? { ...x, em, nome } : x)) })}
                onTira={() => onMuda({ ...d, prazos: d.prazos.filter((x) => x.id !== p.id) })}
              />
            ))}
          </ul>
        )}
        <Botao className="mt-3" pequeno icone={Plus} onClick={() => onMuda({ ...d, prazos: [...d.prazos, { id: novoId(), nome: "", em: "" }] })}>
          Anotar prazo
        </Botao>
      </section>
      <section aria-labelledby="andamentos-caso">
        <h3 id="andamentos-caso" className="text-[15px] font-semibold">
          Andamento
        </h3>
        {d.andamentos.length > 0 && (
          <ul className="mt-2 space-y-3">
            {d.andamentos.map((a, i) => (
              <Linha
                key={a.id}
                longo
                nome={`anotação ${i + 1}`}
                data={a.em}
                texto={a.texto}
                onMuda={(em, texto) => onMuda({ ...d, andamentos: d.andamentos.map((x) => (x.id === a.id ? { ...x, em, texto } : x)) })}
                onTira={() => onMuda({ ...d, andamentos: d.andamentos.filter((x) => x.id !== a.id) })}
              />
            ))}
          </ul>
        )}
        <Botao
          className="mt-3"
          pequeno
          icone={Plus}
          onClick={() => onMuda({ ...d, andamentos: [{ id: novoId(), em: hoje(), texto: "", por: acao().feito().por }, ...d.andamentos] })}
        >
          Anotar andamento
        </Botao>
      </section>
    </div>
  );
}

export function GavetaCaso({ ed, setEd }: { ed: Despejo | null; setEd: Dispatch<SetStateAction<Despejo | null>> }) {
  const { dados } = useSarto();
  const { salvar, remover, avisar, registrar } = acao();
  const perfil = useSarto((s) => s.perfil);
  const acessos = useSarto((s) => s.sessao?.acessos ?? SEM_ACESSO);
  const grava = usePosso("despejos", true);
  const rascunho = useRascunho("despejo", ed, setEd, dados.despejos);
  const salvo = ed ? dados.despejos.find((x) => x.id === ed.id) : undefined;
  const [aba, setAba] = useState<AbaCaso>("dados");
  const [apaga, setApaga] = useState(false);
  // o envio de um arquivo demora: ele entra no caso como está na hora em que termina
  const vivo = useRef(ed);
  useEffect(() => {
    vivo.current = ed;
  }, [ed]);
  const id = ed?.id;
  // caso novo começa pelos dados; o que já existe, pelos prazos
  // biome-ignore lint/correctness/useExhaustiveDependencies: só ao abrir outro caso; salvar não troca a aba
  useEffect(() => setAba(salvo ? "prazos" : "dados"), [id]);

  const k = dados.contratos.find((x) => x.id === ed?.contratoId);
  const contratos = dados.contratos
    .filter((x) => (x.status !== "encerrado" && !semInquilino(x)) || x.id === ed?.contratoId)
    .map((x) => ({ id: x.id, nome: [x.imovel, x.inquilino.nome].filter(Boolean).join(", ") || x.codigo }))
    .sort((a, b) => a.nome.localeCompare(b.nome));
  const outroAberto = ed && !ed.fim && dados.despejos.some((x) => x.id !== ed.id && x.contratoId === ed.contratoId && !x.fim && ed.contratoId);
  const debito = ed && k ? debitoDoContrato(k, dados.cobrancas, dados.contasInquilino, ed.comContas) : null;
  const antes = ed ? quitouAntes(ed, dados.despejos, dados.contratos) : null;
  const avisos = ed ? conferirDespejo(ed) : [];
  const lim = ed && k && !ed.ajuizadaEm && !ed.fim ? liminar(ed.motivo, k) : null;
  const garantia = k && tipoGarantia(k);

  /** Grava o caso e deixa a gaveta aberta: gerar um texto e mandar para assinatura usam o que está salvo */
  const guardar = (x: Despejo): Despejo => {
    // o acordo pode ter sido assinado com a gaveta aberta: a data dele não se perde ao salvar
    const d = comAcordoAssinado(arrumarDespejo(x), dados.assinaturas);
    const [era, ficou] = [salvo && etapaDe(salvo), etapaDe(d)];
    salvar("despejos", d);
    if (era !== ficou) registrar("Jurídico", `${era ? "mudou o" : "abriu"} caso de despejo (${k?.imovel ?? ""})${era ? `: ${ETAPAS_DESPEJO[ficou]}` : ""}`);
    return d;
  };
  const guardarAberto = (x: Despejo) => {
    const d = guardar(x);
    setEd(d);
    return d;
  };
  const gravar = () => {
    if (!ed) return;
    guardar(ed);
    avisar("Caso salvo");
    setEd(null);
  };
  /** Anexar ou tirar um arquivo já grava o caso, mesmo o novo: o arquivo sobe na hora, e não pode ficar guardado sem dono */
  const anexar = (alvo: string) => (f: (d: Despejo) => Despejo, anexo: Anexo | undefined) => {
    const aberto = vivo.current?.id === alvo ? vivo.current : null;
    const gravado = acao().dados.despejos.find((x) => x.id === alvo);
    const base = aberto ?? gravado;
    const novo = base && f(base);
    const dele = novo ? arquivosDoCaso(novo) : [];
    // fechou sem salvar com o arquivo ainda a caminho: não há mais onde pôr, então ele não fica
    const soltos = arquivosDe(anexo).filter((x) => !dele.includes(x.chave));
    for (const x of soltos) void apagar(x.chave).catch(() => undefined);
    if (soltos.length) avisar("O caso foi fechado antes de o arquivo terminar de subir. Anexe de novo.", "erro");
    if (!novo || soltos.length) return;
    if (aberto) setEd(novo);
    salvar("despejos", arrumarDespejo(novo));
    if (!gravado) registrar("Jurídico", `abriu caso de despejo (${k?.imovel ?? ""})`);
  };
  // o que foi para o ClickSign não some do painel: o caso é encerrado, não apagado
  const noClicksign = salvo ? enviosDoCaso(salvo, dados.assinaturas).length > 0 : false;
  const textos = salvo ? dados.minutas.filter((m) => m.despejoId === salvo.id) : [];
  const arquivos = salvo ? arquivosDoCaso(salvo) : [];
  const apagarCaso = () => {
    if (!salvo) return;
    for (const c of arquivos) void apagar(c).catch(() => undefined);
    for (const m of textos) remover("minutas", m.id);
    remover("despejos", salvo.id);
    registrar("Jurídico", `apagou caso de despejo (${k?.imovel ?? ""})`);
    // com arquivo apagado não há como desfazer: por isso a pergunta antes
    avisar(
      "Caso apagado",
      "ok",
      arquivos.length
        ? undefined
        : () => {
            salvar("despejos", salvo);
            for (const m of textos) salvar("minutas", m);
          },
    );
    setApaga(false);
    setEd(null);
  };
  const fontes = ed && k ? { d: ed, k, cobrancas: dados.cobrancas, contas: dados.contasInquilino } : null;

  return (
    <Gaveta
      aberta={!!ed}
      larga
      titulo={salvo ? "Caso de despejo" : "Abrir caso de despejo"}
      sub={k && [k.imovel, k.inquilino.nome].filter(Boolean).join(", ")}
      onFecha={() => setEd(null)}
      rodape={
        ed && (
          <>
            {salvo && grava && !noClicksign && (
              <Botao tom="texto" icone={Trash2} onClick={() => (arquivos.length ? setApaga(true) : apagarCaso())}>
                Apagar caso
              </Botao>
            )}
            {k && podeVer(perfil, "/locacao", acessos) && (
              <Link className={estiloBotao()} href={`/locacao?c=${encodeURIComponent(k.id)}`}>
                Ver contrato
              </Link>
            )}
            <Botao tom="cheio" disabled={!grava} falta={[!ed.contratoId && "contrato"]} onClick={gravar}>
              Salvar caso
            </Botao>
          </>
        )
      }
    >
      {ed && (
        <div className="space-y-5">
          {rascunho}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
            <Selo tom={ed.fim ? "neutro" : "forte"}>{ETAPAS_DESPEJO[etapaDe(ed)]}</Selo>
            <span className="text-cinza">Aberto em {br(ed.abertoEm)}</span>
            {k && <span className="text-cinza">Garantia: {garantia ? NOMES_GARANTIA[garantia] : "não informada no contrato"}</span>}
          </div>
          {outroAberto && <Nota tom="alerta">Este contrato já tem outro caso em andamento.</Nota>}
          {antes && (
            <Nota tom="alerta">
              Este inquilino já encerrou uma ação pagando, em {br(antes)}. A lei só aceita isso uma vez a cada 24 meses: nesta ação, pagar não impede o despejo.
            </Nota>
          )}
          {avisos.length > 0 && <Nota tom="alerta">{avisos.join(". ")}.</Nota>}
          {debito && ed.motivo === "falta_pagamento" && !ed.fim && debito.linhas.length === 0 && (
            <Nota tom="ok">Nenhuma fatura vencida em aberto. Confira se o caso pode ser encerrado.</Nota>
          )}
          <Abas
            atual={aba}
            onMuda={setAba}
            itens={[
              { id: "prazos", nome: "Prazos" },
              { id: "divida", nome: "Dívida" },
              { id: "notificacao", nome: "Notificação" },
              { id: "acordo", nome: "Acordo" },
              { id: "dados", nome: "Dados" },
            ]}
          />
          {aba === "prazos" && <Prazos d={ed} onMuda={setEd} />}
          {aba === "divida" &&
            (k && debito ? <Divida d={ed} k={k} debito={debito} salvo={!!salvo} onMuda={setEd} /> : <Vazio>Escolha o contrato em Dados para ver a dívida.</Vazio>)}
          {(aba === "notificacao" || aba === "acordo") && !fontes && <Vazio>Escolha o contrato em Dados primeiro.</Vazio>}
          {aba === "notificacao" && fontes && <Notificacao x={fontes} divida={debito?.total ?? 0} guardar={() => guardarAberto(ed)} onMuda={setEd} onAnexo={anexar(ed.id)} />}
          {aba === "acordo" && fontes && <Acordo x={fontes} guardar={() => guardarAberto(ed)} onMuda={setEd} onAnexo={anexar(ed.id)} />}
          {aba === "dados" && (
            <>
              {lim && (
                <Nota>
                  <b className="font-semibold">{lim.cabe ? "Liminar possível." : "Sem liminar."}</b> {lim.texto} Quem confirma é a advogada.
                </Nota>
              )}
              <Formulario grupos={grupos(contratos, diasParaSair({ ...ed, diasSaida: "" }))} valor={ed} onMuda={(v) => setEd(comFim(v))} />
            </>
          )}
          <Confirmar
            aberta={apaga}
            titulo="Apagar este caso?"
            texto={`${arquivos.length === 1 ? "O arquivo anexado também é apagado" : `Os ${arquivos.length} arquivos anexados também são apagados`}, e não dá para desfazer.`}
            sim="Apagar caso"
            onSim={apagarCaso}
            onNao={() => setApaga(false)}
          />
        </div>
      )}
    </Gaveta>
  );
}
