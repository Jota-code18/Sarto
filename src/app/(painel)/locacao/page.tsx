"use client";
import { useRascunho } from "@/componentes/rascunho";
import { type AbaDeContratos, abaDoContrato, comLocacao, juntarDossies, prazoDaAdministracao, semLocacao, trocarModalidade } from "@/lib/administracao";
import { CertidoesSoltas } from "@/componentes/certidoesSoltas";
import { ContasPagamento } from "@/componentes/contasPagamento";
import { Coproprietarios, OutrosFiadores, QuemMaisAluga } from "@/componentes/partesDoContrato";
import { AbaDossie } from "@/componentes/dossie";
import { type AlvoConta, CelulaConta, GavetaConta } from "@/componentes/encargos";
import { FinanceiroLigado } from "@/componentes/financeiroLigado";
import { useBusca } from "@/componentes/busca";
import { apagarAnexos } from "@/lib/arquivos";
import { Download, FileText, Plus, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePosso } from "@/componentes/ficha";
import { EscolhaDoContrato, gravarDossieNovo, semDossieNovo, useEscolhaDoContrato } from "@/componentes/escolhaDoContrato";
import { CampoNumero, FaltaParaSalvar, Formulario, obrigatoriosVazios } from "@/componentes/formulario";
import { BuscarCep } from "@/componentes/cep";
import { ReguaDoContrato } from "@/componentes/emails";
import { FaturasDoContrato, GavetaFatura } from "@/componentes/fatura";
import { FiltrosSalvos } from "@/componentes/filtrosSalvos";
import { LancamentosContrato } from "@/componentes/lancamentosContrato";
import { ConfirmarSenha } from "@/componentes/senha";
import { comContas, contasDe, faltaNasContas } from "@/lib/contasPagamento";
import { Abas, Botao, Busca, Cabecalho, Confirmar, Copiar, cx, Escolha, estiloBotao, Gaveta, ListaInfo, Nota, Numero, Numeros, Selo, Vazio, Tabela } from "@/componentes/ui";
import { useParam } from "@/componentes/uso";
import { certidoesPorEscolher, montarDossie } from "@/lib/certidoes";
import { br, brComp, competencia, hoje, lerData, maisComp, maisMeses, prazo } from "@/lib/datas";
import { lerCsv } from "@/lib/extrato";
import { baixarArquivo, brl, csv, lerValor, novoId, num, semAcento } from "@/lib/formato";
import { comDocsNoContrato } from "@/lib/docsNoChecklist";
import { faltaEscolher, resumoDocumentos, situacaoDocumentos } from "@/lib/documentos";
import { dossieDe, partesDoDossie, tituloDoDossie } from "@/lib/dossieLocacao";
import { faltaNasOutrasPartes } from "@/lib/partes";
import { emAberto } from "@/lib/fatura";
import { aPedir, CONTAS, comPedido, encargosDoMes, modoEncargos, textoPedido } from "@/lib/encargos";
import {
  type Alerta,
  alertasContrato,
  CHECK_CONTRATO,
  CHECK_SAIDA,
  caucaoADevolver,
  corContrato,
  emLocacao,
  intermediacao,
  mobiliaDe,
  multaRescisoria,
  proximoReajuste,
  renovar,
  semInquilino,
  taxaAdm,
  tipoGarantia,
  valorTaxaAdm,
} from "@/lib/locacao";
import { aluguelNoFim, aluguelVigente, comNovoAluguel, faltaNasFaixas, proximaFaixa } from "@/lib/condicoes";
import { acumulado12, buscarIndice, novoAluguel } from "@/lib/reajuste";
import { pode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { Contrato, Regras } from "@/lib/tipos";
import { AluguelEscalonado, CondicoesEspeciais } from "@/componentes/condicoes";
import { entraNaDimob } from "@/lib/dimob";
import { dosOutros } from "@/lib/busca";
import { faltaNosDonos, faltaNosOcupantes, mudouDestino } from "@/lib/donos";
import { GRUPOS, gruposDe } from "./campos";
import { ChecklistDaSaida, ChecklistDoContrato } from "./checklist";
import { CadastroEmEtapas, type ContratoNovo, etapaDeEscolha, etapaGuardada } from "./etapas";
import { COR, VisaoDoContrato } from "./visao";

type Aba = "visao" | "dados" | "documentos" | "dossie" | "faturas" | "contas" | "saida";
const ABAS: { id: Aba; nome: string; se?: (k: Contrato) => boolean }[] = [
  { id: "visao", nome: "Visão geral" },
  { id: "dados", nome: "Dados do contrato" },
  { id: "documentos", nome: "Checklist e documentos" },
  { id: "dossie", nome: "Dossiê" },
  { id: "faturas", nome: "Faturas", se: emLocacao },
  { id: "contas", nome: "Contas do imóvel", se: (k) => !intermediacao(k) },
  { id: "saida", nome: "Saída", se: emLocacao },
];

const NOME_COR = { verde: "Em dia", amarelo: "Atenção", vermelho: "Resolver" };

/** Contrato antigo abre com os campos novos já lidos do que ele tinha */
const comPadroes = (k: Contrato): Contrato => ({
  ...k,
  mobilia: mobiliaDe(k),
  encargos: modoEncargos(k),
  pagamento: k.pagamento ?? "vencido",
  repasseModo: k.repasseModo ?? "dia_fixo",
  garantiaTipo: tipoGarantia(k),
  rescisoriaModo: k.rescisoriaModo ?? "pct_restante",
  adm: { renovaAuto: true, prazo: "determinado", ...k.adm },
  dimob: entraNaDimob(k),
});

/** O contrato com o aluguel que vale hoje: no escalonado, o campo Aluguel é só o 1º valor */
const comAluguelDeHoje = (k: Contrato): Contrato => ({ ...k, aluguel: aluguelVigente(k, hoje()) });
/** Renovação assinada: novo prazo e novo valor. A taxa de renovação sai do 1º aluguel do novo período. */
function Renovar({ k, r, onRenovar }: { k: Contrato; r: Regras; onRenovar: (n: Contrato) => void }) {
  const [fim, setFim] = useState(maisMeses(k.fim, 12));
  const [valor, setValor] = useState(String(aluguelNoFim(k)));
  const feito = acao().feito;
  return (
    <details className="rounded-xl border border-linha px-4 py-2">
      <summary className="flex min-h-11 cursor-pointer items-center text-[13px] font-semibold uppercase tracking-wide">Renovar contrato</summary>
      <div className="flex flex-wrap items-end gap-3 pb-2">
        <label className="text-[12px] font-medium">
          Novo fim
          <input type="date" className="campo mt-1" value={fim} onChange={(e) => setFim(e.target.value)} />
        </label>
        <label className="text-[12px] font-medium">
          Novo aluguel
          <input className="campo mt-1 tabular-nums" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        <Botao
          falta={fim > k.fim ? [!(lerValor(valor) > 0) && "novo aluguel"] : `O novo fim precisa ser depois de ${br(k.fim)}.`}
          onClick={() => onRenovar(renovar(k, fim, lerValor(valor), feito()))}
        >
          Registrar renovação
        </Botao>
      </div>
      <p className="pb-2 text-[12px] text-cinza">
        A taxa de renovação ({num(k.taxaRenovacaoPct || r.taxaRenovacao)}% do aluguel) sai do repasse do 1º aluguel do novo período, somada à de administração. Pelo funil de
        contrato (operação Renovação) o jurídico redige o termo e o painel renova ao finalizar.
      </p>
    </details>
  );
}

/** Multa rescisória pela saída antes do fim, com a parte da Sarto e a do proprietário */
function Rescisoria({ k }: { k: Contrato }) {
  const { dados, regras } = useSarto();
  const { salvar, avisar, registrar } = acao();
  const [dia, setDia] = useState(hoje());
  const [semAviso, setSemAviso] = useState(false);
  const m = multaRescisoria(k, dia, regras, semAviso);
  const aberta = dados.cobrancas.filter((c) => c.contratoId === k.id && emAberto(c)).sort((a, b) => b.comp.localeCompare(a.comp))[0];
  const livre = aberta && (!aberta.extra || /^multa rescis/i.test(aberta.extraMotivo));
  return (
    <section className="space-y-3">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide">Multa rescisória</h3>
      <label className="block max-w-56 text-[12px] font-medium">
        Data da saída
        <input type="date" className="campo mt-1" value={dia} onChange={(e) => setDia(e.target.value)} />
      </label>
      {!!k.multaSemAviso && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px]">
          <input type="checkbox" className="size-[18px] accent-carvao" checked={semAviso} onChange={(e) => setSemAviso(e.target.checked)} />
          Saiu sem os {k.avisoPrevioDias || 30} dias de aviso (mais {num(k.multaSemAviso)} {k.multaSemAviso === 1 ? "aluguel" : "aluguéis"})
        </label>
      )}
      <ListaInfo
        itens={[
          ["Faltam", `${m.faltam} dias (${num(m.mesesFaltam)} meses)`],
          ...(m.aviso
            ? ([
                ["Rescisória", brl(m.rescisoria)],
                ["Sem aviso prévio", brl(m.aviso)],
              ] as [string, string][])
            : []),
          ["Multa", brl(m.valor)],
          ["Fica com a Sarto", `${num(regras.parteSartoRescisoria)}% = ${brl(m.sarto)}`],
          ["Vai ao proprietário", brl(m.proprietario)],
        ]}
      />
      <p className="text-[12px] text-cinza">
        Proporcional ao tempo que falta, como manda a Lei do Inquilinato. Combinado diferente (outro %, aluguéis, isenção)? Ajuste em Dados do contrato ou dispense no checklist.
      </p>
      <Botao
        pequeno
        disabled={!m.valor}
        falta={aberta ? !livre && "A cobrança aberta já tem outro valor extra." : "Gere a cobrança do mês em Cobranças primeiro."}
        onClick={() => {
          if (!aberta) return;
          salvar("cobrancas", { ...aberta, extra: m.valor, extraMotivo: "Multa rescisória" });
          registrar("Locação", `lançou multa rescisória de ${brl(m.valor)} em ${k.imovel}`);
          avisar("Multa lançada na cobrança aberta. Na baixa, a parte do proprietário entra no repasse.");
        }}
      >
        Cobrar na cobrança aberta
      </Botao>
    </section>
  );
}

function Reajuste({ k, onAplicar }: { k: Contrato; onAplicar: (valor: number, data: string) => void }) {
  const [st, setSt] = useState<"" | "buscando" | "erro">("");
  const [r, setR] = useState<ReturnType<typeof acumulado12>>(null);
  const perfil = useSarto((s) => s.perfil);
  const data = proximoReajuste(k);
  const buscar = async () => {
    setSt("buscando");
    try {
      setR(acumulado12(await buscarIndice(k.indice, data.slice(0, 7)), data.slice(0, 7)));
      setSt("");
    } catch {
      setSt("erro");
    }
  };
  // escalonado: reajusta o valor da faixa que vale na data
  const base = aluguelVigente(k, data);
  const seguinte = proximaFaixa(k, data);
  const n = r && novoAluguel(base, r.pct);
  return (
    <div className="rounded-[var(--radius-cartao)] bg-linho p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          Próximo reajuste em <strong className="font-semibold">{br(data)}</strong> pelo {k.indice} <span className="text-cinza">({prazo(data)})</span>
        </p>
        <Botao pequeno onClick={buscar} disabled={st === "buscando"}>
          {st === "buscando" ? "Consultando…" : "Calcular com o Banco Central"}
        </Botao>
      </div>
      {st === "erro" && <p className="mt-2 text-[13px] text-erro">O Banco Central não respondeu. Tente de novo em alguns minutos.</p>}
      {r && n && (
        <div className="mt-3 space-y-2">
          <p className="text-[13px] text-cinza">
            Acumulado de {brComp(r.de)} a {brComp(r.ate)}: {num(r.pct, 2)}%
          </p>
          {!r.completo && <Nota tom="alerta">O índice do mês do reajuste ainda não saiu. Este valor é prévia.</Nota>}
          {r.pct < 0 && <Nota tom="alerta">Índice negativo. O cálculo mantém o aluguel: confirme com a Gabi o que o contrato diz.</Nota>}
          <p className="text-[20px] font-light tabular-nums">
            {brl(base)} → <strong className="font-medium">{brl(n.valor)}</strong>
          </p>
          {seguinte && (
            <Nota>
              Aluguel escalonado: o reajuste vale até {br(seguinte.em)}, quando entra o valor já combinado ({brl(seguinte.aluguel)}). Se o contrato manda corrigir também os
              próximos valores, mude cada um em Dados do contrato.
            </Nota>
          )}
          <div className="flex flex-wrap gap-2">
            <Botao
              pequeno
              tom="cheio"
              disabled={!pode(perfil, "reajuste")}
              falta={r.completo ? data > hoje() && `Só pode aplicar a partir de ${br(data)}.` : "O índice do mês do reajuste ainda não saiu: este valor é prévia."}
              onClick={() => onAplicar(n.valor, data)}
            >
              Aplicar reajuste
            </Botao>
            <Copiar
              texto={`Olá, ${k.inquilino.nome.split(" ")[0]}. Conforme o contrato, o aluguel do imóvel ${k.imovel} será reajustado em ${br(data)} pelo ${k.indice} acumulado em 12 meses (${num(n.aplicado, 2)}%), passando de ${brl(base)} para ${brl(n.valor)}.`}
            >
              Copiar aviso ao inquilino
            </Copiar>
          </div>
        </div>
      )}
    </div>
  );
}

/** As quatro contas do imóvel nos últimos três meses; o toque registra valor, vencimento e comprovante */
function Contas({ k, onContrato }: { k: Contrato; onContrato: (p: Partial<Contrato>) => void }) {
  const todas = useSarto((s) => s.dados.contasInquilino);
  const { salvar, avisar } = acao();
  const [alvo, setAlvo] = useState<AlvoConta | null>(null);
  const comp = competencia(hoje());
  const meses = [comp, maisComp(comp, -1), maisComp(comp, -2)].map((m) => ({ m, es: encargosDoMes(k, m, todas) }));
  const falta = aPedir(meses[0].es);
  return (
    <div>
      <Tabela>
        <thead>
          <tr>
            <th>Mês</th>
            {CONTAS.map((i) => (
              <th key={i.id}>{i.nome}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {meses.map(({ m, es }) => (
            <tr key={m}>
              <td>{brComp(m)}</td>
              {es.map((e) => (
                <td key={e.tipo}>
                  <CelulaConta e={e} onAbrir={() => setAlvo({ contratoId: k.id, tipo: e.tipo, comp: m })} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </Tabela>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {falta.length > 0 && (
          <>
            <Copiar texto={textoPedido(k, falta)}>Copiar pedido de comprovantes</Copiar>
            <Botao
              pequeno
              onClick={() => {
                salvar("contasInquilino", comPedido(k, comp, todas, hoje()));
                avisar("Pedido do mês registrado");
              }}
            >
              Marcar como pedido
            </Botao>
          </>
        )}
        <Link href="/locacao/encargos" className="flex min-h-11 items-center px-1 text-[13px] underline underline-offset-4">
          Ver todos os imóveis
        </Link>
      </div>
      <GavetaConta alvo={alvo} onFecha={() => setAlvo(null)} onContrato={onContrato} />
    </div>
  );
}

/**
 * Taxa de administração editável na própria linha: grava sozinha ao sair do campo, sem passar
 * pelo "Salvar contrato" (que pede início e fim, e os contratos trazidos do Drive ainda não têm).
 */
const pctBr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function TaxaNaLinha({ k, regras, editavel }: { k: Contrato; regras: Regras; editavel: boolean }) {
  const { salvar, avisar } = acao();
  const [pct, setPct] = useState(k.taxaAdmPct ?? 0);
  useEffect(() => setPct(k.taxaAdmPct ?? 0), [k.taxaAdmPct]);
  const deHoje = comAluguelDeHoje(k);
  const regra = taxaAdm({ ...deHoje, taxaAdmPct: 0 }, regras);
  const valor = valorTaxaAdm({ ...deHoje, taxaAdmPct: pct }, regras);
  return (
    <>
      {editavel ? (
        <span className="flex items-center justify-end gap-1">
          <CampoNumero
            id={`taxa-${k.id}`}
            rotulo={`Taxa de administração de ${k.imovel} (%)`}
            className="w-[76px] text-right"
            placeholder={pctBr(regra)}
            valor={pct}
            onMuda={setPct}
            onSair={() => {
              if (pct === (k.taxaAdmPct ?? 0)) return;
              salvar("contratos", { ...k, taxaAdmPct: pct || undefined });
              avisar(pct ? `Taxa de ${pctBr(pct)}% salva` : `Taxa volta à regra (${pctBr(regra)}%)`);
            }}
          />
          %
        </span>
      ) : (
        `${pctBr(taxaAdm({ ...deHoje, taxaAdmPct: pct }, regras))}%`
      )}
      <span className="block text-[12px] text-cinza">{deHoje.aluguel ? brl(valor) : "sem aluguel"}</span>
    </>
  );
}

/** O que falta de documento, na linha da lista; o toque abre o checklist */
function Documentos({ k, docs, comTotal, onAbrir }: { k: Contrato; docs: ReturnType<typeof resumoDocumentos>; comTotal?: boolean; onAbrir: () => void }) {
  return (
    <button type="button" className="min-h-11 text-left text-[13px] hover:underline" title={docs.nomes.join("\n")} onClick={onAbrir}>
      {faltaEscolher(k) ? <Selo tom="alerta">A escolher</Selo> : docs.faltam === 0 ? <Selo tom="ok">Completos</Selo> : `Faltam ${docs.faltam}`}
      {docs.ressalvas > 0 && <span className="block text-[12px] text-cinza">{docs.ressalvas} com ressalva</span>}
      {comTotal && (
        <span className="block text-[12px] text-cinza">
          {docs.ok} de {docs.total} ok
        </span>
      )}
    </button>
  );
}

/** Os dois avisos mais graves da linha */
function Avisos({ al }: { al: Alerta[] }) {
  return (
    <>
      {al.slice(0, 2).map((a) => (
        <span key={a.texto} className="block text-[13px]">
          {a.texto}
        </span>
      ))}
      {al.length > 2 && <span className="text-[12px] text-cinza">e mais {al.length - 2}</span>}
    </>
  );
}

export default function Locacao() {
  const { dados, regras, perfil, sessao } = useSarto();
  const { salvar, remover, avisar, registrar, varios } = acao();
  const editaContrato = usePosso("contratos", true);
  const gravaDossie = usePosso("dossies", true);
  const pc = useParam("c");
  const [aberto, setAberto] = useState<string | null>(pc);
  const [ed, setEd] = useState<ContratoNovo | null>(null);
  const pAba = useParam("aba");
  const [aba, setAba] = useState<Aba>(ABAS.find((a) => a.id === pAba)?.id ?? "visao");
  const [q, setQ] = useBusca("/locacao");
  const [f, setF] = useState<"" | "vermelho" | "amarelo" | "verde">("");
  const [fd, setFd] = useState<"" | "faltando" | "completos" | "ressalva">("");
  // locação (cobra e repassa), administração (imóvel ainda sem inquilino) ou intermediação: cada uma na sua aba
  const [modo, setModo] = useState<AbaDeContratos>(() => abaDoContrato(dados.contratos.find((k) => k.id === pc) ?? {}));
  const [apaga, setApaga] = useState(false);
  const [fatura, setFatura] = useState<string | null>(null);
  /** contrato novo entra em etapas; quem prefere pode abrir o formulário inteiro */
  const [inteiro, setInteiro] = useState(false);
  const [etapa, setEtapa] = useState(0);
  /** mudança no destino do repasse: espera a senha para gravar */
  const [espera, setEspera] = useState<(() => void) | null>(null);

  const novo = (): Contrato => {
    const k: Contrato = {
      id: novoId(),
      codigo: `L${String(dados.contratos.length + 1).padStart(3, "0")}`,
      imovel: "",
      endereco: "",
      bairro: "",
      proprietario: { nome: "", doc: "", tel: "", email: "", pix: "" },
      inquilino: { nome: "", doc: "", tel: "", email: "" },
      aluguel: 0,
      condominio: 0,
      iptuMensal: 0,
      encargosNoBoleto: false,
      encargos: "separados",
      pagamento: "vencido",
      diaVencimento: 10,
      diaRepasse: 15,
      repasseModo: "dias_uteis",
      ...(modo === "intermediacao" ? { modalidade: "intermediacao" as const } : { adm: { inicio: hoje(), renovaAuto: true, prazo: "determinado" as const } }),
      rescisoriaModo: "pct_restante",
      inicio: hoje(),
      fim: maisMeses(hoje(), 30),
      indice: "IPCA",
      ultimoReajuste: hoje(),
      garantia: "",
      garantiaVence: "",
      seguroVence: "",
      imoveisDoDono: 1,
      multaPct: regras.multaPadrao,
      jurosMes: regras.jurosPadrao,
      status: "ativo",
      checklist: {},
      // contrato novo espera a escolha dos documentos
      docsSelecao: {},
      saida: {},
      obs: "",
    };
    return modo === "administracao" ? semLocacao(k) : k;
  };

  const linhas = useMemo(
    () =>
      dados.contratos.map((k) => {
        // na intermediação o proprietário cuida do resto: sem semáforo da administração
        const { checklist } = comDocsNoContrato(k, dados.documentos).k;
        const al = intermediacao(k) ? [] : alertasContrato({ ...k, checklist }, dados.cobrancas, dados.contasInquilino, regras, hoje(), dados.repasses);
        const docs = resumoDocumentos(situacaoDocumentos({ ...k, contratoId: k.id }, dados.documentos));
        return { k, al, cor: corContrato(al), docs, checklist };
      }),
    [dados.contratos, dados.cobrancas, dados.contasInquilino, dados.repasses, dados.documentos, regras],
  );
  const daAba = linhas.filter((l) => abaDoContrato(l.k) === modo);
  const quantos = (a: AbaDeContratos) => linhas.filter((l) => abaDoContrato(l.k) === a).length;
  const vivos = daAba.filter((l) => l.k.status !== "encerrado");
  const caucoes = dados.contratos.reduce((a, k) => a + caucaoADevolver(k), 0);
  const t = semAcento(q);
  const lista = daAba
    .filter((l) => modo === "intermediacao" || !f || l.cor === f)
    .filter((l) => !fd || (fd === "faltando" ? l.docs.faltam > 0 : fd === "ressalva" ? l.docs.ressalvas > 0 : l.docs.faltam === 0))
    .filter((l) => !t || semAcento(`${l.k.codigo} ${l.k.imovel} ${l.k.inquilino.nome} ${l.k.proprietario.nome} ${l.k.matricula ?? ""} ${dosOutros(l.k).join(" ")}`).includes(t))
    .sort((a, b) => ["vermelho", "amarelo", "verde"].indexOf(a.cor) - ["vermelho", "amarelo", "verde"].indexOf(b.cor));
  const ver = linhas.find((l) => l.k.id === aberto);

  const atual: ContratoNovo | null = ed ?? ver?.k ?? null;
  const salvo = atual && dados.contratos.find((c) => c.id === atual.id);
  const existe = !!salvo;
  /** o imóvel foi alugado, mas a locação ainda não foi salva: até lá ele continua em Administração */
  const alugando = !!salvo && !!atual && semInquilino(salvo) && !semInquilino(atual);
  /** contrato com inquilino ou cobrança não volta para Administração: quem sai passa pela aba Saída */
  const jaAlugado = !!salvo && !semInquilino(salvo) && (!!salvo.inquilino.nome || dados.cobrancas.some((c) => c.contratoId === salvo.id));
  const abas = ABAS.filter((a) => !atual || !a.se || a.se(alugando && salvo ? salvo : atual));
  const doss = atual ? dossieDe(dados.dossies, atual.id) : undefined;
  const partes = atual ? { ...atual, contratoId: atual.id } : null;
  const escolha = useEscolhaDoContrato<Contrato>(ed, setEd, { partes, existe, doss });
  const abrir = (k: Contrato, a: Aba = "visao") => {
    setAberto(k.id);
    setEd(comPadroes(k));
    setAba(a);
    escolha.fechar();
  };
  const faltam = atual
    ? [
        ...obrigatoriosVazios(
          GRUPOS.flatMap((g) => g.campos),
          atual,
        ),
        ...(semInquilino(atual) ? [] : [...faltaNasFaixas(atual.faixas), ...faltaNasOutrasPartes(atual), ...faltaNosOcupantes(atual.ocupantes)]),
        ...faltaNosDonos(atual.coproprietarios),
        ...(intermediacao(atual) ? [] : faltaNasContas(atual)),
      ]
    : [];
  const fechar = () => {
    setAberto(null);
    setEd(null);
  };
  const cadastrar = () => {
    setInteiro(false);
    setEtapa(0);
    abrir(novo(), "dados");
  };
  /** Grava o contrato. Se o destino do repasse mudou, pede a senha antes: sem ela, o servidor recusa. */
  const guardar = (x: ContratoNovo, depois?: () => void) => {
    const n = semInquilino(x) ? semLocacao(x) : x;
    const grava = () => {
      salvar("contratos", semDossieNovo(n));
      depois?.();
    };
    if (
      sessao &&
      mudouDestino(
        dados.contratos.find((c) => c.id === n.id),
        n,
      )
    )
      setEspera(() => grava);
    else grava();
  };
  /** Marca, arquivo e escolha de documentos gravam na hora: não esperam o Salvar. A locação do imóvel que foi alugado espera. */
  const gravarJa = (n: ContratoNovo) => {
    setEd(n);
    if (existe) guardar(alugando ? { ...n, modalidade: "sem_inquilino" } : n);
  };
  const alugar = () => {
    if (!atual) return;
    setEd(comLocacao(atual));
    setAba("dados");
  };
  const desistirDeAlugar = () => {
    if (!salvo) return;
    const antes = ed;
    setEd(comPadroes(salvo));
    setAba("visao");
    avisar("O imóvel continua em Administração", "ok", () => setEd(antes));
  };
  /** A locação foi salva no registro do imóvel: vai para a outra aba, e a escolha dos documentos do inquilino abre */
  const depoisDeAlugar = (n: ContratoNovo) => {
    registrar("Locação", `alugou ${n.imovel}, que estava em Administração`);
    // o dossiê do proprietário ganha as certidões de quem aluga e de quem garante
    if (doss && gravaDossie) {
      const daLocacao = montarDossie({ titulo: tituloDoDossie(n), origem: "locacao", origemId: n.id, partes: partesDoDossie(n, novoId) }, novoId);
      salvar("dossies", { ...juntarDossies(daLocacao, doss), id: doss.id, criadoEm: doss.criadoEm });
    }
    avisar("Contrato salvo: o imóvel está em Locação. Agora escolha os documentos do inquilino.");
    setModo("locacao");
    setAba("documentos");
    escolha.abrir("documentos");
  };
  const depoisDeCadastrar = (n: ContratoNovo) => {
    registrar("Locação", `cadastrou o contrato de ${n.imovel}`);
    gravarDossieNovo(n, { ...n, contratoId: n.id });
    avisar(faltaEscolher(n) ? "Contrato salvo. Agora escolha os documentos." : "Contrato salvo. Agora anexe os documentos.");
    setModo(abaDoContrato(n));
    setAberto(n.id);
    setEd(semDossieNovo(n));
    setAba("documentos");
    if (faltaEscolher(n)) escolha.abrir("documentos");
  };

  const importar = async (arq?: File) => {
    if (!arq) return;
    const achar = (o: Record<string, string>, re: RegExp) => o[Object.keys(o).find((x) => re.test(x)) ?? ""] ?? "";
    const novos = lerCsv(await arq.text())
      .map((o): Contrato => {
        const inicio = lerData(achar(o, /inicio|data_contrato/)) ?? hoje();
        const base = novo();
        const k: Contrato = {
          ...base,
          codigo: achar(o, /^cod/) || base.codigo,
          imovel: achar(o, /^imovel/) || achar(o, /endereco/),
          endereco: achar(o, /endereco/),
          bairro: achar(o, /bairro/),
          proprietario: { ...base.proprietario, nome: achar(o, /^proprietario$|locador$|^nome_do_proprietario|^dono/), tel: achar(o, /tel.*(propriet|locador)/) },
          inquilino: { ...base.inquilino, nome: achar(o, /^inquilino$|locatario$|^nome_do_inquilino/), tel: achar(o, /tel.*(inquil|locat)/) },
          aluguel: lerValor(achar(o, /aluguel|^valor/)),
          condominio: lerValor(achar(o, /condominio/)),
          iptuMensal: lerValor(achar(o, /iptu/)),
          diaVencimento: lerValor(achar(o, /vencimento|dia_venc/)) || 10,
          inicio,
          fim: lerData(achar(o, /^fim|termino|vigencia_fim/)) ?? maisMeses(inicio, 30),
          indice:
            (["IGP-M", "IPCA", "INPC"] as const).find((i) =>
              semAcento(achar(o, /indice/))
                .replace("-", "")
                .includes(semAcento(i).replace("-", "")),
            ) ?? "IPCA",
          ultimoReajuste: lerData(achar(o, /reajuste/)) ?? inicio,
          garantia: achar(o, /garantia/),
          seguroVence: lerData(achar(o, /seguro/)) ?? "",
        };
        // na aba Administração, a linha com inquilino é uma locação
        return semInquilino(k) ? (k.inquilino.nome ? comLocacao({ ...k, modalidade: "administracao" }) : semLocacao(k)) : k;
      })
      .filter((k) => k.imovel && (k.aluguel || semInquilino(k)));
    if (!novos.length) return avisar(`Não achei ${modo === "administracao" ? "a coluna Imóvel" : "as colunas Imóvel e Aluguel"} na planilha`, "erro");
    // contagem por dono define a taxa reduzida
    const dono = (k: Contrato) => semAcento(k.proprietario.nome);
    for (const k of novos) k.imoveisDoDono = Math.max(1, [...novos, ...dados.contratos].filter((x) => dono(x) && dono(x) === dono(k)).length);
    varios("contratos", novos);
    registrar("Locação", `importou ${novos.length} contratos`);
    avisar(`${novos.length} contratos importados. Confira cada um.`);
  };

  const exportar = () =>
    baixarArquivo(
      `locacao-${hoje()}.csv`,
      csv([
        [
          "Código",
          "Imóvel",
          "Endereço",
          "Bairro",
          "Proprietário",
          "Inquilino",
          "Aluguel",
          "Condomínio",
          "IPTU",
          "Vencimento",
          "Início",
          "Fim",
          "Índice",
          "Reajuste",
          "Garantia",
          "Seguro",
          "Situação",
          "Alertas",
          "Documentos pendentes",
        ],
        ...lista.map(({ k, al, cor, docs }) => [
          k.codigo,
          k.imovel,
          k.endereco,
          k.bairro,
          k.proprietario.nome,
          k.inquilino.nome,
          aluguelVigente(k, hoje()),
          k.condominio,
          k.iptuMensal,
          semInquilino(k) ? "" : k.diaVencimento,
          br(k.inicio),
          br(k.fim),
          semInquilino(k) ? "" : k.indice,
          k.ultimoReajuste ? br(proximoReajuste(k)) : "",
          k.garantia,
          br(k.seguroVence),
          NOME_COR[cor],
          al.map((a) => a.texto).join("; "),
          docs.nomes.join("; "),
        ]),
      ]),
      "text/csv;charset=utf-8",
    );

  const avisoRascunho = useRascunho(
    "contrato",
    atual,
    (n) => {
      setEd(n);
      // o contrato novo volta na etapa em que parou
      if (!dados.contratos.some((c) => c.id === n.id)) setEtapa(etapaGuardada());
    },
    dados.contratos,
  );
  const emEtapas = !!atual && !existe && !inteiro;
  // dossiê novo: a escolha das certidões também ocupa a tela, até alguém concluir ou deixar para depois
  const passo = escolha.passo ?? (aba === "dossie" && gravaDossie && doss && certidoesPorEscolher(doss) ? "certidoes" : null);
  const daSaida = atual ? comDocsNoContrato(atual, dados.documentos).k.saida : {};
  const naSaida = CHECK_SAIDA.filter((c) => !daSaida[c.id]);
  return (
    <>
      <Cabecalho area="LOCAÇÃO CONTRATOS" titulo="Contratos de locação" texto="O semáforo junta pagamento, contas, documentos, seguro, garantia, reajuste e prazo.">
        <label className={estiloBotao()}>
          <Upload size={16} /> Importar planilha
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => importar(e.target.files?.[0])} />
        </label>
        <Botao onClick={exportar} icone={Download}>
          Exportar
        </Botao>
        <Botao tom="cheio" onClick={cadastrar}>
          <Plus size={16} /> {modo === "administracao" ? "Novo imóvel" : "Novo contrato"}
        </Botao>
      </Cabecalho>
      <Abas
        atual={modo}
        onMuda={setModo}
        itens={[
          { id: "locacao", nome: "Locação", n: quantos("locacao") },
          { id: "administracao", nome: "Administração", n: quantos("administracao") },
          { id: "intermediacao", nome: "Intermediações", n: quantos("intermediacao") },
        ]}
      />
      {modo === "administracao" ? (
        <Numeros>
          <Numero valor={vivos.length} nome="Imóveis sem inquilino" nota="a Sarto administra e ainda não alugou" />
          <Numero
            valor={brl(
              vivos.reduce((a, l) => a + l.k.aluguel, 0),
              false,
            )}
            nome="Aluguel pretendido"
            nota="por mês, somando os imóveis"
          />
          <Numero
            valor={brl(
              vivos.reduce((a, l) => a + valorTaxaAdm(l.k, regras), 0),
              false,
            )}
            nome="Taxa de administração prevista"
            nota="por mês, quando estiverem alugados"
          />
          <Numero valor={vivos.filter((l) => l.cor === "vermelho").length} nome="Para resolver" />
          <Numero valor={vivos.filter((l) => l.docs.faltam > 0).length} nome="Com documento pendente" />
        </Numeros>
      ) : modo === "intermediacao" ? (
        <Numeros>
          <Numero valor={vivos.length} nome="Intermediações" nota="a Sarto fez a locação; o proprietário cuida do resto" />
          <Numero
            valor={brl(
              vivos.reduce((a, l) => a + (l.k.honorarios ?? 0), 0),
              false,
            )}
            nome="Honorários"
          />
          <Numero valor={vivos.filter((l) => l.docs.faltam > 0).length} nome="Com documento pendente" />
        </Numeros>
      ) : (
        <Numeros>
          <Numero
            valor={vivos.length}
            nome="Contratos ativos"
            nota={`${brl(
              vivos.reduce((a, l) => a + aluguelVigente(l.k, hoje()), 0),
              false,
            )} por mês`}
          />
          <Numero
            valor={brl(
              vivos.reduce((a, l) => a + valorTaxaAdm(comAluguelDeHoje(l.k), regras), 0),
              false,
            )}
            nome="Taxa de administração"
            nota="por mês, dos contratos ativos"
          />
          <Numero valor={vivos.filter((l) => l.cor === "vermelho").length} nome="Para resolver" />
          <Numero valor={vivos.filter((l) => l.al.some((a) => a.tipo === "reajuste")).length} nome="Reajuste em 45 dias" />
          <Numero valor={vivos.filter((l) => l.al.some((a) => a.tipo === "seguro" || a.tipo === "garantia" || a.tipo === "fim")).length} nome="Seguro, garantia ou fim" />
          <Numero valor={vivos.filter((l) => l.docs.faltam > 0).length} nome="Com documento pendente" />
          {caucoes > 0 && <Numero valor={brl(caucoes, false)} nome="Cauções a devolver" nota="dinheiro dos inquilinos, não é receita" />}
        </Numeros>
      )}
      <div className="mb-4 flex flex-wrap gap-3">
        <Busca valor={q} onMuda={setQ} placeholder={modo === "administracao" ? "Imóvel ou proprietário" : "Imóvel, inquilino ou proprietário"} />
        {modo !== "intermediacao" && (
          <Escolha
            rotulo="Semáforo"
            valor={f}
            onMuda={setF}
            opcoes={[
              { id: "", nome: "Todos" },
              { id: "vermelho", nome: "Para resolver" },
              { id: "amarelo", nome: "Atenção" },
              { id: "verde", nome: "Em dia" },
            ]}
          />
        )}
        <Escolha
          rotulo="Documentos"
          valor={fd}
          onMuda={setFd}
          opcoes={[
            { id: "", nome: "Todos" },
            { id: "faltando", nome: "Com documento pendente" },
            { id: "completos", nome: "Documentação completa" },
            { id: "ressalva", nome: "Com ressalva" },
          ]}
        />
        <FiltrosSalvos
          lista="contratos"
          atual={{ semaforo: f, documentos: fd, busca: q }}
          vazio={{ semaforo: "", documentos: "", busca: "" }}
          onAplicar={(x) => {
            setF(x.semaforo as typeof f);
            setFd(x.documentos as typeof fd);
            setQ(x.busca);
          }}
        />
      </div>
      {lista.length === 0 ? (
        modo === "administracao" ? (
          daAba.length ? (
            <Vazio>Nenhum imóvel com esta busca ou filtro.</Vazio>
          ) : (
            <Vazio
              acao={
                <Botao onClick={cadastrar} icone={Plus}>
                  Cadastrar imóvel
                </Botao>
              }
            >
              Nenhum imóvel sem inquilino. Aqui ficam os que têm contrato de administração e ainda não foram alugados, com proprietário, documentos e contas. Alugou, o mesmo
              cadastro passa para Locação.
            </Vazio>
          )
        ) : modo === "intermediacao" ? (
          <Vazio
            acao={
              <Botao onClick={cadastrar} icone={Plus}>
                Cadastrar intermediação
              </Botao>
            }
          >
            Nenhuma intermediação. Aqui ficam as locações em que a Sarto só fez o contrato e o proprietário cuida da cobrança e do imóvel.
          </Vazio>
        ) : (
          <Vazio
            acao={
              <Botao onClick={cadastrar} icone={Plus}>
                Cadastrar contrato
              </Botao>
            }
          >
            Nenhum contrato aqui. Se a planilha da Verônica estiver em Excel, salve como CSV e importe.
          </Vazio>
        )
      ) : modo === "administracao" ? (
        <Tabela className="md:min-w-[940px]">
          <thead>
            <tr>
              <th>Imóvel</th>
              <th>Proprietário</th>
              <th className="n">Aluguel pretendido</th>
              <th className="n">Taxa de adm.</th>
              <th>Contrato de administração</th>
              <th>Documentos</th>
              <th>O que está fora do lugar</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {lista.map(({ k, al, cor, docs }) => (
              <tr key={k.id} className={cx("clica", atual?.id === k.id && "aberta")}>
                <td>
                  <button type="button" className="min-h-11 text-left font-medium hover:underline" onClick={() => abrir(k)}>
                    {k.imovel}
                  </button>
                  <span className="block text-[13px] text-cinza">{[k.codigo, k.bairro].filter(Boolean).join(", ")}</span>
                </td>
                <td>{k.proprietario.nome}</td>
                <td className="n">{k.aluguel ? brl(k.aluguel) : "a combinar"}</td>
                <td className="n">
                  <TaxaNaLinha k={k} regras={regras} editavel={editaContrato && atual?.id !== k.id} />
                </td>
                <td>
                  {k.adm?.inicio ? `Assinado em ${br(k.adm.inicio)}` : "Sem data de assinatura"}
                  {k.adm?.inicio && <span className="block text-[13px] text-cinza">{prazoDaAdministracao(k, regras).replace(`, desde ${br(k.adm.inicio)}`, "")}</span>}
                </td>
                <td>
                  <Documentos k={k} docs={docs} onAbrir={() => abrir(k, "documentos")} />
                </td>
                <td className="max-w-[300px]">
                  <Avisos al={al} />
                </td>
                <td>{k.status === "encerrado" ? <Selo>Encerrado</Selo> : <Selo tom={COR[cor]}>{NOME_COR[cor]}</Selo>}</td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      ) : modo === "intermediacao" ? (
        <Tabela className="md:min-w-[720px]">
          <thead>
            <tr>
              <th>Imóvel</th>
              <th>Inquilino</th>
              <th className="n">Aluguel</th>
              <th className="n">Honorários</th>
              <th>Vigência</th>
              <th>Documentos</th>
            </tr>
          </thead>
          <tbody>
            {lista.map(({ k, docs }) => (
              <tr key={k.id} className={cx("clica", atual?.id === k.id && "aberta")}>
                <td>
                  <button type="button" className="min-h-11 text-left font-medium hover:underline" onClick={() => abrir(k)}>
                    {k.imovel}
                  </button>
                  <span className="block text-[13px] text-cinza">
                    {k.codigo}, {k.proprietario.nome}
                  </span>
                </td>
                <td>{k.inquilino.nome}</td>
                <td className="n">{brl(aluguelVigente(k, hoje()))}</td>
                <td className="n">{k.honorarios ? brl(k.honorarios) : "—"}</td>
                <td>
                  {br(k.inicio)} a {br(k.fim)}
                </td>
                <td>
                  <Documentos k={k} docs={docs} onAbrir={() => abrir(k, "documentos")} />
                </td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      ) : (
        <Tabela className="md:min-w-[1000px]">
          <thead>
            <tr>
              <th>Imóvel</th>
              <th>Inquilino</th>
              <th className="n">Aluguel</th>
              <th className="n">Taxa de adm.</th>
              <th>Checklist</th>
              <th>Documentos</th>
              <th>O que está fora do lugar</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {lista.map(({ k, al, cor, docs, checklist }) => (
              <tr key={k.id} className={cx("clica", atual?.id === k.id && "aberta")}>
                <td>
                  <button type="button" className="text-left font-medium hover:underline" onClick={() => abrir(k)}>
                    {k.imovel}
                  </button>
                  <span className="block text-[13px] text-cinza">
                    {k.codigo}, {k.proprietario.nome}
                  </span>
                </td>
                <td>{k.inquilino.nome}</td>
                <td className="n">
                  {brl(aluguelVigente(k, hoje()))}
                  <span className="block text-[12px] text-cinza">
                    dia {k.diaVencimento}
                    {!!k.faixas?.length && ", escalonado"}
                  </span>
                </td>
                <td className="n">
                  {/* o contrato aberto ao lado muda a taxa lá: dois lugares gravando o mesmo campo se atropelam */}
                  <TaxaNaLinha k={k} regras={regras} editavel={editaContrato && atual?.id !== k.id} />
                </td>
                <td>
                  <span className="flex gap-1" title={CHECK_CONTRATO.map((c) => `${c.curto}: ${checklist[c.id] ? "ok" : "falta"}`).join("\n")}>
                    {CHECK_CONTRATO.map((c) => (
                      <span key={c.id} className={cx("h-4 w-2.5 border border-carvao", checklist[c.id] && "bg-carvao")} />
                    ))}
                  </span>
                  <span className="mt-1 block text-[12px] text-cinza">
                    {CHECK_CONTRATO.filter((c) => checklist[c.id]).length} de {CHECK_CONTRATO.length}
                  </span>
                </td>
                <td>
                  <Documentos k={k} docs={docs} comTotal onAbrir={() => abrir(k, "documentos")} />
                </td>
                <td className="max-w-[300px]">
                  <Avisos al={al} />
                </td>
                <td>
                  <Selo tom={COR[cor]}>{NOME_COR[cor]}</Selo>
                  {k.status !== "ativo" && <span className="mt-1 block text-[12px] text-cinza">{k.status === "encerrando" ? "em saída" : "encerrado"}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}

      <Gaveta
        tela={passo || (emEtapas && etapaDeEscolha(atual, etapa, gravaDossie)) ? "inteira" : true}
        larga
        chave={atual?.id}
        aberta={!!atual && (!!aberto || !!ed)}
        titulo={atual?.imovel || (atual && semInquilino(atual) ? "Novo imóvel" : "Novo contrato")}
        sub={atual && [atual.codigo, atual.inquilino.nome].filter(Boolean).join(", ")}
        onFecha={fechar}
        rodape={
          atual &&
          !passo &&
          !emEtapas && (
            <>
              {existe && (
                <Botao tom="texto" onClick={() => setApaga(true)} icone={Trash2}>
                  Excluir
                </Botao>
              )}
              {existe && (
                <Link className={estiloBotao()} href={`/minutas?contrato=${atual.id}`}>
                  <FileText size={16} /> Gerar minuta
                </Link>
              )}
              <FaltaParaSalvar falta={faltam} onDados={() => setAba("dados")} />
              <Botao
                tom="cheio"
                falta={faltam}
                aoFaltar={() => setAba("dados")}
                onClick={() =>
                  guardar(atual, () => {
                    if (alugando) return depoisDeAlugar(atual);
                    if (existe) {
                      avisar("Contrato salvo");
                      setModo(abaDoContrato(atual));
                      return fechar();
                    }
                    depoisDeCadastrar(atual);
                  })
                }
              >
                Salvar contrato
              </Botao>
            </>
          )
        }
      >
        {avisoRascunho && <div className="mb-5">{avisoRascunho}</div>}
        {atual && emEtapas && (
          <CadastroEmEtapas
            k={atual}
            etapa={etapa}
            onEtapa={setEtapa}
            onMuda={setEd}
            onInteiro={() => setInteiro(true)}
            onSalvar={() => guardar(atual, () => depoisDeCadastrar(atual))}
          />
        )}
        {atual && partes && passo && (
          <EscolhaDoContrato
            {...escolha.tela}
            passo={passo}
            partes={partes}
            onEscolha={(e) => gravarJa({ ...atual, ...e })}
            onPasso={(p) => {
              escolha.tela.onPasso(p);
              if (!p && aba === "dossie") setAba("documentos");
            }}
          />
        )}
        {atual && !passo && !emEtapas && (
          <>
            <Abas atual={aba} onMuda={setAba} itens={abas.map(({ id, nome }) => ({ id, nome }))} />
            {alugando && (
              <div className="mb-5">
                <Nota tom="alerta">
                  Falta salvar para o imóvel ir para Locação. Preencha o inquilino, o prazo e a garantia em Dados do contrato. Até lá, ele continua em Administração e nada é
                  cobrado.{" "}
                  <button type="button" className="min-h-11 underline underline-offset-4" onClick={desistirDeAlugar}>
                    Desistir
                  </button>
                </Nota>
              </div>
            )}
            {aba === "visao" && (
              <VisaoDoContrato
                k={alugando && salvo ? salvo : atual}
                check={comDocsNoContrato(atual, dados.documentos).k.checklist}
                alertas={ver?.al}
                docs={ver?.docs}
                onAba={setAba}
                onAlugar={existe && !alugando ? alugar : undefined}
              >
                {existe && !alugando && emLocacao(atual) && atual.status === "ativo" && (
                  <Renovar
                    k={atual}
                    r={regras}
                    onRenovar={(n) =>
                      guardar(n, () => {
                        setEd(n);
                        registrar("Locação", `renovou ${atual.imovel} até ${br(n.fim)}`);
                        avisar("Renovação registrada. Anexe o termo assinado em Checklist e documentos.");
                      })
                    }
                  />
                )}
                {existe && !alugando && emLocacao(atual) && (
                  <Reajuste
                    k={atual}
                    onAplicar={(aluguel, ultimoReajuste) => {
                      const n = { ...comNovoAluguel(atual, aluguel, ultimoReajuste), ultimoReajuste };
                      guardar(n, () => {
                        setEd(n);
                        registrar("Locação", `reajustou ${atual.imovel} de ${brl(aluguelVigente(atual, ultimoReajuste))} para ${brl(aluguel)}`);
                        avisar("Reajuste aplicado. Vale para as próximas cobranças.");
                      });
                    }}
                  />
                )}
                {existe && <FinanceiroLigado por="contratoId" id={atual.id} />}
              </VisaoDoContrato>
            )}
            {aba === "faturas" &&
              emLocacao(atual) &&
              (existe ? (
                <div className="space-y-8">
                  <FaturasDoContrato contratoId={atual.id} onAbre={setFatura} />
                  <LancamentosContrato contratoId={atual.id} onMuda={(lancamentos) => setEd({ ...atual, lancamentos })} />
                </div>
              ) : (
                <Nota>Salve o contrato antes de lançar nas faturas.</Nota>
              ))}
            {aba === "documentos" &&
              (existe ? (
                <ChecklistDoContrato
                  key={atual.id}
                  k={atual}
                  onMuda={gravarJa}
                  onEscolher={() => escolha.abrir("documentos")}
                  de={{ partes: { ...atual, contratoId: atual.id }, onEscolha: (e) => gravarJa({ ...atual, ...e }), onDados: () => setAba("dados") }}
                />
              ) : (
                <Nota>Salve o contrato para abrir o checklist e anexar os documentos.</Nota>
              ))}
            {aba === "dossie" && existe && (
              <div className="mb-5">
                <CertidoesSoltas partes={{ ...atual, contratoId: atual.id }} />
              </div>
            )}
            {aba === "dossie" && (
              <AbaDossie
                ds={doss}
                podeAbrir={existe && !!(semInquilino(atual) ? atual.proprietario : atual.inquilino).nome}
                aviso={!existe ? "Salve o contrato antes de abrir o dossiê." : `Preencha o nome do ${semInquilino(atual) ? "proprietário" : "inquilino"} para abrir o dossiê.`}
                onAbrir={() => {
                  const partes = partesDoDossie(atual, novoId);
                  salvar("dossies", montarDossie({ titulo: tituloDoDossie(atual), origem: "locacao", origemId: atual.id, partes }, novoId));
                  registrar("Jurídico", `abriu o dossiê do contrato ${atual.codigo}`);
                }}
                onLigar={(d) => {
                  salvar("dossies", { ...d, origem: "locacao", origemId: atual.id });
                  avisar("Dossiê ligado a este contrato");
                }}
              />
            )}
            {aba === "contas" && (existe ? <Contas k={atual} onContrato={(p) => setEd({ ...atual, ...p })} /> : <Nota>Salve o contrato antes de controlar as contas.</Nota>)}
            {aba === "dados" && (
              <Formulario
                grupos={gruposDe(GRUPOS, atual, jaAlugado)}
                valor={atual}
                onMuda={(n) => setEd(trocarModalidade(atual, n, salvo ?? undefined))}
                indice
                extras={
                  !emLocacao(atual)
                    ? []
                    : [
                        {
                          nome: "Condições especiais",
                          apos: "Multas",
                          semTitulo: true,
                          conteudo: <CondicoesEspeciais k={atual} onMuda={(m) => setEd({ ...atual, ...m })} />,
                        },
                      ]
                }
                depois={{
                  cep: <BuscarCep cep={atual.cep ?? ""} onAchou={(e) => setEd({ ...atual, ...e })} />,
                  ...(emLocacao(atual) ? { diaVencimento: <ReguaDoContrato k={atual} onMuda={(regua) => setEd({ ...atual, regua })} /> } : {}),
                  ...(semInquilino(atual) ? {} : { iptuMensal: <AluguelEscalonado key={atual.id} k={atual} onMuda={(m) => setEd({ ...atual, ...m })} /> }),
                  inquilino: <QuemMaisAluga k={atual} onMuda={setEd} />,
                  fiador: <OutrosFiadores lista={atual.outrosFiadores} onMuda={(outrosFiadores) => setEd({ ...atual, outrosFiadores })} />,
                  ...(intermediacao(atual)
                    ? {}
                    : {
                        "proprietario.email": (
                          <ContasPagamento
                            contas={contasDe(atual.proprietario)}
                            aviso={!!sessao && !!existe}
                            onMuda={(contas) => setEd({ ...atual, proprietario: comContas(atual.proprietario, contas) })}
                          />
                        ),
                      }),
                  "proprietario.temProcurador": (
                    <Coproprietarios
                      lista={atual.coproprietarios}
                      principal={atual.proprietario.nome}
                      comRepasse={!intermediacao(atual)}
                      onMuda={(coproprietarios) => setEd({ ...atual, coproprietarios })}
                    />
                  ),
                }}
              />
            )}
            {aba === "saida" && emLocacao(atual) && (
              <div className="space-y-4">
                {atual.status === "ativo" && (
                  <Nota>
                    O checklist começa quando o inquilino avisa que vai sair.{" "}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => {
                        const antes = atual;
                        gravarJa({ ...atual, status: "encerrando" });
                        avisar("Saída iniciada", "ok", () => gravarJa(antes));
                      }}
                    >
                      Iniciar saída
                    </button>
                  </Nota>
                )}
                {atual.status !== "ativo" && (
                  <>
                    <ChecklistDaSaida
                      k={atual}
                      onMuda={gravarJa}
                      de={{
                        partes: { ...atual, contratoId: atual.id },
                        onEscolha: (e) => gravarJa({ ...atual, ...e }),
                        semSalvar: !existe,
                        onDados: () => setAba("dados"),
                      }}
                    />
                    {existe && <Rescisoria k={atual} />}
                    <Botao
                      tom="cheio"
                      disabled={!pode(perfil, "reajuste")}
                      falta={naSaida.map((c) => c.nome.toLowerCase())}
                      onClick={() =>
                        guardar({ ...atual, status: "encerrado" }, () => {
                          registrar("Locação", `encerrou o contrato de ${atual.imovel}`);
                          avisar("Contrato encerrado");
                          fechar();
                        })
                      }
                    >
                      Encerrar contrato
                    </Botao>
                    {naSaida.length > 0 && (
                      <p className="text-[13px] text-cinza">{naSaida.length === 1 ? "Falta 1 item da lista" : `Faltam ${naSaida.length} itens da lista`} para encerrar.</p>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </Gaveta>
      <GavetaFatura id={fatura} onFecha={() => setFatura(null)} />
      <ConfirmarSenha
        aberta={!!espera}
        motivo="O destino do repasse mudou: a conta, a chave Pix, quem recebe ou a parte de cada um. Confira com o proprietário por telefone antes de salvar."
        onNao={() => setEspera(null)}
        onSim={() => {
          espera?.();
          setEspera(null);
        }}
      />
      <Confirmar
        aberta={apaga}
        titulo="Excluir este contrato?"
        texto={
          atual && semInquilino(atual)
            ? "As contas do imóvel também saem. Se o proprietário só encerrou a administração, mude a Situação para Encerrado em Dados do contrato: o cadastro e os documentos ficam."
            : "Cobranças, repasses e contas do imóvel também saem. Para contrato que terminou, use Saída: o histórico conta para o informe e a DIMOB."
        }
        sim="Excluir contrato"
        onNao={() => setApaga(false)}
        onSim={() => {
          if (atual && dados.boletos.some((b) => b.contratoId === atual.id && b.situacao === "aberto")) {
            setApaga(false);
            return avisar("Este contrato tem boleto em aberto no Sicoob. Cancele a fatura antes de excluir.", "erro");
          }
          if (atual) {
            for (const c of dados.cobrancas.filter((x) => x.contratoId === atual.id)) remover("cobrancas", c.id);
            for (const c of dados.repasses.filter((x) => x.contratoId === atual.id)) remover("repasses", c.id);
            for (const c of dados.contasInquilino.filter((x) => x.contratoId === atual.id)) {
              for (const d of Object.values(c.detalhes ?? {})) apagarAnexos({ boleto: d.boleto, comprovante: d.comprovante });
              remover("contasInquilino", c.id);
            }
            apagarAnexos(atual.anexos, atual.anexosSaida);
            remover("contratos", atual.id);
          }
          setApaga(false);
          fechar();
        }}
      />
    </>
  );
}
