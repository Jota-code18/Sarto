"use client";
import { ChevronLeft, ChevronRight, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { usePosso } from "@/componentes/ficha";
import { useParam } from "@/componentes/uso";
import { Dinheiro, Formulario } from "@/componentes/formulario";
import {
  Abas,
  Anexar,
  Barras,
  Botao,
  Busca,
  Cabecalho,
  Cartao,
  Colunas,
  Confirmar,
  cx,
  estiloBotao,
  Gaveta,
  Nota,
  Numero,
  Numeros,
  Selo,
  Tabela,
  type Tom,
  Vazio,
} from "@/componentes/ui";
import { apagarAnexos } from "@/lib/arquivos";
import { br, brComp, brCompLongo, brHora, competencia, diaNoMes, hoje, maisComp, maisDias, prazo } from "@/lib/datas";
import { categorizar, lerExtratoCsv, lerOfx } from "@/lib/extrato";
import {
  aDescontar,
  acompanharLancamento,
  adiantamentosEmAberto,
  aplicarPar,
  type Baixa,
  CENTROS,
  CONTA_PADRAO,
  CONTAS_BANCARIAS,
  categoriasSugeridas,
  DESCONTAR_DE,
  centroDe,
  competenciaDe,
  conferirExtrato,
  corrigirPagamento,
  descontarAdiantamentos,
  FORMAS,
  FORMAS_RECEBER,
  nomeConta,
  nomeParaDescontar,
  pagoPorPessoa,
  parcelar,
  podeQuitar,
  type QuemE,
  QUEM_E,
  quemPelaCategoria,
  quitar,
  REPETE,
  repeteDe,
  resumoContas,
  resumoPorVinculo,
  SECOES,
  type Situacao,
  secaoDe,
  situacaoConta,
  tipoDe,
  totalDaBaixa,
} from "@/lib/financeiro";
import { baixarArquivo, brl, brlInteiro, csv, novoId, num, semAcento } from "@/lib/formato";
import { corretorPeloNome, soNome, trocarTipo } from "@/lib/pessoas";
import { pode } from "@/lib/regras";
import { dividirPrimeiroAluguel, PRIMEIRO_ALUGUEL, repassesDoPrimeiro } from "@/lib/repasses";
import { acao, useSarto } from "@/lib/store";
import type { ContaPagar, Lancamento, PessoaSarto, Secao } from "@/lib/tipos";
import { AbaCaixa, AbaDre } from "./caixa";

type Aba = "contas" | "lancamentos" | "conferencia" | "resumo" | "caixa" | "dre" | "vinculos" | "fornecedores";
type Filtro = "abertas" | "pagar" | "receber" | "vencidas" | "pagas" | "descontar";
/**
 * a conta em edição; jaPago, pagoNoDia e parcelas só existem na tela: viram baixa (ou correção
 * da data do pagamento) e parcelas ao salvar
 */
type Edicao = ContaPagar & { jaPago?: boolean; pagoNoDia?: string; parcelas?: number; quem?: QuemE };
/** Tira o que só existe na tela antes de gravar */
const semTela = ({ jaPago: _j, pagoNoDia: _p, parcelas: _n, quem: _q, ...c }: Edicao): ContaPagar => c;
/** a baixa em andamento: data, conta bancária, forma e acréscimos */
type EmBaixa = Required<Pick<Baixa, "juros" | "multa" | "desconto">> & { c: ContaPagar; dia: string; conta: string; forma: string; descontar: boolean };
const DOCS = [
  { id: "nota", nome: "Boleto ou nota fiscal" },
  { id: "comprovante", nome: "Comprovante de pagamento" },
];
const SITUACAO: Record<Situacao, { tom: Tom; pagar: string; receber: string }> = {
  paga: { tom: "ok", pagar: "Paga", receber: "Recebida" },
  espera: { tom: "alerta", pagar: "Espera aprovação", receber: "Espera aprovação" },
  atrasada: { tom: "erro", pagar: "Atrasada", receber: "Atrasada" },
  pendente: { tom: "neutro", pagar: "Pendente", receber: "Pendente" },
};

/** Botões que escolhem um entre vários, com o escolhido marcado */
function Pilulas({ rotulo, opcoes, valor, onMuda }: { rotulo: string; opcoes: string[]; valor: string; onMuda: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium">{rotulo}</legend>
      <div className="flex flex-wrap gap-1.5">
        {opcoes.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={valor === o}
            onClick={() => onMuda(valor === o ? "" : o)}
            className={cx(
              "min-h-10 rounded-full border px-3 text-[13px] pointer-coarse:min-h-11",
              valor === o ? "border-carvao bg-carvao text-papel" : "border-linha bg-giz hover:border-carvao",
            )}
          >
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export default function Financeiro() {
  const { dados, regras, perfil } = useSarto();
  const { salvar, remover, varios, avisar, registrar, feito } = acao();
  const gravaPessoas = usePosso("pessoas", true);
  const aprova = pode(perfil, "pagamento");
  const idValor = useId();
  const idCategoria = useId();
  const idComp = useId();
  const idCorretor = useId();
  const idCaptador = useId();
  const idVenda = useId();
  const idContrato = useId();
  const idPago = useId();
  const idCentro = useId();
  const idContaExtrato = useId();
  const idDescontar = useId();
  const pf = useParam("f");
  const [secao, setSecao] = useState<Secao>("geral");
  const [centro, setCentro] = useState("");
  const [comp, setComp] = useState(competencia(hoje()));
  const [aba, setAba] = useState<Aba>("contas");
  const [filtro, setFiltro] = useState<Filtro>(pf === "descontar" ? "descontar" : "abertas");
  const [busca, setBusca] = useState("");
  const [cp, setCp] = useState<Edicao | null>(null);
  const [la, setLa] = useState<(Lancamento & { sai: boolean }) | null>(null);
  const [apaga, setApaga] = useState(false);
  const [bx, setBx] = useState<EmBaixa | null>(null);
  const [contaExtrato, setContaExtrato] = useState("");

  const h = hoje();
  // o Geral é a Sarto inteira (administrativo, locação e vendas); Locação e Vendas são recortes
  const daSecao = <T extends { secao?: Secao; centroCusto?: string }>(xs: T[]) =>
    xs.filter((x) => (secao === "geral" || secaoDe(x) === secao) && (!centro || centroDe(x) === centro));
  const contas = daSecao(dados.contasPagar);
  const resumo = resumoContas(contas, h);
  const lan = daSecao(dados.lancamentos)
    .filter((l) => l.data.startsWith(comp))
    .sort((a, b) => b.data.localeCompare(a.data));
  const ent = lan.filter((l) => l.valor > 0).reduce((a, l) => a + l.valor, 0);
  const sai = lan.filter((l) => l.valor < 0).reduce((a, l) => a - l.valor, 0);
  const cat = [...lan.filter((l) => l.valor < 0).reduce((m, l) => m.set(l.categoria, (m.get(l.categoria) ?? 0) - l.valor), new Map<string, number>())]
    .map(([nome, valor]) => ({ nome, valor, rotulo: brl(valor, false) }))
    .sort((a, b) => b.valor - a.valor);
  const serie = [-5, -4, -3, -2, -1, 0].map((n) => {
    const c = maisComp(comp, n);
    return {
      nome: brComp(c),
      valor: Math.max(
        0,
        daSecao(dados.lancamentos).reduce((a, l) => a + (l.data.startsWith(c) ? l.valor : 0), 0),
      ),
    };
  });
  const conf = conferirExtrato(dados.contasPagar, dados.lancamentos, secao === "geral" ? undefined : secao);
  const fornecedores = dados.pessoas.filter((p) => p.tipos.includes("fornecedor")).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  /** categorias já usadas neste tipo e nesta seção: despesa não sugere categoria de receita */
  const usadas = (tipo: "pagar" | "receber", sec: Secao) => [
    ...new Set([
      ...dados.contasPagar.filter((c) => tipoDe(c) === tipo && secaoDe(c) === sec).map((c) => c.categoria),
      ...dados.lancamentos.filter((l) => (tipo === "pagar" ? l.valor < 0 : l.valor > 0) && secaoDe(l) === sec && l.categoria !== "Outros").map((l) => l.categoria),
    ]),
  ];

  const abertas = contas.filter((c) => !c.pagoEm);
  const pagasNoMes = contas.filter((c) => c.pagoEm?.startsWith(comp));
  const FILTROS: { id: Filtro; nome: string; xs: ContaPagar[] }[] = [
    { id: "abertas", nome: "Em aberto", xs: abertas },
    { id: "pagar", nome: "A pagar", xs: abertas.filter((c) => tipoDe(c) === "pagar") },
    { id: "receber", nome: "A receber", xs: abertas.filter((c) => tipoDe(c) === "receber") },
    { id: "vencidas", nome: "Vencidas", xs: abertas.filter((c) => c.vencimento < h) },
    { id: "pagas", nome: `Quitadas em ${brComp(comp)}`, xs: pagasNoMes },
    { id: "descontar", nome: "A descontar", xs: aDescontar(contas) },
  ];
  const termo = semAcento(busca.trim());
  const lista = (FILTROS.find((f) => f.id === filtro)?.xs ?? [])
    .filter((c) => !termo || semAcento([c.fornecedor, c.descricao, c.categoria, c.documento, nomeCorretor(c.corretorId)].join(" ")).includes(termo))
    .sort((a, b) => (a.pagoEm && b.pagoEm ? b.pagoEm.localeCompare(a.pagoEm) : a.vencimento.localeCompare(b.vencimento)));

  const nomeCorretor = (id?: string) => (id ? (dados.corretores.find((c) => c.id === id)?.nome ?? "") : "");
  /** quem é: o escolhido na tela, o corretor do nome, o tipo da pessoa ligada ou o palpite da categoria */
  const quemDe = (c: Edicao): QuemE | undefined => {
    if (c.quem) return c.quem;
    if (c.corretorId && semAcento(c.fornecedor) === semAcento(nomeCorretor(c.corretorId))) return "corretor";
    if (corretorPeloNome(c.fornecedor, dados.corretores)) return "corretor";
    const p = c.pessoaId ? dados.pessoas.find((x) => x.id === c.pessoaId) : undefined;
    return p?.tipos[0] ?? quemPelaCategoria(c.categoria, tipoDe(c));
  };
  const nomeVenda = (id?: string) => (id ? (dados.vendas.find((v) => v.id === id)?.imovel ?? "") : "");
  const nomeContrato = (id?: string) => {
    const k = id ? dados.contratos.find((x) => x.id === id) : undefined;
    return k ? `${k.codigo} ${k.imovel}` : "";
  };

  const importar = async (f?: File) => {
    if (!f) return;
    const buf = await f.arrayBuffer();
    // bancos ainda exportam em latin1
    let t = new TextDecoder("utf-8").decode(buf);
    if (t.includes("�")) t = new TextDecoder("windows-1252").decode(buf);
    const ls = /<OFX>|<STMTTRN>/i.test(t) ? lerOfx(t) : lerExtratoCsv(t);
    if (!ls.length) return avisar("Não reconheci o arquivo. Use OFX ou CSV com Data, Descrição e Valor.", "erro");
    const chave = (l: { data: string; descricao: string; valor: number; fitid?: string }) => l.fitid ?? `${l.data}|${l.descricao}|${l.valor}`;
    const tem = new Set(dados.lancamentos.map((l) => chave(l)));
    const novos = ls
      .filter((l) => !tem.has(chave(l)))
      .map((l): Lancamento => ({ id: novoId(), ...l, categoria: categorizar(l.descricao), origem: "extrato", secao, conta: contaExtrato || CONTA_PADRAO[secao] }));
    varios("lancamentos", novos);
    // o que bate com conta paga já sai conferido, sem contar duas vezes
    const pares = conferirExtrato(dados.contasPagar, [...dados.lancamentos, ...novos], secao === "geral" ? undefined : secao).pares;
    confirmar(pares);
    registrar("Financeiro", `importou ${novos.length} lançamentos do extrato (${SECOES.find((s) => s.id === secao)?.nome})`);
    avisar(`${novos.length} novos, ${ls.length - novos.length} já existiam${pares.length ? `, ${pares.length} conferidos com contas pagas` : ""}`);
    setAba("conferencia");
  };
  const confirmar = (pares: ReturnType<typeof conferirExtrato>["pares"]) => {
    for (const p of pares) {
      const r = aplicarPar(p);
      salvar("contasPagar", r.conta);
      salvar("lancamentos", r.extrato);
      if (r.remover) remover("lancamentos", r.remover);
    }
  };

  const baixar = (c: ContaPagar, dia = h, b: Baixa = {}) => {
    if (!podeQuitar(c)) return avisar("Falta a aprovação de Pedro, Cris ou Verônica", "erro");
    const r = quitar(c, dia, feito(), b);
    salvar("contasPagar", r.conta);
    salvar("lancamentos", r.lancamento);
    if (r.proxima) salvar("contasPagar", r.proxima);
    // 1º aluguel recebido: nascem os repasses da equipe, uma vez só
    const repasses = dados.contasPagar.some((x) => x.repasseDe === c.id) ? [] : repassesDoPrimeiro(r.conta, regras, nomeCorretor, dia);
    if (repasses.length) varios("contasPagar", repasses);
    const receber = tipoDe(c) === "receber";
    registrar("Financeiro", `${receber ? "recebeu" : "pagou"} ${nomeConta(c)}: ${brl(r.conta.baixa?.total ?? c.valor)}`);
    avisar(`${receber ? "Recebida" : "Paga"}${r.proxima ? ". A próxima foi criada." : ""}${repasses.length ? ` ${repasses.length} repasses do 1º aluguel lançados a pagar.` : ""}`);
  };
  const marcarDescontado = (c: ContaPagar) => {
    if (!c.descontar) return;
    salvar("contasPagar", { ...c, descontar: { ...c.descontar, feito: feito() } });
    registrar("Financeiro", `marcou como descontado de ${c.descontar.nome || "quem devia"}: ${nomeConta(c)} (${brl(c.baixa?.total ?? Math.abs(c.valor))})`);
    avisar("Marcado como descontado");
  };
  const abrirBaixa = (c: ContaPagar) =>
    setBx({ c, dia: h, conta: c.contaBancaria || CONTA_PADRAO[secaoDe(c)], forma: c.forma ?? "", juros: 0, multa: 0, desconto: 0, descontar: false });
  /** adiantamentos do corretor que podem ser descontados nesta conta */
  const paraDescontar = (c: ContaPagar) =>
    tipoDe(c) === "pagar" && !c.adiantamento ? descontarAdiantamentos(c, adiantamentosEmAberto(dados.contasPagar, c.corretorId)) : { desconto: 0, marcados: [] };
  const aprovar = (c: ContaPagar) => {
    const n = { ...c, aprovada: feito() };
    salvar("contasPagar", n);
    registrar("Financeiro", `aprovou o pagamento de ${nomeConta(c)}: ${brl(c.valor)}`);
    avisar("Pagamento aprovado");
    return n;
  };
  const novo = (tipo: "pagar" | "receber" = "pagar") =>
    setCp({
      id: novoId(),
      tipo,
      secao,
      fornecedor: "",
      descricao: "",
      categoria: "",
      valor: 0,
      vencimento: h,
      recorrente: false,
      repete: "unica",
      contaBancaria: CONTA_PADRAO[secao],
      forma: "",
      jaPago: false,
    });
  const salva = cp ? dados.contasPagar.some((c) => c.id === cp.id) : false;
  const salvarConta = (e: Edicao) => {
    const { jaPago, parcelas, pagoNoDia, quem: quemTela } = e;
    const c = semTela(e);
    const nome = c.fornecedor.trim();
    const corretorDoNome = nome ? corretorPeloNome(nome, dados.corretores) : undefined;
    const quem = quemTela ?? (corretorDoNome ? "corretor" : quemPelaCategoria(c.categoria, tipoDe(c)));
    let pessoaId: string | undefined;
    let corretorId = c.corretorId;
    if (nome && quem === "corretor") {
      // corretor não vira fornecedor: a conta fica ligada a ele
      corretorId = corretorId ?? corretorDoNome?.id;
    } else if (nome) {
      const tipo = quem === "corretor" ? undefined : quem;
      const achada = (c.pessoaId && dados.pessoas.find((p) => p.id === c.pessoaId)) || dados.pessoas.find((p) => semAcento(p.nome) === semAcento(nome));
      pessoaId = achada && semAcento(achada.nome) === semAcento(nome) ? achada.id : undefined;
      if (achada && pessoaId && tipo && !achada.tipos.includes(tipo) && gravaPessoas) {
        // quem entrou como fornecedor por engano ganha o tipo certo
        const certa = achada.tipos.length === 1 && achada.tipos[0] === "fornecedor" ? trocarTipo(achada, "fornecedor", tipo) : { ...achada, tipos: [...achada.tipos, tipo] };
        salvar("pessoas", certa);
      }
      // quem recebe ou paga entra no cadastro de pessoas com o tipo certo
      if (!pessoaId && tipo && gravaPessoas) {
        pessoaId = novoId();
        salvar("pessoas", { id: pessoaId, nome, tipos: [tipo], funcao: c.categoria, doc: "", email: "", tel: "", endereco: "", obs: "", criadoEm: h });
        registrar("Pessoas", `cadastrou ${QUEM_E.find((q) => q.id === tipo)?.nome.toLowerCase()} ${nome}`);
      }
    }
    const repete = repeteDe(c);
    const conta: ContaPagar = {
      ...c,
      corretorId,
      fornecedor: nome,
      descricao: c.descricao?.trim(),
      categoria: c.categoria.trim(),
      documento: c.documento?.trim() || undefined,
      doc: c.doc?.trim() || undefined,
      pessoaId,
      repete,
      recorrente: repete === "semanal" || repete === "mensal" || repete === "anual",
    };
    // parcelada nova: uma conta por parcela, a primeira com o vencimento escolhido
    const lista = !salva && repete === "parcelada" && (parcelas ?? 1) > 1 ? parcelar(conta, parcelas ?? 1) : [conta];
    if (jaPago && !conta.pagoEm) {
      if (tipoDe(conta) === "pagar" && !conta.aprovada) {
        if (!aprova) return avisar("Só Pedro, Cris ou Verônica lançam despesa já paga. Salve sem marcar Já paguei.", "erro");
        for (const x of lista) x.aprovada = feito();
      }
      if (lista.length > 1) varios("contasPagar", lista.slice(1));
      // o caixa usa o dia do pagamento; vencimento e mês de referência ficam como foram lançados
      baixar(lista[0], pagoNoDia || h, { conta: conta.contaBancaria, forma: conta.forma });
    } else {
      // conta já paga: corrigir a data do pagamento leva o lançamento do caixa junto
      const corr = salva && pagoNoDia ? corrigirPagamento(conta, dados.lancamentos, pagoNoDia) : null;
      let lans = dados.lancamentos;
      if (corr) {
        lista[0] = corr.conta;
        const l = corr.lancamento;
        if (l) lans = lans.map((x) => (x.id === l.id ? l : x));
        registrar("Financeiro", `corrigiu a data do pagamento de ${nomeConta(conta)} para ${br(pagoNoDia ?? "")}`);
      }
      // conta já paga, editada: o lançamento do caixa vai junto (valor, categoria, seção, conta)
      const ac = salva ? acompanharLancamento(lista[0], lans) : null;
      if (ac) lista[0] = ac.conta;
      const lan = ac?.lancamento ?? corr?.lancamento;
      if (lan) salvar("lancamentos", lan);
      varios("contasPagar", lista);
      registrar(
        "Financeiro",
        `${salva ? "editou" : "lançou"} ${tipoDe(conta) === "pagar" ? "a pagar" : "a receber"} ${nomeConta(conta)}: ${brl(conta.valor)}${lista.length > 1 ? ` em ${lista.length} parcelas` : ""}`,
      );
      avisar(
        salva
          ? "Alterações salvas"
          : tipoDe(conta) === "pagar" && !conta.aprovada
            ? "Lançada. Espera a aprovação de Pedro, Cris ou Verônica."
            : lista.length > 1
              ? `Lançada em ${lista.length} parcelas`
              : "Lançada",
      );
    }
    setCp(null);
  };

  const formulario = (c: Edicao) => {
    const pagar = tipoDe(c) === "pagar";
    const muda = (p: Partial<Edicao>) => setCp({ ...c, ...p });
    const sugeridas = categoriasSugeridas(tipoDe(c), secaoDe(c), usadas(tipoDe(c), secaoDe(c)));
    const travado = !!c.pagoEm;
    const adiant = pagar && !c.adiantamento ? adiantamentosEmAberto(dados.contasPagar, c.corretorId) : [];
    const primeiro = !pagar && c.categoria === PRIMEIRO_ALUGUEL;
    const divisao = primeiro
      ? dividirPrimeiroAluguel(c.valor, regras, {
          captador: c.captadorId ? { id: c.captadorId, nome: nomeCorretor(c.captadorId) } : undefined,
          atendente: c.corretorId ? { id: c.corretorId, nome: nomeCorretor(c.corretorId) } : undefined,
        })
      : null;
    const vendas = dados.vendas.filter((v) => !v.finalizada || v.id === c.vendaId);
    return (
      <div className="space-y-6">
        {
          <fieldset className="grid grid-cols-2 gap-1 rounded-full bg-linho p-1">
            <legend className="sr-only">Tipo</legend>
            {(["pagar", "receber"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tipoDe(c) === t}
                onClick={() => muda(salva ? { tipo: t } : { tipo: t, categoria: "" })}
                className={cx("min-h-11 rounded-full font-medium", tipoDe(c) === t ? (t === "pagar" ? "bg-erro text-papel" : "bg-ok text-papel") : "hover:bg-linha")}
              >
                {t === "pagar" ? "Despesa" : "Receita"}
              </button>
            ))}
          </fieldset>
        }
        <div>
          <label htmlFor={idValor} className="mb-1.5 block text-[13px] font-medium">
            Valor <span className="text-erro">*</span>
          </label>
          <Dinheiro id={idValor} valor={c.valor} onMuda={(valor) => muda({ valor })} className={cx("min-h-14 text-[24px] font-semibold", pagar ? "text-erro" : "text-ok")} />
        </div>
        <div>
          <Pilulas rotulo="Categoria" opcoes={sugeridas} valor={c.categoria} onMuda={(categoria) => muda({ categoria })} />
          <label htmlFor={idCategoria} className="mt-2 block text-[12px] text-cinza">
            Outra categoria
          </label>
          <input id={idCategoria} className="campo mt-1" value={c.categoria} placeholder="Escreva para criar uma nova" onChange={(e) => muda({ categoria: e.target.value })} />
        </div>
        {!travado && (
          <div className="rounded-[var(--radius-cartao)] border border-linha p-4">
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-medium">
              {pagar ? "Já paguei" : "Já recebi"}
              <input
                type="checkbox"
                className="size-5 accent-carvao"
                checked={!!c.jaPago}
                disabled={pagar && !aprova && !c.aprovada}
                onChange={(e) => muda({ jaPago: e.target.checked })}
              />
            </label>
            {pagar && !aprova && !c.aprovada && <p className="text-[12px] text-cinza">Despesa lançada por você espera a aprovação de Pedro, Cris ou Verônica antes de ser paga.</p>}
            <div className="mt-3">
              <Pilulas rotulo="Forma" opcoes={FORMAS} valor={c.forma ?? ""} onMuda={(forma) => muda({ forma })} />
            </div>
          </div>
        )}
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium">Vencimento</legend>
          <div className="flex flex-wrap items-center gap-2">
            <Botao pequeno tom={c.vencimento === h ? "cheio" : "linha"} onClick={() => muda({ vencimento: h })}>
              Hoje
            </Botao>
            <Botao pequeno tom={c.vencimento === maisDias(h, -1) ? "cheio" : "linha"} onClick={() => muda({ vencimento: maisDias(h, -1) })}>
              Ontem
            </Botao>
            <Botao pequeno tom="linha" onClick={() => muda({ vencimento: diaNoMes(competencia(maisDias(h, 1)), regras.diaFornecedores) })}>
              Dia {regras.diaFornecedores}
            </Botao>
            <input
              type="date"
              aria-label="Data do vencimento"
              className="campo w-auto"
              value={c.vencimento}
              onChange={(e) => e.target.value && muda({ vencimento: e.target.value })}
            />
          </div>
        </fieldset>
        {travado && <Pilulas rotulo={pagar ? "Forma de pagamento" : "Forma de recebimento no banco"} opcoes={FORMAS} valor={c.forma ?? ""} onMuda={(forma) => muda({ forma })} />}
        {(c.jaPago || travado) && (
          <div>
            <label htmlFor={idPago} className="mb-1.5 block text-[13px] font-medium">
              {pagar ? "Pago em" : "Recebido em"}
            </label>
            <input
              id={idPago}
              type="date"
              className="campo w-auto"
              value={c.pagoNoDia ?? c.pagoEm ?? h}
              disabled={!!c.conferidaCom}
              onChange={(e) => e.target.value && muda({ pagoNoDia: e.target.value })}
            />
            <p className="mt-1 text-[12px] text-cinza">
              {c.conferidaCom
                ? "Conferida no extrato: vale a data do banco."
                : "O caixa usa esta data. O vencimento e o mês de referência ficam como estão: a conta de novembro paga em dezembro sai do caixa de dezembro."}
            </p>
          </div>
        )}
        <div>
          <label htmlFor={idComp} className="mb-1.5 block text-[13px] font-medium">
            Mês de referência
          </label>
          <input
            id={idComp}
            type="month"
            className="campo w-auto"
            value={competenciaDe(c)}
            onChange={(e) => muda({ competencia: e.target.value && e.target.value !== c.vencimento.slice(0, 7) ? e.target.value : undefined })}
          />
          <p className="mt-1 text-[12px] text-cinza">Mês a que a conta pertence, para a DRE por competência. Sem mudar, vale o do vencimento.</p>
        </div>
        {!pagar && (
          <Pilulas
            rotulo="Forma de recebimento"
            opcoes={FORMAS_RECEBER}
            valor={c.formaReceber ?? ""}
            onMuda={(formaReceber) =>
              muda(formaReceber === "Parcelamento em cheque" && !salva ? { formaReceber, forma: "Cheque", repete: "parcelada", parcelas: c.parcelas ?? 2 } : { formaReceber })
            }
          />
        )}
        <div>
          <label htmlFor={idVenda} className="mb-1.5 block text-[13px] font-medium">
            Venda
          </label>
          <select
            id={idVenda}
            className="campo"
            value={c.vendaId ?? ""}
            onChange={(e) => {
              const v = dados.vendas.find((x) => x.id === e.target.value);
              muda({ vendaId: v?.id, ...(v && !c.corretorId ? { corretorId: v.corretorId } : {}) });
            }}
          >
            <option value="">Sem venda ligada</option>
            {vendas.map((v) => (
              <option key={v.id} value={v.id}>
                {v.imovel || v.imovelCod || "Venda sem nome"}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[12px] text-cinza">
            A comissão da venda entra sozinha pelo funil de contrato de venda; aqui ligue entradas, parcelas, cheques e o que for daquela venda.
          </p>
        </div>
        <div>
          <label htmlFor={idContrato} className="mb-1.5 block text-[13px] font-medium">
            Contrato de locação
          </label>
          <select id={idContrato} className="campo" value={c.contratoId ?? ""} onChange={(e) => muda({ contratoId: e.target.value || undefined })}>
            <option value="">Sem contrato ligado</option>
            {dados.contratos.map((k) => (
              <option key={k.id} value={k.id}>
                {k.codigo} {k.imovel}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={idCorretor} className="mb-1.5 block text-[13px] font-medium">
              {primeiro ? "Corretor atendente" : "Corretor"}
            </label>
            <select id={idCorretor} className="campo" value={c.corretorId ?? ""} onChange={(e) => muda({ corretorId: e.target.value || undefined })}>
              <option value="">Nenhum</option>
              {dados.corretores.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nome}
                </option>
              ))}
            </select>
          </div>
          {pagar && c.corretorId && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 self-end text-[14px]">
              <input type="checkbox" className="size-5 accent-carvao" checked={!!c.adiantamento} onChange={(e) => muda({ adiantamento: e.target.checked || undefined })} />
              Adiantamento ao corretor
            </label>
          )}
          {primeiro && (
            <div>
              <label htmlFor={idCaptador} className="mb-1.5 block text-[13px] font-medium">
                Corretor captador
              </label>
              <select id={idCaptador} className="campo" value={c.captadorId ?? ""} onChange={(e) => muda({ captadorId: e.target.value || undefined })}>
                <option value="">Nenhum</option>
                {dados.corretores.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nome}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        {adiant.length > 0 && (
          <Nota tom="alerta">
            {nomeCorretor(c.corretorId)} tem {brl(adiant.reduce((a, x) => a + (x.baixa?.total ?? Math.abs(x.valor)), 0))} em{" "}
            {adiant.length === 1 ? "1 adiantamento" : `${adiant.length} adiantamentos`} ainda não descontados. Na baixa desta conta dá para descontar.
          </Nota>
        )}
        {pagar && (
          <div className="rounded-[var(--radius-cartao)] border border-linha p-4">
            <Pilulas
              rotulo="Descontar depois de"
              opcoes={DESCONTAR_DE.map((x) => x.nome)}
              valor={DESCONTAR_DE.find((x) => x.id === c.descontar?.de)?.nome ?? ""}
              onMuda={(nome) => {
                const de = DESCONTAR_DE.find((x) => x.nome === nome)?.id;
                const contrato = dados.contratos.find((k) => k.id === c.contratoId);
                const venda = dados.vendas.find((v) => v.id === c.vendaId);
                muda({ descontar: de ? { de, nome: c.descontar?.de === de ? c.descontar.nome : nomeParaDescontar(de, contrato, venda) } : undefined });
              }}
            />
            {c.descontar ? (
              <>
                <label htmlFor={idDescontar} className="mt-3 mb-1.5 block text-[13px] font-medium">
                  De quem descontar
                </label>
                <input
                  id={idDescontar}
                  className="campo"
                  value={c.descontar.nome}
                  placeholder="Nome"
                  onChange={(e) => c.descontar && muda({ descontar: { ...c.descontar, nome: e.target.value } })}
                />
                <p className="mt-1 text-[12px] text-cinza">
                  {c.descontar.feito
                    ? `Descontado: marcado por ${c.descontar.feito.por} em ${brHora(c.descontar.feito.em)}.`
                    : "Fica nas pendências do financeiro até ser marcado como descontado, no repasse, na venda ou em cobrança."}
                </p>
                <div className="mt-2">
                  <Botao
                    pequeno
                    onClick={() => c.descontar && muda({ descontar: c.descontar.feito ? { de: c.descontar.de, nome: c.descontar.nome } : { ...c.descontar, feito: feito() } })}
                  >
                    {c.descontar.feito ? "Ainda não foi descontado" : "Marcar como descontado"}
                  </Botao>
                </div>
              </>
            ) : (
              <p className="mt-1 text-[12px] text-cinza">Quando a Sarto paga algo que é de outra pessoa, como a matrícula do imóvel do proprietário.</p>
            )}
          </div>
        )}
        {c.adiantamento && <p className="text-[12px] text-cinza">O adiantamento é lembrado no próximo pagamento a este corretor e pode ser descontado na baixa.</p>}
        {c.descontadoEm && <p className="text-[12px] text-cinza">Adiantamento já descontado em outro pagamento.</p>}
        {divisao && (
          <div className="rounded-[var(--radius-cartao)] border border-linha p-4 text-[13px]">
            <p className="mb-2 font-medium">Divisão do 1º aluguel, ao receber</p>
            <ul className="space-y-1">
              {divisao.partes.map((x) => (
                <li key={x.papel} className="flex justify-between gap-3">
                  <span>
                    {x.papel} {x.nome && <span className="text-cinza">({x.nome})</span>} · {num(x.pct)}%
                  </span>
                  <b className="tabular-nums">{brl(x.valor)}</b>
                </li>
              ))}
            </ul>
            {!divisao.valido && <p className="mt-2 text-erro">Os percentuais em Configurações não somam 100%: os repasses não serão gerados.</p>}
            <p className="mt-2 text-cinza">Ao marcar como recebida, a parte de cada um vira uma conta a pagar. A da Sarto fica no caixa.</p>
          </div>
        )}
        <Formulario
          grupos={[
            {
              grupo: "",
              campos: [
                { k: "descricao", nome: "Descrição (opcional)", col: 6 },
                {
                  k: "fornecedor",
                  nome: pagar ? "Pagar a (opcional)" : "Receber de (opcional)",
                  col: 6,
                  sugestoes: (pagar ? fornecedores : dados.pessoas).map((p) => p.nome),
                  dica: pagar ? "Imposto, tarifa e salário podem ficar sem. Quem for escrito entra no cadastro de pessoas." : undefined,
                },
              ],
            },
          ]}
          valor={c}
          onMuda={setCp}
        />
        {c.fornecedor.trim() && (
          <div>
            <Pilulas
              rotulo={pagar ? "Quem recebe é" : "Quem paga é"}
              opcoes={QUEM_E.map((q) => q.nome)}
              valor={QUEM_E.find((q) => q.id === quemDe(c))?.nome ?? ""}
              onMuda={(nome) => muda({ quem: QUEM_E.find((q) => q.nome === nome)?.id })}
            />
            <p className="mt-1 text-[12px] text-cinza">
              {quemDe(c) === "corretor"
                ? c.corretorId
                  ? `Fica ligada a ${nomeCorretor(c.corretorId)}, sem virar fornecedor.`
                  : "Escolha o corretor no campo Corretor acima: a conta fica ligada a ele, sem virar fornecedor."
                : "Entra no cadastro de pessoas com este tipo. Só fornecedor aparece na aba Fornecedores."}
            </p>
          </div>
        )}
        <details className="rounded-[var(--radius-cartao)] border border-linha px-4 py-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-medium">Seção, conta, centro de custo, repetição e documento</summary>
          <div className="space-y-4 pb-3">
            <Formulario
              grupos={[
                {
                  grupo: "",
                  campos: [
                    { k: "secao", nome: "Seção", tipo: "opcoes", col: 3, opcoes: SECOES.map((s) => ({ id: s.id, nome: s.nome })) },
                    { k: "contaBancaria", nome: pagar ? "Sai de" : "Entra em", col: 3, sugestoes: CONTAS_BANCARIAS },
                    {
                      k: "centroCusto",
                      nome: "Centro de custo",
                      tipo: "opcoes",
                      col: 3,
                      opcoes: [{ id: "", nome: `Padrão da seção (${centroDe({ secao: c.secao })})` }, ...CENTROS.map((x) => ({ id: x, nome: x }))],
                    },
                    { k: "repete", nome: "Repetição", tipo: "opcoes", col: 3, opcoes: salva ? REPETE.filter((r) => r.id !== "parcelada" || c.parcela) : REPETE },
                    { k: "parcelas", nome: "Número de parcelas", tipo: "numero", col: 3, se: (v) => v.repete === "parcelada" && !salva },
                    { k: "documento", nome: "Nº do documento (opcional)", col: 3, dica: "Nota, boleto ou cheque" },
                    { k: "doc", nome: pagar ? "CPF ou CNPJ de quem recebe (opcional)" : "CPF ou CNPJ de quem paga (opcional)", tipo: "doc", col: 3 },
                    { k: "obs", nome: "Observações", tipo: "area", col: 6, linhas: 2 },
                  ],
                },
              ]}
              valor={{ ...c, repete: repeteDe(c) }}
              onMuda={setCp}
            />
            {c.parcela && (
              <p className="text-[13px] text-cinza">
                Parcela {c.parcela.n} de {c.parcela.de}.
              </p>
            )}
          </div>
        </details>
        {pagar && (
          <p className="text-[13px]">
            {c.aprovada ? (
              <>
                Aprovada por <b>{c.aprovada.por}</b> em {brHora(c.aprovada.em)}.
              </>
            ) : (
              <span className="text-cinza">Espera a aprovação de Pedro, Cris ou Verônica antes de ser paga.</span>
            )}
            {c.pagoEm && ` Paga em ${br(c.pagoEm)}${c.forma ? ` por ${c.forma}` : ""}${c.conferidaCom ? ", conferida no extrato" : ""}.`}
          </p>
        )}
        {c.baixa && (
          <p className="text-[13px]">
            Baixa de <b>{brl(c.baixa.total)}</b>: juros {brl(c.baixa.juros)}, multa {brl(c.baixa.multa)}, desconto {brl(c.baixa.desconto)}.
          </p>
        )}
        <section>
          <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">Documentos</h3>
          <ul className="divide-y divide-linha">
            {DOCS.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-[14px]">{d.nome}</span>
                <Anexar
                  anexo={c.anexos?.[d.id]}
                  pasta="conta"
                  rotulo={d.nome}
                  onMuda={(a) => {
                    const anexos = { ...c.anexos, [d.id]: a };
                    if (!a) delete anexos[d.id];
                    const n = { ...c, anexos };
                    setCp(n);
                    // a conta já salva guarda o anexo na hora: o arquivo não fica sem dono
                    if (salva) salvar("contasPagar", { ...(dados.contasPagar.find((x) => x.id === n.id) ?? semTela(n)), anexos });
                  }}
                />
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  };

  /** Quem entrou como fornecedor por engano: corretor liga as contas ao corretor; o resto troca de tipo */
  /** para: um tipo de pessoa ou "corretor:<id>", o corretor escolhido na lista */
  const corrigirTipo = (p: PessoaSarto, para: string) => {
    if (para === "fornecedor") return;
    if (para.startsWith("corretor")) {
      const k = dados.corretores.find((x) => `corretor:${x.id}` === para) ?? corretorPeloNome(p.nome, dados.corretores);
      if (!k) return avisar(`Nenhum corretor com o nome ${p.nome}. Abra a conta e escolha o corretor no campo Corretor.`, "erro");
      const ligadas = dados.contasPagar.filter((c) => c.pessoaId === p.id).map((c) => ({ ...c, pessoaId: undefined, corretorId: c.corretorId ?? k.id }));
      if (ligadas.length) varios("contasPagar", ligadas);
      // nasceu de um lançamento e só tem o nome: sai do cadastro; com dados, só deixa de ser fornecedor
      if (soNome(p)) remover("pessoas", p.id);
      else salvar("pessoas", { ...p, tipos: p.tipos.filter((t) => t !== "fornecedor") });
      registrar("Financeiro", `ligou ${ligadas.length} contas de ${p.nome} ao corretor ${k.nome}`);
      return avisar(`${p.nome} agora é o corretor ${k.nome}: ${ligadas.length === 1 ? "1 conta ligada" : `${ligadas.length} contas ligadas`}.`);
    }
    const tipo = QUEM_E.find((q) => q.id === para && q.id !== "corretor")?.id;
    if (!tipo || tipo === "corretor") return;
    salvar("pessoas", trocarTipo(p, "fornecedor", tipo));
    registrar("Pessoas", `mudou ${p.nome} de fornecedor para ${QUEM_E.find((q) => q.id === para)?.nome.toLowerCase()}`);
    avisar(`${p.nome} saiu dos fornecedores`);
  };

  const exportarContas = () =>
    baixarArquivo(
      `contas-${secao}-${filtro}.csv`,
      csv([
        [
          "Tipo",
          "Conta",
          "Categoria",
          "Vencimento",
          "Competência",
          "Valor",
          "Pago em",
          "Total pago",
          "Forma",
          "Conta bancária",
          "Centro de custo",
          "Parcela",
          "Documento",
          "Corretor",
        ],
        ...lista.map((c) => [
          tipoDe(c) === "pagar" ? "A pagar" : "A receber",
          nomeConta(c),
          c.categoria,
          br(c.vencimento),
          competenciaDe(c),
          c.valor,
          c.pagoEm ? br(c.pagoEm) : "",
          c.pagoEm ? (c.baixa?.total ?? c.valor) : "",
          c.forma ?? "",
          c.contaBancaria ?? "",
          centroDe(c),
          c.parcela ? `${c.parcela.n}/${c.parcela.de}` : "",
          c.documento ?? "",
          nomeCorretor(c.corretorId),
        ]),
      ]),
      "text/csv;charset=utf-8",
    );

  const tabelaContas = () => (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Mostrar</legend>
          {FILTROS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filtro === f.id}
              onClick={() => setFiltro(f.id)}
              className={cx(
                "min-h-10 rounded-full border px-3 text-[13px] pointer-coarse:min-h-11",
                filtro === f.id ? "border-carvao bg-carvao text-papel" : "border-linha bg-giz hover:border-carvao",
              )}
            >
              {f.nome} <span className="tabular-nums opacity-70">{f.xs.length}</span>
            </button>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-2">
          <Busca valor={busca} onMuda={setBusca} placeholder="Buscar conta" />
          <Botao pequeno disabled={!lista.length} onClick={exportarContas}>
            Exportar planilha
          </Botao>
        </div>
      </div>
      {lista.length === 0 ? (
        <Vazio acao={<Botao onClick={() => novo()}>Novo lançamento</Botao>}>
          {busca ? "Nada com esse nome." : filtro === "pagas" ? `Nada quitado em ${brCompLongo(comp)}.` : "Nenhuma conta aqui."} Lance despesas e receitas, pagas ou a pagar.
        </Vazio>
      ) : (
        <Tabela className="md:min-w-[760px]">
          <thead>
            <tr>
              <th>Conta</th>
              <th>Vencimento</th>
              <th className="n">Valor</th>
              <th>Situação</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => {
              const s = situacaoConta(c, h);
              const pagar = tipoDe(c) === "pagar";
              return (
                <tr key={c.id} className="clica">
                  <td>
                    <button type="button" className="text-left font-medium hover:underline" onClick={() => setCp(c)}>
                      {nomeConta(c)}
                    </button>
                    <span className="block text-[12px] text-cinza">
                      {[
                        c.categoria,
                        c.fornecedor && c.descricao,
                        c.parcela && `parcela ${c.parcela.n}/${c.parcela.de}`,
                        !c.parcela && repeteDe(c) !== "unica" && REPETE.find((r) => r.id === repeteDe(c))?.nome.toLowerCase(),
                        secao === "geral" && secaoDe(c) !== "geral" && SECOES.find((x) => x.id === secaoDe(c))?.nome,
                        nomeCorretor(c.corretorId),
                        c.adiantamento && (c.descontadoEm ? "adiantamento descontado" : "adiantamento"),
                        c.descontar &&
                          (c.descontar.feito ? "já descontado" : `a descontar de ${c.descontar.nome || DESCONTAR_DE.find((x) => x.id === c.descontar?.de)?.nome.toLowerCase()}`),
                        nomeVenda(c.vendaId) && `venda ${nomeVenda(c.vendaId)}`,
                        nomeContrato(c.contratoId) && `contrato ${nomeContrato(c.contratoId)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </td>
                  <td>
                    {c.pagoEm ? (
                      <span className="text-cinza">
                        {pagar ? "pago" : "recebido"} {br(c.pagoEm)}
                        {c.forma ? ` · ${c.forma}` : ""}
                      </span>
                    ) : (
                      <>
                        {br(c.vencimento)} <span className="text-[12px] text-cinza">{prazo(c.vencimento)}</span>
                      </>
                    )}
                  </td>
                  <td className={cx("n font-medium", pagar ? "text-erro" : "text-ok")}>{brl((pagar ? -1 : 1) * (c.baixa?.total ?? Math.abs(c.valor)))}</td>
                  <td>
                    <Selo tom={SITUACAO[s].tom}>{SITUACAO[s][pagar ? "pagar" : "receber"]}</Selo>
                  </td>
                  <td className="text-right">
                    {filtro === "descontar" && c.descontar ? (
                      <Botao pequeno onClick={() => marcarDescontado(c)}>
                        Marcar descontado
                      </Botao>
                    ) : c.pagoEm ? null : podeQuitar(c) ? (
                      <Botao pequeno tom="cheio" onClick={() => abrirBaixa(c)}>
                        {pagar ? "Marcar paga" : "Marcar recebida"}
                      </Botao>
                    ) : aprova ? (
                      <Botao pequeno onClick={() => aprovar(c)}>
                        Aprovar
                      </Botao>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Tabela>
      )}
    </>
  );

  return (
    <>
      <Cabecalho
        area="GESTÃO FINANCEIRO"
        titulo="Financeiro"
        texto="Tudo o que entra e sai da Sarto, da locação e das vendas: lance em segundos, aprove, dê baixa e confira com o extrato do banco."
      >
        <label htmlFor={idContaExtrato} className="sr-only">
          Conta do extrato
        </label>
        <select id={idContaExtrato} className="campo w-auto" value={contaExtrato || CONTA_PADRAO[secao]} onChange={(e) => setContaExtrato(e.target.value)}>
          {CONTAS_BANCARIAS.map((x) => (
            <option key={x} value={x}>
              Extrato do {x}
            </option>
          ))}
        </select>
        <label className={cx(estiloBotao(), "cursor-pointer")}>
          <Upload size={16} /> Importar extrato
          <input type="file" accept=".ofx,.csv,.txt" className="sr-only" onChange={(e) => importar(e.target.files?.[0])} />
        </label>
        <Botao tom="cheio" onClick={() => novo()}>
          <Plus size={16} /> Novo lançamento
        </Botao>
      </Cabecalho>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <fieldset className="flex gap-1 rounded-full bg-linho p-1">
          <legend className="sr-only">Seção</legend>
          {SECOES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={secao === s.id}
              onClick={() => setSecao(s.id)}
              className={cx("min-h-11 rounded-full px-4 text-[14px] font-medium", secao === s.id ? "bg-carvao text-papel" : "hover:bg-linha")}
            >
              {s.nome}
            </button>
          ))}
        </fieldset>
        <div className="flex items-center gap-2">
          <label htmlFor={idCentro} className="text-[13px] font-medium">
            Centro de custo
          </label>
          <select id={idCentro} className="campo w-auto" value={centro} onChange={(e) => setCentro(e.target.value)}>
            <option value="">Todos</option>
            {CENTROS.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <Botao pequeno aria-label="Mês anterior" onClick={() => setComp(maisComp(comp, -1))}>
            <ChevronLeft size={16} />
          </Botao>
          <span className="min-w-40 text-center text-[16px] font-medium">{brCompLongo(comp)}</span>
          <Botao pequeno aria-label="Próximo mês" onClick={() => setComp(maisComp(comp, 1))}>
            <ChevronRight size={16} />
          </Botao>
        </div>
      </div>
      {secao === "geral" && (
        <div className="mb-5">
          <Nota>O Geral é a Sarto inteira: administrativo, locação e vendas. Locação e Vendas mostram só o que é daquela seção.</Nota>
        </div>
      )}
      {secao === "locacao" && (
        <div className="mb-5">
          <Nota>O dinheiro da locação fica no Asaas: importe aqui o extrato do Asaas para conferir.</Nota>
        </div>
      )}
      {secao === "vendas" && (
        <div className="mb-5">
          <Nota>
            A comissão de cada venda entra aqui ao ser lançada no{" "}
            <Link href="/pos-venda/contrato" className="underline underline-offset-4">
              funil de contrato de venda
            </Link>
            , com os repasses da equipe a pagar.
          </Nota>
        </div>
      )}
      <Numeros>
        <Numero
          valor={brlInteiro(resumo.receber.total)}
          nome="A receber"
          nota={resumo.receber.nVencido ? `vencido ${brl(resumo.receber.vencido, false)} (${resumo.receber.nVencido})` : "nada vencido"}
        />
        <Numero
          valor={brlInteiro(resumo.pagar.total)}
          nome="A pagar"
          nota={resumo.pagar.nVencido ? `vencido ${brl(resumo.pagar.vencido, false)} (${resumo.pagar.nVencido})` : "nada vencido"}
        />
        <Numero
          valor={brlInteiro(resumo.semana.entra - resumo.semana.sai)}
          nome="Próximos 7 dias"
          nota={`entra ${brl(resumo.semana.entra, false)} · sai ${brl(resumo.semana.sai, false)}`}
        />
        <Numero valor={brlInteiro(ent - sai)} nome={`Resultado de ${brComp(comp)}`} nota={`entrou ${brl(ent, false)} · saiu ${brl(sai, false)}`} />
      </Numeros>
      <p className="-mt-4 mb-6 text-[13px] text-cinza">
        Hoje: receber <b className="text-carvao">{brl(resumo.hoje.receber)}</b> · pagar <b className="text-carvao">{brl(resumo.hoje.pagar)}</b>
      </p>
      <Abas
        atual={aba}
        onMuda={setAba}
        itens={[
          { id: "contas", nome: "Contas", n: abertas.length },
          { id: "lancamentos", nome: "Lançamentos", n: lan.length },
          { id: "conferencia", nome: "Conferência", n: conf.pares.length + conf.semExtrato.length },
          { id: "resumo", nome: "Resumo" },
          { id: "caixa", nome: "Caixa" },
          { id: "dre", nome: "DRE" },
          { id: "vinculos", nome: "Corretores e vendas" },
          { id: "fornecedores", nome: "Fornecedores", n: fornecedores.length },
        ]}
      />
      {aba === "contas" && tabelaContas()}
      {aba === "caixa" && <AbaCaixa comp={comp} podeMexer={aprova} />}
      {aba === "dre" && <AbaDre comp={comp} />}
      {aba === "resumo" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Cartao titulo="Resultado por mês">
            <Colunas dados={serie} formato={brlInteiro} />
          </Cartao>
          <Cartao titulo={`Saídas por categoria em ${brComp(comp)}`}>
            <Barras dados={cat.slice(0, 10)} vazio="Sem saídas neste mês." />
          </Cartao>
        </div>
      )}
      {aba === "lancamentos" &&
        (lan.length === 0 ? (
          <Vazio>Nenhum lançamento em {brCompLongo(comp)}. Importe o extrato do banco em OFX ou dê baixa nas contas.</Vazio>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap justify-end gap-2">
              <Botao
                pequeno
                onClick={() => setLa({ id: novoId(), data: hoje(), descricao: "", valor: 0, categoria: "", origem: "manual", secao, conta: CONTA_PADRAO[secao], sai: true })}
              >
                Lançar à mão
              </Botao>
              <Botao
                pequeno
                onClick={() =>
                  baixarArquivo(
                    `financeiro-${secao}-${comp}.csv`,
                    csv([
                      ["Data", "Descrição", "Categoria", "Valor", "Origem", "Conferido"],
                      ...lan.map((l) => [br(l.data), l.descricao, l.categoria, l.valor, l.origem, l.contaId ? "sim" : ""]),
                    ]),
                    "text/csv;charset=utf-8",
                  )
                }
              >
                Exportar planilha
              </Botao>
            </div>
            <Tabela className="md:min-w-[640px]">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Descrição</th>
                  <th>Categoria</th>
                  <th className="n">Valor</th>
                </tr>
              </thead>
              <tbody>
                {lan.map((l) => (
                  <tr key={l.id} className="clica">
                    <td>{br(l.data)}</td>
                    <td>
                      <button
                        type="button"
                        className="text-left hover:underline"
                        onClick={() => {
                          // o que veio de uma conta abre a conta inteira: corretor, venda, contrato, quem recebe
                          const k = l.contaId ? dados.contasPagar.find((x) => x.id === l.contaId) : undefined;
                          if (k) setCp(k);
                          else setLa({ ...l, valor: Math.abs(l.valor), sai: l.valor < 0 });
                        }}
                      >
                        {l.descricao}
                      </button>
                      <span className="block text-[12px] text-cinza">{l.origem === "extrato" ? (l.contaId ? "extrato, conferido com conta" : "extrato") : l.origem}</span>
                    </td>
                    <td>{l.categoria || "Sem categoria"}</td>
                    <td className="n font-medium">{brl(l.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          </>
        ))}
      {aba === "conferencia" && (
        <div className="space-y-6">
          {!daSecao(dados.lancamentos).some((l) => l.origem === "extrato") ? (
            <Vazio>Importe o extrato do banco em OFX (botão Importar extrato) para conferir o que foi pago e recebido.</Vazio>
          ) : (
            <>
              <Cartao
                titulo={`Batem com o extrato (${conf.pares.length})`}
                acao={
                  conf.pares.length > 0 ? (
                    <Botao
                      pequeno
                      tom="cheio"
                      onClick={() => {
                        confirmar(conf.pares);
                        registrar("Financeiro", `conferiu ${conf.pares.length} contas com o extrato`);
                        avisar("Conferidas");
                      }}
                    >
                      Confirmar {conf.pares.length}
                    </Botao>
                  ) : undefined
                }
              >
                {conf.pares.length === 0 ? (
                  <p className="text-cinza">Nada esperando confirmação.</p>
                ) : (
                  <ul className="divide-y divide-linha">
                    {conf.pares.map((p) => (
                      <li key={p.conta.id} className="flex flex-wrap justify-between gap-2 py-2 text-[14px]">
                        <span>
                          {nomeConta(p.conta)} <span className="text-cinza">pago em {br(p.conta.pagoEm ?? "")}</span>
                        </span>
                        <span className="text-cinza">
                          extrato {br(p.extrato.data)}: {p.extrato.descricao} · <b className="text-carvao">{brl(p.extrato.valor)}</b>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>
              <Cartao titulo={`Pagas ou recebidas sem linha no extrato (${conf.semExtrato.length})`}>
                {conf.semExtrato.length === 0 ? (
                  <p className="text-cinza">Todas as contas quitadas apareceram no extrato.</p>
                ) : (
                  <ul className="divide-y divide-linha">
                    {conf.semExtrato.map((c) => (
                      <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2 text-[14px]">
                        <button type="button" className="text-left hover:underline" onClick={() => setCp(c)}>
                          {nomeConta(c)}
                        </button>
                        <span className="text-cinza">
                          {tipoDe(c) === "pagar" ? "paga" : "recebida"} em {br(c.pagoEm ?? "")} · {brl(c.valor)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-[12px] text-cinza">Confira se o pagamento saiu de outra conta ou se o extrato desse período ainda não foi importado.</p>
              </Cartao>
              <Cartao titulo={`No extrato sem conta (${conf.soNoExtrato.length})`}>
                {conf.soNoExtrato.length === 0 ? (
                  <p className="text-cinza">Toda linha do extrato tem conta.</p>
                ) : (
                  <ul className="divide-y divide-linha">
                    {conf.soNoExtrato
                      .sort((a, b) => b.data.localeCompare(a.data))
                      .slice(0, 50)
                      .map((l) => (
                        <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[14px]">
                          <span>
                            {br(l.data)} · {l.descricao} <span className="text-cinza">({l.categoria || "sem categoria"})</span>
                          </span>
                          <span className="flex items-center gap-2">
                            <b>{brl(l.valor)}</b>
                            <Botao pequeno onClick={() => setLa({ ...l, valor: Math.abs(l.valor), sai: l.valor < 0 })}>
                              Categoria
                            </Botao>
                          </span>
                        </li>
                      ))}
                  </ul>
                )}
              </Cartao>
              <p className="text-[13px] text-cinza">
                {conf.conferidas.length} {conf.conferidas.length === 1 ? "conta conferida" : "contas conferidas"} nesta seção.
              </p>
            </>
          )}
        </div>
      )}
      {aba === "vinculos" && <Vinculos contas={contas} nomeCorretor={nomeCorretor} nomeVenda={nomeVenda} nomeContrato={nomeContrato} />}
      {aba === "fornecedores" &&
        (fornecedores.length === 0 ? (
          <Vazio>Nenhum fornecedor. Eles entram ao lançar uma despesa com "Pagar a" preenchido ou pelo Cadastro de pessoas.</Vazio>
        ) : (
          <>
            <p className="mb-3 text-[13px] text-cinza">
              Dados bancários e documentos ficam na ficha de cada um, no{" "}
              <Link href="/pessoas" className="underline underline-offset-4">
                Cadastro de pessoas
              </Link>
              .
            </p>
            <Tabela className="md:min-w-[640px]">
              <thead>
                <tr>
                  <th>Fornecedor</th>
                  <th>O que fornece</th>
                  <th className="n">Em aberto</th>
                  <th className="n">Pago em 12 meses</th>
                  {gravaPessoas && <th>É mesmo fornecedor?</th>}
                </tr>
              </thead>
              <tbody>
                {fornecedores.map((p) => {
                  const ab = dados.contasPagar.filter((c) => !c.pagoEm && tipoDe(c) === "pagar" && c.pessoaId === p.id);
                  return (
                    <tr key={p.id}>
                      <td className="font-medium">{p.nome}</td>
                      <td>{p.funcao || "—"}</td>
                      <td className="n">{ab.length ? brl(ab.reduce((a, c) => a + c.valor, 0)) : "—"}</td>
                      <td className="n">{brl(pagoPorPessoa(dados.contasPagar, p, maisDias(hoje(), -365)))}</td>
                      {gravaPessoas && (
                        <td>
                          <select className="campo w-auto" aria-label={`O que ${p.nome} é`} value="fornecedor" onChange={(e) => corrigirTipo(p, e.target.value)}>
                            {QUEM_E.filter((q) => q.id !== "corretor").map((q) => (
                              <option key={q.id} value={q.id}>
                                {q.id === "fornecedor" ? "Fornecedor" : `Não: ${q.nome.toLowerCase()}`}
                              </option>
                            ))}
                            {dados.corretores.length > 0 && (
                              <optgroup label="Não: é o corretor">
                                {[...dados.corretores]
                                  .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
                                  .map((k) => (
                                    <option key={k.id} value={`corretor:${k.id}`}>
                                      {k.nome}
                                    </option>
                                  ))}
                              </optgroup>
                            )}
                          </select>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </Tabela>
          </>
        ))}

      <Gaveta
        aberta={!!cp}
        titulo={cp ? (salva ? nomeConta(cp) : "Novo lançamento") : ""}
        sub={cp && `${tipoDe(cp) === "pagar" ? "Despesa" : "Receita"} · ${SECOES.find((x) => x.id === secaoDe(cp))?.nome}`}
        onFecha={() => setCp(null)}
        rodape={
          cp && (
            <>
              {salva && (
                <Botao tom="texto" onClick={() => setApaga(true)}>
                  Excluir
                </Botao>
              )}
              {salva && tipoDe(cp) === "pagar" && !cp.aprovada && aprova && !cp.pagoEm && (
                <Botao
                  disabled={!cp.valor}
                  onClick={() => {
                    const { jaPago, ...c } = cp;
                    setCp({ ...aprovar(c), jaPago });
                  }}
                >
                  Aprovar
                </Botao>
              )}
              <Botao tom="cheio" disabled={!cp.valor || !cp.categoria.trim()} onClick={() => salvarConta(cp)}>
                {cp.jaPago ? (tipoDe(cp) === "pagar" ? "Lançar como paga" : "Lançar como recebida") : salva ? "Salvar" : "Lançar"}
              </Botao>
            </>
          )
        }
      >
        {cp && formulario(cp)}
      </Gaveta>
      <Gaveta
        aberta={!!la}
        titulo="Lançamento"
        onFecha={() => setLa(null)}
        rodape={
          la && (
            <>
              {dados.lancamentos.some((l) => l.id === la.id) && la.origem !== "extrato" && (
                <Botao
                  tom="texto"
                  onClick={() => {
                    remover("lancamentos", la.id);
                    setLa(null);
                  }}
                >
                  Excluir
                </Botao>
              )}
              <Botao
                tom="cheio"
                disabled={!la.descricao || !la.valor}
                onClick={() => {
                  const { sai: s, ...l } = la;
                  salvar("lancamentos", { ...l, valor: s ? -Math.abs(l.valor) : Math.abs(l.valor) });
                  avisar("Lançamento salvo");
                  setLa(null);
                }}
              >
                Salvar
              </Botao>
            </>
          )
        }
      >
        {la && (
          <Formulario
            grupos={[
              {
                grupo: "",
                campos: [
                  { k: "descricao", nome: "Descrição", col: 6 },
                  { k: "data", nome: "Data", tipo: "data", col: 3 },
                  { k: "valor", nome: "Valor", tipo: "dinheiro", col: 3 },
                  {
                    k: "categoria",
                    nome: "Categoria",
                    col: 3,
                    sugestoes: categoriasSugeridas(la.sai ? "pagar" : "receber", secaoDe(la), usadas(la.sai ? "pagar" : "receber", secaoDe(la))),
                  },
                  { k: "sai", nome: "É saída", tipo: "sim", col: 3 },
                  { k: "secao", nome: "Seção", tipo: "opcoes", col: 3, opcoes: SECOES.map((s) => ({ id: s.id, nome: s.nome })) },
                  { k: "conta", nome: "Conta bancária", col: 3, sugestoes: CONTAS_BANCARIAS },
                  {
                    k: "centroCusto",
                    nome: "Centro de custo",
                    tipo: "opcoes",
                    col: 3,
                    opcoes: [{ id: "", nome: `Padrão (${centroDe(la)})` }, ...CENTROS.map((x) => ({ id: x, nome: x }))],
                  },
                ],
              },
            ]}
            valor={la}
            onMuda={setLa}
          />
        )}
      </Gaveta>
      <Gaveta
        aberta={!!bx}
        titulo={bx ? `${tipoDe(bx.c) === "pagar" ? "Pagar" : "Receber"} ${nomeConta(bx.c)}` : ""}
        sub={bx ? `Valor da conta ${brl(Math.abs(bx.c.valor))} · vence ${br(bx.c.vencimento)}` : undefined}
        onFecha={() => setBx(null)}
        rodape={
          bx && (
            <Botao
              tom="cheio"
              onClick={() => {
                const ad = bx.descontar && podeQuitar(bx.c) ? paraDescontar(bx.c) : { desconto: 0, marcados: [] };
                if (ad.marcados.length) {
                  varios("contasPagar", ad.marcados);
                  registrar("Financeiro", `descontou ${brl(ad.desconto)} de adiantamento no pagamento de ${nomeConta(bx.c)}`);
                }
                baixar(bx.c, bx.dia, { juros: bx.juros, multa: bx.multa, desconto: bx.desconto + ad.desconto, conta: bx.conta, forma: bx.forma });
                setBx(null);
              }}
            >
              {tipoDe(bx.c) === "pagar" ? "Confirmar pagamento" : "Confirmar recebimento"}
            </Botao>
          )
        }
      >
        {bx && (
          <div className="space-y-5">
            <Formulario
              grupos={[
                {
                  grupo: "",
                  campos: [
                    { k: "dia", nome: tipoDe(bx.c) === "pagar" ? "Pago em" : "Recebido em", tipo: "data", col: 3 },
                    { k: "conta", nome: tipoDe(bx.c) === "pagar" ? "Saiu de" : "Entrou em", tipo: "opcoes", col: 3, opcoes: CONTAS_BANCARIAS },
                    { k: "juros", nome: "Juros", tipo: "dinheiro", col: 2 },
                    { k: "multa", nome: "Multa", tipo: "dinheiro", col: 2 },
                    { k: "desconto", nome: "Desconto", tipo: "dinheiro", col: 2 },
                  ],
                },
              ]}
              valor={bx}
              onMuda={(v) => setBx({ ...v, dia: v.dia || h })}
            />
            <Pilulas rotulo="Forma" opcoes={FORMAS} valor={bx.forma} onMuda={(forma) => setBx({ ...bx, forma })} />
            {adiantamentosEmAberto(dados.contasPagar, bx.c.corretorId).length > 0 &&
              tipoDe(bx.c) === "pagar" &&
              !bx.c.adiantamento &&
              (paraDescontar(bx.c).desconto > 0 ? (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px]">
                  <input type="checkbox" className="size-5 accent-carvao" checked={bx.descontar} onChange={(e) => setBx({ ...bx, descontar: e.target.checked })} />
                  Descontar adiantamento de {nomeCorretor(bx.c.corretorId)} ({brl(paraDescontar(bx.c).desconto)})
                </label>
              ) : (
                <Nota tom="alerta">{nomeCorretor(bx.c.corretorId)} tem adiantamento em aberto maior que esta conta. Ele continua lembrado.</Nota>
              ))}
            <p className="text-[15px]">
              Total {tipoDe(bx.c) === "pagar" ? "pago" : "recebido"}:{" "}
              <b className="tabular-nums">{brl(totalDaBaixa(bx.c.valor, bx.juros, bx.multa, bx.desconto + (bx.descontar ? paraDescontar(bx.c).desconto : 0)))}</b>
            </p>
          </div>
        )}
      </Gaveta>
      <Confirmar
        aberta={apaga}
        titulo="Excluir esta conta?"
        texto="Ela sai das contas, com os documentos anexados. Pagamentos já lançados continuam."
        sim="Excluir conta"
        onNao={() => setApaga(false)}
        onSim={() => {
          if (cp) {
            apagarAnexos(cp.anexos);
            remover("contasPagar", cp.id);
          }
          setApaga(false);
          setCp(null);
        }}
      />
    </>
  );
}

/** Quanto entrou, saiu e está em aberto por corretor, por venda e por contrato */
function Vinculos({
  contas,
  nomeCorretor,
  nomeVenda,
  nomeContrato,
}: {
  contas: ContaPagar[];
  nomeCorretor: (id?: string) => string;
  nomeVenda: (id?: string) => string;
  nomeContrato: (id?: string) => string;
}) {
  const grupos = [
    { titulo: "Por corretor", nome: nomeCorretor, linhas: resumoPorVinculo(contas, "corretorId"), adiantado: true, descontar: false },
    { titulo: "Por venda", nome: nomeVenda, linhas: resumoPorVinculo(contas, "vendaId"), adiantado: false, descontar: true },
    { titulo: "Por contrato de locação", nome: nomeContrato, linhas: resumoPorVinculo(contas, "contratoId"), adiantado: false, descontar: true },
  ];
  if (grupos.every((g) => g.linhas.length === 0))
    return <Vazio>Nenhuma conta ligada a corretor, venda ou contrato. Ligue no lançamento, em Corretor, Venda ou Contrato de locação.</Vazio>;
  return (
    <div className="space-y-8">
      {grupos
        .filter((g) => g.linhas.length > 0)
        .map((g) => (
          <section key={g.titulo}>
            <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">{g.titulo}</h3>
            <Tabela className="md:min-w-[720px]">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th className="n">A receber</th>
                  <th className="n">A pagar</th>
                  <th className="n">Recebido</th>
                  <th className="n">Pago</th>
                  {g.adiantado && <th className="n">Adiantado</th>}
                  {g.descontar && <th className="n">A descontar</th>}
                </tr>
              </thead>
              <tbody>
                {g.linhas.map((l) => (
                  <tr key={l.id}>
                    <td className="font-medium">{g.nome(l.id) || "Removido"}</td>
                    <td className="n">{brl(l.receberAberto)}</td>
                    <td className="n">{brl(l.pagarAberto)}</td>
                    <td className="n">{brl(l.recebido)}</td>
                    <td className="n">{brl(l.pago)}</td>
                    {g.adiantado && <td className={cx("n", l.adiantado > 0 && "font-medium text-alerta")}>{brl(l.adiantado)}</td>}
                    {g.descontar && <td className={cx("n", l.aDescontar > 0 && "font-medium text-alerta")}>{brl(l.aDescontar)}</td>}
                  </tr>
                ))}
              </tbody>
            </Tabela>
          </section>
        ))}
    </div>
  );
}
