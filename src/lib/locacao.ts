import { competencia, type Dia, diaNoMes, diasEntre, hoje, maisDias, maisDiasUteis, maisMeses } from "./datas";
import { aluguelDaComp, aluguelVigente, alugueisRestantes, comNovoAluguel, primeiraComp, primeiraCompPaga, proximaFaixa } from "./condicoes";
import { avisoDaGarantia, descontoDoDono, encargosDoMes, encargosInclusosDoMes, encargosNoBoletoDoMes, NOME_DE_QUEM_PAGA, nomeNaFrase } from "./encargos";
import { dividir, donosDe, parteDoDono } from "./donos";
import { baseDaTaxa, emAberto, lancamentosDoMes, type LinhaFatura, linhasDaFatura, saldoDo, valorDaFatura } from "./fatura";
import { arred, brl, idFixo } from "./formato";
import { irrfSugerido } from "./irrf";
import { mesmoCodigo } from "./jetimob";
import type { Checklist, Cobranca, ContaInquilino, Contrato, Finalidade, FunilLocacao, ImovelSite, Mobilia, Regras, Renovacao, Repasse, TipoGarantia } from "./tipos";

/**
 * 10%; cai para 8% acima de R$ 7.000 ou com 3 ou mais imóveis do mesmo dono. A taxa combinada
 * no contrato, quando houver, vale mais que a regra: cada proprietário negocia a sua.
 */
export function taxaAdm(c: Pick<Contrato, "aluguel" | "imoveisDoDono" | "taxaAdmPct">, r: Regras) {
  if ((c.taxaAdmPct ?? 0) > 0) return c.taxaAdmPct as number;
  return c.aluguel > r.taxaReduzidaAcima || c.imoveisDoDono >= r.taxaReduzidaImoveis ? r.taxaReduzida : r.taxaPadrao;
}

/** Taxa de administração de um mês, em reais: a % do contrato (ou a regra) sobre o aluguel */
export const valorTaxaAdm = (c: Pick<Contrato, "aluguel" | "imoveisDoDono" | "taxaAdmPct">, r: Regras) => arred((c.aluguel * taxaAdm(c, r)) / 100);

export const NOMES_MOBILIA: Record<Mobilia, string> = { sem: "Sem mobília", semi: "Semimobiliado", total: "100% mobiliado" };
/** A mobília escolhida; o contrato antigo só dizia "mobiliado: sim", que vale como semimobiliado */
export const mobiliaDe = (k: { mobilia?: Mobilia; mobiliado?: boolean }): Mobilia | undefined =>
  k.mobilia ?? (k.mobiliado === true ? "semi" : k.mobiliado === false ? "sem" : undefined);
/** Com móveis, a relação deles vai para o contrato e para a vistoria */
export const temMoveis = (k: { mobilia?: Mobilia; mobiliado?: boolean }) => {
  const m = mobiliaDe(k);
  return m === "semi" || m === "total";
};

/** Competências cobradas: do 1º aluguel até o último mês do prazo */
function cobra(k: Contrato, comp: string) {
  return k.pagamento === "antecipado" ? comp >= competencia(k.inicio) && comp < competencia(k.fim) : comp > competencia(k.inicio) && comp <= competencia(k.fim);
}

export const NOMES_GARANTIA: Record<TipoGarantia, string> = {
  fiador: "Fiador",
  seguro_fianca: "Seguro fiança",
  fianca_empresa: "Fiança de empresa (CredAluga e similares)",
  caucao: "Caução em dinheiro",
  titulo: "Título de capitalização",
  sem: "Sem garantia",
  outra: "Outra",
};

export const NOMES_FINALIDADE: Record<Finalidade, string> = { residencial: "Residencial", comercial: "Comercial" };

/** Lê o tipo de garantia do texto antigo, quando o contrato ainda não tem o tipo */
export function tipoGarantia(k: Pick<Contrato, "garantiaTipo" | "garantia">): TipoGarantia | undefined {
  if (k.garantiaTipo) return k.garantiaTipo;
  const t = (k.garantia ?? "").toLowerCase();
  if (!t.trim()) return undefined;
  if (/fiador/.test(t)) return "fiador";
  if (/cau[çc][ãa]o|dep[óo]sito/.test(t)) return "caucao";
  if (/t[íi]tulo|capitaliza/.test(t)) return "titulo";
  if (/credaluga|fian[çc]a (de )?empresa|carta fian/.test(t)) return "fianca_empresa";
  if (/seguro|fian[çc]a|loft|porto|too/.test(t)) return "seguro_fianca";
  if (/sem garantia|nenhuma/.test(t)) return "sem";
  return "outra";
}

/** Caução é dinheiro do inquilino: fica separada, rende para ele e volta na saída. Nunca é receita. */
export const caucaoADevolver = (k: Contrato) => (k.status !== "encerrado" && tipoGarantia(k) === "caucao" ? arred(k.garantiaValor ?? 0) : 0);

/** O que o inquilino paga: aluguel, encargos, extra e lançamentos. Fatura cancelada não se cobra. */
export const totalCobranca = (c: Cobranca) => (c.cancelada ? 0 : valorDaFatura(c));

export type SituacaoCobranca = "paga" | "a_vencer" | "vence_hoje" | "atrasada" | "cancelada";
export function situacao(c: Cobranca, ref: Dia = hoje()): SituacaoCobranca {
  if (c.pagoEm) return "paga";
  if (c.cancelada) return "cancelada";
  const n = diasEntre(c.vencimento, ref);
  return n > 0 ? "atrasada" : n === 0 ? "vence_hoje" : "a_vencer";
}

/** Multa sobre o total, juros simples por dia corrido (mês de 30 dias) */
export function acrescimos(c: Cobranca, k: Pick<Contrato, "multaPct" | "jurosMes">, ref: Dia = hoje()) {
  const base = totalCobranca(c);
  const dias = Math.max(0, diasEntre(c.vencimento, c.pagoEm ?? ref));
  if (dias === 0) return { dias, multa: 0, juros: 0, total: base };
  const multa = arred((base * k.multaPct) / 100);
  const juros = arred((base * (k.jurosMes / 100) * dias) / 30);
  return { dias, multa, juros, total: arred(base + multa + juros) };
}

/** Intermediação: a Sarto só fez a locação. Não gera cobrança, repasse, alerta nem entra nos números da administração. */
export const intermediacao = (k: Pick<Contrato, "modalidade">) => k.modalidade === "intermediacao";
/** Só a administração: a Sarto cuida do imóvel, mas ainda não há inquilino nem contrato de locação */
export const semInquilino = (k: Pick<Contrato, "modalidade">) => k.modalidade === "sem_inquilino";
/** Locação que a Sarto administra: cobra do inquilino e repassa ao proprietário. Só ela tem cobrança, repasse e reajuste. */
export const emLocacao = (k: Pick<Contrato, "modalidade">) => !intermediacao(k) && !semInquilino(k);

/**
 * Uma cobrança por competência até o fim do contrato. Vencido: a primeira é do mês seguinte ao
 * início. Antecipado: a primeira vence no início, na assinatura. Com a conta do condomínio do mês
 * registrada em Encargos, o boleto leva o valor real; sem ela, o do contrato. Os lançamentos do contrato
 * que valem no mês entram na fatura; com o IR retido marcado e as regras, entra a sugestão do imposto.
 * O id é sempre o do contrato com o mês: gerar em dois lugares ao mesmo tempo não cobra duas vezes.
 */
export const idDaFatura = (contratoId: string, comp: string) => idFixo("fat", contratoId, comp);
/** Um repasse por contrato e mês: a baixa feita na tela e a que vem do banco dão no mesmo registro */
export const idDoRepasse = (contratoId: string, comp: string) => idFixo("rep", contratoId, comp);
export function gerarCobrancas(contratos: Contrato[], existentes: Cobranca[], comp: string, contas: ContaInquilino[] = [], r?: Regras): Cobranca[] {
  const tem = new Set(existentes.map((c) => `${c.contratoId}|${c.comp}`));
  return (
    contratos
      .filter((k) => k.status !== "encerrado" && emLocacao(k))
      .filter((k) => cobra(k, comp))
      .filter((k) => !tem.has(`${k.id}|${comp}`))
      .map((k): Cobranca => {
        // escalonado: o valor da faixa; na carência, zero (os encargos do boleto continuam)
        const aluguel = aluguelDaComp(k, comp);
        const conta = contas.find((x) => x.contratoId === k.id && x.comp === comp);
        const lancamentos = lancamentosDoMes(k, comp, aluguel);
        const c: Cobranca = {
          id: idDaFatura(k.id, comp),
          contratoId: k.id,
          comp,
          vencimento: k.pagamento === "antecipado" && comp === competencia(k.inicio) ? k.inicio : diaNoMes(comp, k.diaVencimento),
          aluguel,
          encargos: encargosNoBoletoDoMes(k, conta),
          extra: 0,
          extraMotivo: "",
          ...(lancamentos.length ? { lancamentos } : {}),
          avisos: [],
        };
        const irrf = r && k.reteIr ? irrfDaFatura(c, k, r, conta) : 0;
        return irrf ? { ...c, irrf } : c;
      })
      // carência sem encargo nem lançamento: não há o que cobrar
      .filter((c) => c.aluguel + c.encargos > 0 || valorDaFatura(c) > 0)
  );
}

/** Data prevista do repasse: dia fixo do mês ou N dias úteis depois de o aluguel cair */
function previstoRepasse(c: Pick<Cobranca, "comp" | "vencimento" | "pagoEm">, k: Contrato, r: Regras): Dia {
  if (k.repasseModo === "dias_uteis") return maisDiasUteis(c.pagoEm ?? c.vencimento, k.repasseDiasUteis || r.repasseDiasUteis);
  return diaNoMes(c.comp, k.diaRepasse);
}

/** A cobrança é a primeira de um período renovado? */
const primeiraDaRenovacao = (c: Cobranca, k: Contrato) => (k.renovacoes ?? []).some((x) => primeiraComp({ inicio: x.em, pagamento: k.pagamento }) === c.comp);

/** As linhas De/Para da fatura inteira: com o repasse já calculado ou, antes da baixa, com a prévia dele */
export function linhasCompletas(c: Cobranca, k: Contrato, r: Regras, repasse?: Repasse, conta?: ContaInquilino): LinhaFatura[] {
  const dono = descontoDoDono(k, conta);
  const rep = repasse ?? calcularRepasse(c, k, r, dono.valor, dono.motivo, "", conta);
  const s = situacao(c);
  const a = acrescimos(c, k);
  const acrescimo = s === "paga" ? arred((c.valorPago ?? totalCobranca(c)) - totalCobranca(c)) : s === "atrasada" ? arred(a.multa + a.juros) : 0;
  return linhasDaFatura(c, rep, acrescimo);
}

/** Sugestão do IR que o inquilino empresa retém: o que é do proprietário menos a taxa da Sarto e as contas inclusas */
export function irrfDaFatura(c: Cobranca, k: Contrato, r: Regras, conta?: ContaInquilino): number {
  const p = calcularRepasse({ ...c, irrf: 0 }, k, r, 0, "", "", conta);
  return irrfSugerido(k, arred(p.bruto + (p.lancamentosDimob ?? 0)), arred(p.taxa + (p.encargos ?? 0)));
}

/**
 * Repasse só nasce de cobrança paga. O 1º aluguel fica com a imobiliária (captação); o 1º aluguel
 * depois de uma renovação paga a taxa de renovação somada à de administração. Encargos inclusos
 * no aluguel saem do repasse (a Sarto paga condomínio e IPTU, pelo valor real quando a conta do mês
 * está registrada), e a taxa de administração incide sobre o aluguel cheio, com eles. Multa
 * rescisória: a parte do proprietário entra no repasse, a da Sarto fica com ela. Os lançamentos da fatura
 * somam ou tiram do proprietário conforme o De e o Para; o IR retido e a tarifa do banco saem do líquido.
 */
export function calcularRepasse(c: Cobranca, k: Contrato, r: Regras, descontos: number, descontoMotivo: string, id: string, conta?: ContaInquilino): Repasse {
  // com carência no começo, o 1º aluguel da Sarto é o primeiro pago de verdade
  const tipoTaxa: Repasse["tipoTaxa"] = c.comp === primeiraCompPaga(k) ? "captacao" : primeiraDaRenovacao(c, k) ? "renovacao" : "adm";
  const encargos = Math.min(c.aluguel, encargosInclusosDoMes(k, conta));
  // escalonado: a regra dos 10% ou 8% olha o valor da faixa daquele mês
  const adm = taxaAdm(k.faixas?.length && c.aluguel > 0 ? { ...k, aluguel: c.aluguel } : k, r);
  const taxaPct = tipoTaxa === "captacao" ? k.taxaCaptacaoPct || r.taxaCaptacao : tipoTaxa === "renovacao" ? adm + (k.taxaRenovacaoPct || r.taxaRenovacao) : adm;
  const taxa = arred((baseDaTaxa(c) * taxaPct) / 100);
  const rescisoria = /^multa rescis/i.test(c.extraMotivo ?? "") ? c.extra : 0;
  const rescisoriaSarto = arred((rescisoria * r.parteSartoRescisoria) / 100);
  const bruto = arred(c.aluguel + rescisoria - rescisoriaSarto);
  const lancamentos = saldoDo("locador", c.lancamentos ?? []);
  const lancamentosDimob = saldoDo(
    "locador",
    (c.lancamentos ?? []).filter((l) => l.dimob),
  );
  const irrf = c.irrf ?? 0;
  const antesDaTarifa = arred(bruto - encargos - taxa - descontos + lancamentos - irrf);
  // sem nada a transferir, não há tarifa a descontar
  const taxaBancaria = antesDaTarifa > (r.taxaBancaria || 0) ? arred(r.taxaBancaria || 0) : 0;
  const liquido = arred(antesDaTarifa - taxaBancaria);
  const donos = donosDe(k);
  const valores = dividir(
    liquido,
    donos.map((d) => d.parte),
  );
  return {
    id,
    contratoId: k.id,
    comp: c.comp,
    bruto,
    taxaPct,
    taxa,
    descontos: arred(descontos),
    descontoMotivo,
    liquido,
    previsto: previstoRepasse(c, k, r),
    // nada a transferir (1º aluguel): não ocupa a fila de aprovação
    status: liquido === 0 ? "pago" : "calculado",
    tipoTaxa,
    ...(encargos ? { encargos } : {}),
    ...(rescisoriaSarto ? { rescisoriaSarto } : {}),
    ...(lancamentos ? { lancamentos } : {}),
    ...(lancamentosDimob ? { lancamentosDimob } : {}),
    ...(irrf ? { irrf } : {}),
    ...(taxaBancaria ? { taxaBancaria } : {}),
    ...(donos.length > 1 && liquido > 0 ? { partes: donos.map((d, i) => parteDoDono(d, valores[i])) } : {}),
  };
}

/**
 * Multa rescisória pela saída antes do fim, proporcional ao tempo que falta (Lei 8.245, art. 4º).
 * Dois jeitos comuns no mercado: % dos aluguéis que faltam ou N aluguéis proporcionais.
 */
export function multaRescisoria(k: Contrato, saida: Dia, r: Regras, semAviso = false) {
  const total = Math.max(1, diasEntre(k.inicio, k.fim));
  const faltam = Math.max(0, diasEntre(saida, k.fim));
  const mesesFaltam = arred(faltam / 30);
  const vigente = aluguelVigente(k, saida);
  const pct = (k.rescisoriaValor || r.rescisoriaPct) / 100;
  const rescisoria =
    k.rescisoriaModo === "alugueis"
      ? arred(((k.rescisoriaValor || 3) * vigente * faltam) / total)
      : // escalonado ou com carência: a % sobre a soma dos aluguéis que faltam, faixa por faixa
        k.faixas?.length || k.carencia?.length
        ? arred(pct * alugueisRestantes(k, saida))
        : arred(pct * k.aluguel * (faltam / 30));
  // saiu sem o aviso prévio do contrato: mais N aluguéis (o vigente na saída)
  const aviso = semAviso && k.multaSemAviso ? arred(k.multaSemAviso * vigente) : 0;
  const valor = arred(rescisoria + aviso);
  const sarto = arred((valor * r.parteSartoRescisoria) / 100);
  return { faltam, mesesFaltam, rescisoria, aviso, valor, sarto, proprietario: arred(valor - sarto) };
}

/** Administração sem data de fim: vale até o proprietário ou a Sarto avisar que quer encerrar */
export const admIndeterminada = (k: Pick<Contrato, "adm">) => k.adm?.prazo === "indeterminado";

/** Fim do período atual do contrato de administração; com renovação automática, o próximo aniversário. Prazo indeterminado não tem fim. */
export function fimAdministracao(k: Contrato, r: Regras, ref: Dia = hoje()): Dia | null {
  const a = k.adm;
  if (!a?.inicio || admIndeterminada(k)) return null;
  const meses = a.meses || r.admMeses;
  let fim = maisMeses(a.inicio, meses);
  if (a.renovaAuto !== false) for (let i = 0; fim < ref && i < 200; i++) fim = maisMeses(fim, meses);
  return fim;
}

/** Renova o contrato: novo prazo e novo valor; a taxa de renovação cai no 1º aluguel do período */
export function renovar(k: Contrato, fim: Dia, aluguel: number, feito?: Renovacao["feito"]): Contrato {
  const em = maisDias(k.fim, 1);
  return { ...comNovoAluguel(k, aluguel, em, true), fim, ultimoReajuste: em, renovacoes: [...(k.renovacoes ?? []), { em, fim, aluguel, feito }] };
}

/** 12 meses depois do último; com reajuste adiado no contrato, nunca antes do primeiro combinado */
export function proximoReajuste(k: Pick<Contrato, "ultimoReajuste" | "primeiroReajuste">) {
  const base = maisMeses(k.ultimoReajuste, 12);
  return k.primeiroReajuste && k.primeiroReajuste > base ? k.primeiroReajuste : base;
}

/** doc: true pede o arquivo (anexo no contrato) */
export const CHECK_CONTRATO: { id: string; nome: string; curto: string; doc?: boolean; obs?: boolean }[] = [
  { id: "documentos", nome: "Documentação completa", curto: "Docs", doc: true },
  { id: "vistoria", nome: "Vistoria de entrada com laudo", curto: "Vistoria", doc: true, obs: true },
  { id: "garantia", nome: "Garantia formalizada", curto: "Garantia", doc: true },
  { id: "seguro", nome: "Seguro incêndio contratado", curto: "Seguro", doc: true },
  { id: "energia", nome: "Energia no nome do inquilino (Equatorial)", curto: "Energia" },
  { id: "agua", nome: "Água no nome do inquilino (Saneago)", curto: "Água" },
  { id: "chaves", nome: "Chaves entregues", curto: "Chaves" },
];

/** No contrato já assinado, as chaves só saem depois da vistoria de entrada com laudo */
export const chavesTravadasNoContrato = (check: Checklist) => !check.vistoria && !check.chaves;

export const CHECK_SAIDA: { id: string; nome: string; doc?: boolean; obs?: boolean }[] = [
  { id: "aviso", nome: "Aviso de saída recebido por escrito", doc: true },
  { id: "vistoria", nome: "Vistoria de saída com laudo", doc: true, obs: true },
  { id: "pintura", nome: "Pintura e limpeza conforme o contrato" },
  { id: "reparos", nome: "Reparos feitos ou descontados" },
  { id: "rescisoria", nome: "Multa rescisória cobrada ou dispensada" },
  { id: "contas", nome: "Água, energia, condomínio e IPTU quitados" },
  { id: "chaves", nome: "Chaves devolvidas" },
  { id: "garantia", nome: "Caução devolvida ou garantia baixada" },
  { id: "distrato", nome: "Distrato assinado", doc: true },
];

export type Cor = "verde" | "amarelo" | "vermelho";
export interface Alerta {
  cor: Cor;
  texto: string;
  quando?: Dia;
  contratoId: string;
  tipo: "pagamento" | "conta" | "checklist" | "seguro" | "garantia" | "reajuste" | "fim" | "repasse" | "administracao";
}

const PESO = { vermelho: 0, amarelo: 1, verde: 2 };
const doMaisGrave = (a: Alerta[]) => a.sort((x, y) => PESO[x.cor] - PESO[y.cor]);

/** Tudo que está fora do lugar em um contrato, do mais grave para o menos grave */
export function alertasContrato(k: Contrato, cobrancas: Cobranca[], contas: ContaInquilino[], r: Regras, ref: Dia = hoje(), repasses: Repasse[] = []): Alerta[] {
  const a: Alerta[] = [];
  const add = (cor: Cor, tipo: Alerta["tipo"], texto: string, quando?: Dia) => a.push({ cor, tipo, texto, quando, contratoId: k.id });
  if (k.status === "encerrado") return a;

  for (const c of cobrancas.filter((x) => x.contratoId === k.id && emAberto(x))) {
    const n = diasEntre(c.vencimento, ref);
    if (n > 0) add("vermelho", "pagamento", `Aluguel atrasado há ${n} ${n === 1 ? "dia" : "dias"}: ${brl(acrescimos(c, k, ref).total)}`, c.vencimento);
    else if (n >= -3) add("amarelo", "pagamento", n === 0 ? "Aluguel vence hoje" : `Aluguel vence em ${-n} ${n === -1 ? "dia" : "dias"}`, c.vencimento);
  }

  for (const x of repasses.filter((y) => y.contratoId === k.id && y.status !== "pago" && y.previsto < ref)) {
    const n = diasEntre(x.previsto, ref);
    add("vermelho", "repasse", `Repasse de ${x.comp.slice(5)}/${x.comp.slice(0, 4)} atrasado há ${n} ${n === 1 ? "dia" : "dias"}: ${brl(x.liquido)}`, x.previsto);
  }

  for (const ct of contas.filter((x) => x.contratoId === k.id)) {
    const mes = `${ct.comp.slice(5)}/${ct.comp.slice(0, 4)}`;
    for (const e of encargosDoMes(k, ct.comp, contas, ref)) {
      const nome = nomeNaFrase(e.tipo);
      if (e.sit === "atrasada") {
        // a garantia cobre o que o inquilino deixou de pagar; o que a Sarto paga é tarefa dela
        const g = e.quem === "inquilino" ? avisoDaGarantia(k, tipoGarantia(k), e.dias, r) : null;
        add(
          "vermelho",
          "conta",
          `Conta de ${nome} em atraso (${mes})${e.det.valor ? `: ${brl(e.det.valor)}` : ""}${g?.acionar ? `. ${g.texto}` : e.quem === "inquilino" ? "" : `. Quem paga é ${NOME_DE_QUEM_PAGA[e.quem]}`}`,
          e.det.vencimento,
        );
      } else if (e.sit === "pedida" && ct.comp < competencia(ref))
        // IPTU e condomínio são dívida do imóvel: cobrança mais rígida
        add(e.tipo === "iptu" || e.tipo === "condominio" ? "vermelho" : "amarelo", "conta", `Sem comprovante de ${nome} (${mes})`);
    }
  }

  const vence = (d: Dia, tipo: Alerta["tipo"], nome: string, aviso: number) => {
    if (!d) return;
    const n = diasEntre(ref, d);
    if (n < 0) add("vermelho", tipo, `${nome} há ${-n} dias`.replace("vence", "venceu"), d);
    else if (n <= aviso) add(n <= 15 ? "vermelho" : "amarelo", tipo, `${nome} em ${n} dias`, d);
  };
  // com renovação automática não há o que fazer: o painel só lembra a data em que o dono pode avisar
  const fa = fimAdministracao(k, r, ref);
  if (fa && k.adm?.renovaAuto === false) vence(fa, "administracao", "Contrato de administração vence", (k.adm.avisoDias || r.admAvisoDias) + 30);
  // sem inquilino não há vistoria, garantia, prazo nem reajuste a cobrar
  if (semInquilino(k)) return doMaisGrave(a);

  const idade = diasEntre(k.inicio, ref);
  for (const it of CHECK_CONTRATO) {
    if (k.checklist[it.id]) continue;
    const titularidade = it.id === "energia" || it.id === "agua";
    if (titularidade) {
      const falta = r.prazoTitularidadeDias - idade;
      if (falta < 0) add("vermelho", "checklist", `${it.nome}: prazo de ${r.prazoTitularidadeDias} dias vencido, cabe propor multa`);
      else if (falta <= 10) add("amarelo", "checklist", `${it.nome}: faltam ${falta} dias`);
    } else if (idade > 0) add(idade > 15 ? "vermelho" : "amarelo", "checklist", `Pendente: ${it.nome.toLowerCase()}`);
  }

  vence(k.seguroVence, "seguro", "Seguro incêndio vence", 45);
  vence(k.garantiaVence, "garantia", "Garantia vence", 45);
  vence(k.fim, "fim", "Contrato vence", 90);

  const pf = proximaFaixa(k, ref);
  if (pf && diasEntre(ref, pf.em) <= 45) add("amarelo", "reajuste", `Aluguel passa a ${brl(pf.aluguel)} em ${diasEntre(ref, pf.em)} dias, pelo escalonamento`, pf.em);

  const pr = proximoReajuste(k);
  const n = diasEntre(ref, pr);
  if (n <= 0 && pr <= k.fim) add("vermelho", "reajuste", `Reajuste pelo ${k.indice} já pode ser aplicado`, pr);
  else if (n <= 45 && pr <= k.fim) add("amarelo", "reajuste", `Reajuste pelo ${k.indice} em ${n} dias`, pr);

  return doMaisGrave(a);
}

export const corContrato = (a: Alerta[]): Cor => (a.some((x) => x.cor === "vermelho") ? "vermelho" : a.length ? "amarelo" : "verde");

export const ETAPAS_FUNIL: { id: string; nome: string; itens: { id: string; nome: string }[] }[] = [
  {
    id: "qualificacao",
    nome: "Qualificação",
    itens: [
      { id: "valor", nome: "Aluguel dentro do mínimo" },
      { id: "condicoes", nome: "Imóvel em boas condições" },
      { id: "visita", nome: "Visita ao imóvel feita" },
    ],
  },
  {
    id: "documentos",
    nome: "Documentos e adesão",
    itens: [
      { id: "doc_dono", nome: "Documentos do proprietário" },
      { id: "doc_imovel", nome: "Matrícula e IPTU do imóvel" },
      { id: "taloes", nome: "Talões de água e energia enviados pelo proprietário" },
      { id: "adesao", nome: "Contrato de adesão assinado" },
    ],
  },
  {
    id: "fotos",
    nome: "Fotos",
    itens: [
      { id: "fotos", nome: "Fotos completas" },
      { id: "fotos_ok", nome: "Fotos aprovadas" },
    ],
  },
  { id: "jetimob", nome: "No JetImob", itens: [{ id: "publicado", nome: "Imóvel publicado" }] },
];

/** Texto de cobrança conforme a situação, para abrir direto no WhatsApp */
export function textoCobranca(c: Cobranca, k: Contrato, ref: Dia = hoje()) {
  const nome = k.inquilino.nome.split(" ")[0];
  const v = c.vencimento.split("-").reverse().join("/");
  const s = situacao(c, ref);
  const cab = `Olá, ${nome}. Aqui é da locação da Sarto Imóveis.`;
  if (s === "a_vencer")
    return `${cab}\n\nPassando para lembrar que o aluguel do imóvel ${k.imovel} vence em ${v}, no valor de ${brl(totalCobranca(c))}.\n\nSe já estiver pago, pode desconsiderar.`;
  if (s === "vence_hoje")
    return `${cab}\n\nO aluguel do imóvel ${k.imovel} vence hoje, no valor de ${brl(totalCobranca(c))}.\n\nAssim que pagar, pode enviar o comprovante por aqui.`;
  const a = acrescimos(c, k, ref);
  return `${cab}\n\nNão identificamos o pagamento do aluguel do imóvel ${k.imovel}, vencido em ${v} (${a.dias} ${a.dias === 1 ? "dia" : "dias"}).\n\nValor: ${brl(totalCobranca(c))}\nMulta: ${brl(a.multa)}\nJuros: ${brl(a.juros)}\nTotal hoje: ${brl(a.total)}\n\nSe já tiver pago, envie o comprovante por aqui. Se precisar conversar sobre o pagamento, estamos à disposição.`;
}

/**
 * Cards da captação de locação que já estão publicados no site da Sarto: o código do card aparece
 * entre os imóveis da carteira. Esses saem do quadro e vão para a aba No ar.
 */
export function publicadosNoSite(cards: Pick<FunilLocacao, "id" | "codigo" | "noAr">[], carteira: Pick<ImovelSite, "cod">[]): string[] {
  const noSite = new Set(carteira.map((i) => mesmoCodigo(i.cod)).filter(Boolean));
  return cards.filter((f) => !f.noAr && f.codigo && noSite.has(mesmoCodigo(f.codigo))).map((f) => f.id);
}
