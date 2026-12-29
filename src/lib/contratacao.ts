import { faltaNasFaixas, textoCondicoes } from "./condicoes";
import { br } from "./datas";
import { brl, mascaraDoc, mascaraTel, semAcento } from "./formato";
import { faltaNasContas, textoPagamento } from "./contasPagamento";
import { emailsDe, procuradorDe, telsDe } from "./contatos";
import { pedeGuiaDeCondominio } from "./documentos";
import { coproprietariosDe, faltaNosDonos, faltaNosOcupantes, textoOcupantes } from "./donos";
import { ehPJ, faltaNasOutrasPartes, outrosFiadoresDe, outrosInquilinosDe, resumoQualificacao } from "./partes";
import { mobiliaDe, NOMES_GARANTIA, NOMES_MOBILIA, temMoveis, tipoGarantia } from "./locacao";
import type { Checklist, ColunaQuadro, ContratacaoLocacao, Feito, Operacao, Parecer, Pessoa } from "./tipos";

/**
 * Funil de contrato de locação (issue #78): da proposta fechada à entrega das chaves. Cada
 * coluna tem os itens dela dentro do card. O card anda livre, mas a finalização só aparece a
 * partir da coluna de assinatura, e as chaves só saem com contrato e vistoria assinados.
 * O funil de contrato de venda (issue #79) usa as mesmas regras de Drive, parecer e prazo.
 */
export interface EtapaContrato {
  id: string;
  nome: string;
  /** prazo da coluna em horas, contado da entrada do card nela */
  prazo?: "analise";
  /** `se`: o item só aparece no card em que ele faz sentido */
  itens: { id: string; nome: string; doc?: boolean; se?: (c: DoCard) => boolean }[];
}
type DoCard = Partial<Pick<ContratacaoLocacao, "operacao" | "inquilino" | "outrosInquilinos" | "docsSelecao" | "ficha">>;

/** Imposto de renda e atividade profissional são de pessoa física; a empresa entrega só o faturamento */
const alugaPessoaFisica = (c: DoCard) => !c.inquilino || [c.inquilino, ...outrosInquilinosDe(c)].some((p) => !ehPJ(p));

/** O que os dois funis de contrato têm em comum: checklist, pasta do Drive e pareceres */
interface CardContrato {
  checklist: Checklist;
  drive?: string;
  driveEm?: Feito;
  pareceres?: Parecer[];
}

const ASSINANTES_VISTORIA = ["Sarto", "Igor", "Verônica", "Inquilino", "Vistoriador", "Proprietário"];
const idAssinante = (n: string) => `vist_${semAcento(n)}`;
/** Os itens "Vistoria assinada: ..." do card, que o ClickSign marca juntos quando o laudo fecha */
export const ITENS_VISTORIA_ASSINADA = ASSINANTES_VISTORIA.map(idAssinante);

export const ETAPAS_CONTRATO: EtapaContrato[] = [
  { id: "proposta", nome: "Proposta fechada", itens: [{ id: "proposta", nome: "Proposta aceita pelo proprietário" }] },
  {
    id: "documentacao",
    nome: "Documentação solicitada",
    itens: [
      { id: "pedido", nome: "Pedido de documentos enviado ao inquilino" },
      { id: "pedido_proprietario", nome: "Pedido de documentos enviado ao proprietário" },
    ],
  },
  {
    // o processo de locação da Sarto: o que o inquilino, o proprietário e o imóvel entregam
    id: "completa",
    nome: "Documentação completa",
    itens: [
      { id: "docs_inquilino", nome: "Inquilino: documento com foto, estado civil e comprovante de residência" },
      { id: "ir_inquilino", nome: "Inquilino: declaração de imposto de renda", se: alugaPessoaFisica },
      { id: "comprovantes_inquilino", nome: "Inquilino: últimos 3 comprovantes de renda" },
      { id: "atividade_inquilino", nome: "Inquilino: comprovante de atividade profissional", se: alugaPessoaFisica },
      { id: "docs_garantia", nome: "Garantia: documentos da garantia escolhida" },
      { id: "docs_proprietario", nome: "Proprietário: documento com foto, estado civil e comprovante de residência" },
      { id: "banco_proprietario", nome: "Proprietário: profissão e dados bancários com Pix" },
      { id: "matricula_imovel", nome: "Imóvel: matrícula atualizada" },
      { id: "iptu_imovel", nome: "Imóvel: IPTU" },
      { id: "endereco_imovel", nome: "Imóvel: comprovante de endereço" },
      { id: "agua_imovel", nome: "Imóvel: talão de água" },
      { id: "energia_imovel", nome: "Imóvel: talão de energia" },
      { id: "condominio_imovel", nome: "Imóvel: guia de condomínio", se: (c) => pedeGuiaDeCondominio({ condominio: c.ficha?.condominio, docsSelecao: c.docsSelecao }) },
      { id: "outros_imovel", nome: "Imóvel: outros documentos pedidos", se: (c) => !!c.docsSelecao?.extras?.some((x) => x.dono === "imovel") },
      { id: "regras_imovel", nome: "Imóvel: valores, mobília e regras do proprietário" },
      { id: "adm_assinado", nome: "Proprietário: contrato de administração e procuração assinados (ou aditivo)" },
      { id: "certidoes", nome: "Certidões e consultas em dia" },
    ],
  },
  {
    id: "drive",
    nome: "Documentação no painel para análise jurídica",
    itens: [{ id: "drive", nome: "Documentos do inquilino, do proprietário e do imóvel no painel (ou pasta do Drive)" }],
  },
  { id: "analise", nome: "Análise jurídica (24h)", prazo: "analise", itens: [{ id: "parecer", nome: "Documentação aceita pelo jurídico" }] },
  { id: "confeccao", nome: "Contrato em confecção jurídica (24h)", prazo: "analise", itens: [{ id: "minuta", nome: "Contrato redigido pelo jurídico" }] },
  {
    id: "conferencia",
    nome: "Contrato em conferência final",
    itens: [
      { id: "conferido", nome: "Valores, datas, partes e garantia conferidos" },
      // o contrato só sobe para assinatura depois que o proprietário aprova a minuta
      { id: "minuta_aprovada", nome: "Minuta aprovada pelo proprietário" },
    ],
  },
  {
    id: "assinatura",
    nome: "Contrato enviado para assinatura",
    itens: [
      { id: "enviado", nome: "Contrato enviado para assinatura" },
      { id: "assinado", nome: "Contrato assinado por todos" },
    ],
  },
  {
    id: "vistoria",
    nome: "Em processo de vistoria",
    itens: [
      { id: "vistoria_agendada", nome: "Vistoria agendada" },
      { id: "vistoria_feita", nome: "Vistoria feita e laudo pronto" },
    ],
  },
  {
    id: "vistoria_assinatura",
    nome: "Vistoria enviada para assinatura",
    itens: ASSINANTES_VISTORIA.map((n) => ({ id: idAssinante(n), nome: `Vistoria assinada: ${n}` })),
  },
  { id: "garantia", nome: "Garantia formalizada", itens: [{ id: "garantia", nome: "Garantia formalizada" }] },
  { id: "chaves", nome: "Termo de entrega de chaves", itens: [{ id: "chaves", nome: "Termo de entrega de chaves assinado na entrega" }] },
];

/**
 * Itens que juntavam vários documentos e viraram um por documento. A marca feita no antigo vale para
 * todos os que saíram dele.
 */
const ITENS_SEPARADOS: Record<string, string[]> = {
  renda_inquilino: ["ir_inquilino", "comprovantes_inquilino", "atividade_inquilino"],
  docs_imovel: ["matricula_imovel", "iptu_imovel", "endereco_imovel", "agua_imovel", "energia_imovel", "condominio_imovel", "outros_imovel"],
};
export function separarItens(check: Checklist): Checklist {
  const n = { ...check };
  for (const [antigo, novos] of Object.entries(ITENS_SEPARADOS)) {
    const f = n[antigo];
    if (!f) continue;
    for (const id of novos) n[id] ??= f;
    delete n[antigo];
  }
  return n;
}

export const COLUNA_ASSINATURA = "assinatura";
const COLUNA_VISTORIA = "vistoria_assinatura";
/**
 * Até esta coluna tudo precisa estar pronto para o card sair do funil. Locação nova e intermediação só vão para
 * Contratos depois da vistoria assinada por todos (decisão do dono em 28/12/2026); garantia e chaves que faltarem
 * seguem no checklist do contrato. As outras operações mudam um contrato que já está lá, e valem na assinatura.
 */
export const colunaDoFim = (op: Operacao = "nova") => (abreContrato(op) ? COLUNA_VISTORIA : COLUNA_ASSINATURA);
/** Da vistoria agendada ao laudo assinado por todos */
export const ITENS_DA_VISTORIA = ETAPAS_CONTRATO.filter((e) => e.id === "vistoria" || e.id === "vistoria_assinatura").flatMap((e) => e.itens.map((i) => i.id));

/**
 * O contrato só vai para assinatura com a minuta aprovada pelo proprietário (decisão do dono em
 * 19/12/2026). O que já tinha sido enviado antes dessa data não volta atrás.
 */
const ITEM_MINUTA_APROVADA = "minuta_aprovada";
const REGRA_MINUTA = "2026-12-19";
export const AGUARDA_MINUTA =
  "O contrato vai para assinatura depois que o proprietário aprovar a minuta: marque “Minuta aprovada pelo proprietário” em Contrato em conferência final.";
export const minutaAprovada = (check: Checklist) => !!check[ITEM_MINUTA_APROVADA] || (!!check.enviado && check.enviado.em < REGRA_MINUTA);

/** Itens que o painel marca sozinho; marcar à mão não vale */
export const ITENS_AUTOMATICOS = ["drive", "parecer", "certidoes"];

export const parecerAtual = (c: Pick<CardContrato, "pareceres">): Parecer | undefined => c.pareceres?.[c.pareceres.length - 1];

/** Link vindo de fora só vira href se for https */
export const driveValido = (t: string | undefined) => /^https:\/\/[^\s]+$/i.test((t ?? "").trim());

/**
 * O checklist com o que o painel marca sozinho: documentos no painel (ou Drive ligado) e parecer
 * aceito. `docs` é a marca de quando a documentação ficou completa no painel.
 */
export function checklistDoCard(c: CardContrato, docs?: Feito): Checklist {
  const n: Checklist = { ...c.checklist };
  delete n.drive;
  delete n.parecer;
  const p = parecerAtual(c);
  if (docs) n.drive = docs;
  else if (driveValido(c.drive) && c.driveEm) n.drive = c.driveEm;
  if (p?.aceita) n.parecer = { por: p.por, em: p.em };
  return n;
}

/** O mesmo, no card da locação: a marca antiga de vários documentos vale para cada um */
export const checklistDaLocacao = (c: ContratacaoLocacao, docs?: Feito) => checklistDoCard({ ...c, checklist: separarItens(c.checklist) }, docs);

const vistoriaAssinada = (check: Checklist) => ITENS_DA_VISTORIA.every((i) => !!check[i]);
/** Chaves só com contrato assinado e vistoria assinada por todos */
export const chavesLiberadas = (check: Checklist) => !!check.assinado && vistoriaAssinada(check);

export const NOMES_OPERACAO: Record<Operacao, string> = {
  nova: "Nova locação",
  intermediacao: "Intermediação",
  renovacao: "Renovação",
  aditivo: "Aditivo",
  distrato: "Distrato",
  cancelamento: "Cancelamento de contrato",
};

/** Distrato e cancelamento encerram o contrato: pedem a data de saída e levam o contrato para a saída */
export const encerraContrato = (op: Operacao = "nova") => op === "distrato" || op === "cancelamento";
/** Locação nova e intermediação abrem um contrato; as outras mudam um que já existe */
export const abreContrato = (op: Operacao = "nova") => op === "nova" || op === "intermediacao";

/**
 * Renovação, aditivo e distrato passam pelo mesmo funil com menos etapas: o contrato já existe,
 * a documentação e a vistoria de entrada já foram feitas. Renovação revê a garantia (seguro
 * fiança e título vencem); distrato e cancelamento têm vistoria de saída e devolução das chaves.
 */
const ETAPAS_DA_OPERACAO: Record<Operacao, string[] | null> = {
  nova: null,
  intermediacao: null,
  renovacao: ["proposta", "confeccao", "conferencia", "assinatura", "garantia"],
  aditivo: ["proposta", "confeccao", "conferencia", "assinatura"],
  distrato: ["proposta", "confeccao", "conferencia", "assinatura", "vistoria", "chaves"],
  cancelamento: ["proposta", "confeccao", "conferencia", "assinatura", "vistoria", "chaves"],
};
export const etapasDa = (op: Operacao = "nova") => {
  const ids = ETAPAS_DA_OPERACAO[op];
  return ids ? ETAPAS_CONTRATO.filter((e) => ids.includes(e.id)) : ETAPAS_CONTRATO;
};

/** As etapas deste card, só com os itens que ele tem */
export const etapasDoCard = (c: DoCard) => etapasDa(c.operacao).map((e) => ({ ...e, itens: e.itens.filter((i) => !i.se || i.se(c)) }));

/** O que falta escrever em "valores, mobília e regras do proprietário". Com a relação de móveis anexada, não precisa listar. */
export function faltaNoImovel(c: Partial<Pick<ContratacaoLocacao, "aluguel" | "ficha">>, relacaoAnexada = false): string[] {
  const f = c.ficha ?? {};
  return [
    ...((c.aluguel ?? 0) > 0 ? [] : ["aluguel"]),
    ...(mobiliaDe(f) ? [] : ["mobília"]),
    ...(temMoveis(f) && !relacaoAnexada && !f.moveis?.trim() ? ["relação de móveis"] : []),
    ...(f.regrasDono?.trim() ? [] : ["regras do proprietário"]),
  ];
}

/** O que falta para virar contrato (ou para aplicar a mudança): as partes, o valor e tudo até a coluna do fim */
export function faltaParaContrato(c: ContratacaoLocacao, check: Checklist = checklistDaLocacao(c)): string[] {
  const f: string[] = [];
  const op = c.operacao ?? "nova";
  if (!abreContrato(op) && !c.contratoId) f.push("Contrato que vai mudar");
  if (op === "renovacao" && !c.ficha?.novoFim) f.push("Novo fim do contrato");
  if (encerraContrato(op) && !c.ficha?.saidaEm) f.push("Data de saída");
  if (abreContrato(op)) {
    if (!c.inquilino.nome.trim()) f.push("Nome do inquilino");
    if (!c.proprietario.nome.trim()) f.push("Nome do proprietário");
    if (!(c.aluguel > 0)) f.push("Valor do aluguel");
    const partes = faltaNasOutrasPartes({ ...c.ficha, outrosInquilinos: c.outrosInquilinos });
    for (const x of [...faltaNosDonos(c.coproprietarios), ...(op === "intermediacao" ? [] : faltaNasContas(c)), ...partes, ...faltaNosOcupantes(c.ocupantes)])
      f.push(x.charAt(0).toUpperCase() + x.slice(1));
    // escalonado: o contrato só nasce com todos os valores
    for (const x of faltaNasFaixas(c.ficha?.faixas)) f.push(x.charAt(0).toUpperCase() + x.slice(1));
  }
  const ordem = (id: string) => ETAPAS_CONTRATO.findIndex((e) => e.id === id);
  for (const e of etapasDoCard(c).filter((x) => ordem(x.id) <= ordem(colunaDoFim(op))))
    for (const i of e.itens) if (i.id === ITEM_MINUTA_APROVADA ? !minutaAprovada(check) : !check[i.id]) f.push(i.nome);
  return f;
}

const linhaPessoa = (papel: string, p?: Pessoa) =>
  p?.nome?.trim() ? `${papel}: ${[p.nome.trim(), p.doc && mascaraDoc(p.doc), ...telsDe(p).map(mascaraTel), ...emailsDe(p)].filter(Boolean).join(", ")}` : `${papel}: a informar`;

/**
 * Ficha-resumo que vai ao jurídico: tudo que o contrato precisa dizer, num texto só. Campo vazio
 * aparece como "a combinar", para o jurídico ver o que falta antes de redigir.
 */
export function textoFicha(c: ContratacaoLocacao): string {
  const f = c.ficha ?? {};
  const op = c.operacao ?? "nova";
  const v = (x: unknown, fmt: (y: never) => string = String as never) => (x === undefined || x === null || x === "" || x === 0 ? "a combinar" : fmt(x as never));
  const g = f.garantiaTipo ?? tipoGarantia({ garantia: c.garantia });
  const encargos = {
    separados: "pagos pelo inquilino, fora do boleto",
    no_boleto: "somados ao aluguel no boleto",
    inclusos: "inclusos no aluguel (a Sarto paga e desconta do repasse)",
  };
  const resc =
    f.rescisoriaModo === "alugueis" ? `${f.rescisoriaValor || 3} aluguéis, proporcional ao tempo que falta` : `${f.rescisoriaValor || 20}% dos aluguéis que faltam, proporcional`;
  // renovação, aditivo e distrato: a qualificação já está no contrato que existe
  const daParte = (papel: string, p?: Pessoa, fim = "") => [
    `${linhaPessoa(papel, p)}${fim}`,
    ...(abreContrato(op) && p?.nome?.trim() ? [`  Qualificação: ${resumoQualificacao(p)}`] : []),
  ];
  const linhas = [
    `FICHA-RESUMO DA LOCAÇÃO: ${NOMES_OPERACAO[op].toUpperCase()}`,
    "",
    `Imóvel: ${c.imovel}${c.bairro ? `, ${c.bairro}` : ""}${c.codigo ? ` (código ${c.codigo})` : ""}`,
    // renovação, aditivo e distrato: o contrato que já existe tem as dele
    ...(abreContrato(op)
      ? [
          `Inscrição municipal: ${f.inscricaoMunicipal?.trim() || "a informar"}`,
          `Matrícula: ${[f.matricula?.trim(), f.cartorio?.trim()].filter(Boolean).join(", ") || "a informar"}`,
        ]
      : []),
    `Finalidade: ${v(f.finalidade)}`,
    ...daParte("Proprietário", c.proprietario),
    // quem mora fora assina por procurador: o contrato diz "representado por"
    ...(procuradorDe(c.proprietario) ? daParte("Procurador do proprietário (assina por ele)", procuradorDe(c.proprietario)) : []),
    ...coproprietariosDe(c).flatMap((x) => daParte("Coproprietário (assina junto)", x, x.parte ? `, ${x.parte}% do repasse` : "")),
    ...(textoPagamento(c.proprietario) ? [`Dados para pagamento do proprietário: ${textoPagamento(c.proprietario)}`] : []),
    ...daParte("Inquilino", c.inquilino),
    ...outrosInquilinosDe(c).flatMap((x) => daParte("Outro inquilino (aluga e assina junto)", x)),
  ];
  if (op === "renovacao") linhas.push(`Novo fim: ${v(f.novoFim, br)}`, `Novo aluguel: ${v(f.novoAluguel || c.aluguel, brl)}`);
  if (encerraContrato(op)) linhas.push(`Saída combinada em: ${v(f.saidaEm, br)}`);
  if (op === "intermediacao")
    linhas.push(
      "Intermediação: a Sarto só faz a locação; cobrança, repasse e manutenção ficam com o proprietário (sem contrato de administração nem procuração)",
      `Honorários da intermediação: ${v(f.honorarios, brl)}`,
    );
  linhas.push(
    "",
    `Aluguel: ${v(c.aluguel, brl)}${abreContrato(op) && f.faixas?.length ? " no começo (escalonado: os outros valores estão em Condições especiais)" : ""}`,
    `Condomínio: ${v(f.condominio, brl)}. IPTU por mês: ${v(f.iptuMensal, brl)}. Encargos: ${f.encargos ? encargos[f.encargos] : "a combinar"}`,
    `Pagamento: ${f.pagamento === "antecipado" ? "antecipado (1º aluguel na assinatura)" : f.pagamento === "vencido" ? "vencido (paga o mês usado)" : "a combinar"}, vencimento dia ${v(f.diaVencimento)}`,
    `Início: ${v(f.inicio, br)}. Prazo: ${v(f.meses)} meses. Reajuste anual pelo ${f.indice ?? "IPCA"}`,
    `Garantia: ${g ? NOMES_GARANTIA[g] : "a combinar"}${f.garantiaEmpresa ? `, ${f.garantiaEmpresa}` : ""}${f.garantiaValor ? `, ${brl(f.garantiaValor)}` : ""}`,
  );
  if (g === "fiador") linhas.push(...daParte("Fiador", f.fiador), ...outrosFiadoresDe(f).flatMap((x) => daParte("Outro fiador (assina junto)", x)));
  linhas.push(
    "",
    // a lista de pessoas; o card antigo tinha só um texto
    `Ocupantes autorizados: ${v([textoOcupantes(c), f.ocupantes].filter(Boolean).join("; "))}`,
    `Animais: ${v(f.animais)}`,
    `Mobília: ${mobiliaDe(f) ? NOMES_MOBILIA[mobiliaDe(f) as keyof typeof NOMES_MOBILIA] : "a combinar"}${temMoveis(f) ? `. Móveis: ${v(f.moveis)}` : ""}`,
    `Regras do proprietário: ${v(f.regrasDono?.trim())}`,
    `Aviso prévio para sair: ${v(f.avisoPrevioDias)} dias`,
    `Multa rescisória: ${resc}`,
    ...(f.admPrazo && op !== "intermediacao" ? [`Contrato de administração: ${f.admPrazo === "indeterminado" ? "prazo indeterminado" : "com prazo"}`] : []),
    `Pintura e limpeza na entrega: ${v(f.entrega)}`,
    `Cláusulas especiais: ${v(f.clausulas)}`,
  );
  const cond = abreContrato(op) ? textoCondicoes(f) : [];
  if (cond.length) linhas.push("", "Condições especiais:", ...cond.map((x) => `- ${x}`));
  if (c.obs.trim()) linhas.push("", `Observações: ${c.obs.trim()}`);
  return linhas.join("\n");
}

/** O botão de finalizar aparece da coluna do fim em diante: a da assinatura ou, no contrato novo de locação, a da vistoria */
export function podeFinalizar(colunas: ColunaQuadro[], atual: string | undefined, falta: string[], fim = COLUNA_ASSINATURA) {
  const i = colunas.findIndex((c) => c.id === atual);
  const marco = colunas.findIndex((c) => c.id === fim);
  const mostra = i >= 0 && (marco >= 0 ? i >= marco : i === colunas.length - 1);
  return { mostra, pode: mostra && falta.length === 0 };
}

/** Horas que o card passou do prazo da coluna; null se a coluna não tem prazo ou está no prazo */
export function atraso(c: { coluna?: string; entrouEm?: string }, prazoHoras: number, agora = Date.now(), etapas: EtapaContrato[] = ETAPAS_CONTRATO): number | null {
  if (!c.entrouEm || etapas.find((e) => e.id === c.coluna)?.prazo !== "analise") return null;
  const h = Math.floor((agora - new Date(c.entrouEm).getTime()) / 36e5) - prazoHoras;
  return Number.isFinite(h) && h >= 0 ? h : null;
}

/** Parecer do jurídico: recusar exige dizer o que precisa ser feito */
export function darParecer<T extends Pick<CardContrato, "pareceres">>(c: T, aceita: boolean, obs: string, quem: Feito): T | null {
  const texto = obs.trim();
  if (!aceita && !texto) return null;
  return { ...c, pareceres: [...(c.pareceres ?? []), { ...quem, aceita, obs: texto }] };
}

/**
 * Checklist do contrato a partir do card: documentação já veio completa; vistoria, garantia e
 * chaves entram marcadas só se foram feitas no funil. O que faltar fica para o contrato.
 */
export function checklistDoContrato(c: ContratacaoLocacao, quem: Feito, doCard: Checklist = checklistDaLocacao(c)): Checklist {
  const check = doCard;
  const n: Checklist = { documentos: check.docs_inquilino ?? quem };
  if (vistoriaAssinada(check)) n.vistoria = check.vistoria_feita ?? quem;
  if (check.garantia) n.garantia = check.garantia;
  if (check.chaves && chavesLiberadas(check)) n.chaves = check.chaves;
  return n;
}

/**
 * Listas do processo de locação e de venda da Sarto: o que cada parte entrega. Viram o texto do
 * pedido que a equipe copia para o WhatsApp.
 */
const DOCUMENTOS: Record<"inquilino" | "proprietario" | "imovel" | "vendedor" | "comprador" | "imovelVenda", string[]> = {
  inquilino: [
    "Documento oficial com foto (CNH, ou RG e CPF)",
    "Comprovante de residência atualizado",
    "E-mail e telefone",
    "Estado civil e certidão (se aplicável)",
    "Declaração de imposto de renda do último exercício",
    "Últimos 3 comprovantes de renda",
    "Comprovante de atividade profissional (MEI: contrato social ou extrato bancário)",
  ],
  proprietario: [
    "Documento oficial com foto (CNH, ou RG e CPF)",
    "Profissão",
    "Dados bancários completos, com chave Pix",
    "Comprovante de residência atualizado",
    "E-mail e telefone",
    "Estado civil e certidão (se aplicável)",
  ],
  imovel: [
    "Endereço completo",
    "Comprovante de endereço atualizado",
    "IPTU",
    "Matrícula atualizada",
    "Informações completas sobre a mobília (se houver)",
    "Regras específicas do proprietário",
    "Valor do aluguel, do IPTU e do condomínio (se aplicável)",
  ],
  vendedor: [
    "Documento oficial com foto (CNH, ou RG e CPF)",
    "Comprovante de residência atualizado",
    "E-mail e telefone",
    "Estado civil e certidão (casamento com pacto, se houver)",
    "Dados bancários completos, com chave Pix",
  ],
  comprador: [
    "Documento oficial com foto (CNH, ou RG e CPF)",
    "Comprovante de residência atualizado",
    "E-mail e telefone",
    "Estado civil e certidão (se aplicável)",
    "Profissão e comprovante de renda (no financiamento)",
  ],
  imovelVenda: ["Matrícula atualizada", "IPTU do ano e certidão de débitos municipais", "Declaração de quitação do condomínio (se houver)"],
};

const GARANTIA: Record<string, string> = {
  Fiador: "Do fiador: os mesmos documentos do inquilino e a matrícula de um imóvel quitado em nome dele",
  "Seguro fiança": "Os dados acima seguem para a análise da seguradora",
  Caução: "Comprovante do depósito da caução",
  "Título de capitalização": "Título de capitalização emitido em nome do inquilino",
};

export type PapelPedido = "inquilino" | "proprietario" | "vendedor" | "comprador";
/** O que se pergunta ao proprietário e não é documento: vai no pedido mesmo com a lista escolhida */
const PERGUNTAS = {
  proprietario: ["Profissão"],
  imovel: [
    "Endereço completo",
    "Informações completas sobre a mobília (se houver)",
    "Regras específicas do proprietário",
    "Valor do aluguel, do IPTU e do condomínio (se aplicável)",
  ],
};

/**
 * Texto do pedido de documentos de uma parte, no jeito do processo da Sarto. Com a escolha feita no
 * contrato (`escolhidos`), pede só o que ela diz e ainda falta.
 */
export function pedidoDeDocumentos(papel: PapelPedido, nome: string, imovel: string, garantia = "", escolhidos?: { itens: string[]; imovel: string[] }): string {
  const primeiro = nome.trim().split(/\s+/)[0];
  const doDono = papel === "proprietario";
  const itens = escolhidos ? [...escolhidos.itens, ...(doDono ? PERGUNTAS.proprietario : [])] : [...DOCUMENTOS[papel]];
  if (!escolhidos && papel === "inquilino" && GARANTIA[garantia]) itens.push(GARANTIA[garantia]);
  const doImovel = doDono ? (escolhidos ? [...escolhidos.imovel, ...PERGUNTAS.imovel] : DOCUMENTOS.imovel) : papel === "vendedor" ? DOCUMENTOS.imovelVenda : [];
  const motivo = papel === "inquilino" ? "a análise cadastral e a validação financeira" : "a formalização com precisão e segurança jurídica";
  const linhas = [`Olá${primeiro ? `, ${primeiro}` : ""}. Para ${motivo} do imóvel ${imovel}, precisamos de:`, "", ...itens.map((i) => `- ${i}`)];
  if (doImovel.length) linhas.push("", "Do imóvel:", ...doImovel.map((i) => `- ${i}`));
  return linhas.join("\n");
}
