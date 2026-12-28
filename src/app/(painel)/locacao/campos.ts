import { CAMPO_TEM_PROCURADOR, CAMPOS_PARTE, camposMatricula, camposMobilia, FINALIDADES, GRUPO_PROCURADOR, type GrupoDef, PRAZOS_ADM } from "@/componentes/formulario";
import { CODIGO } from "@/lib/encargos";
import { soDigitos } from "@/lib/formato";
import { admIndeterminada, NOMES_GARANTIA, semInquilino } from "@/lib/locacao";
import type { Contrato, Pessoa } from "@/lib/tipos";

const GARANTIAS = Object.entries(NOMES_GARANTIA).map(([id, nome]) => ({ id, nome }));
const comGarantia =
  (...t: string[]) =>
  (v: Record<string, unknown>) =>
    t.includes(String(v.garantiaTipo ?? ""));

const vago = (v: Record<string, unknown>) => semInquilino(v as Pick<Contrato, "modalidade">);
const alugado = (v: Record<string, unknown>) => !vago(v);
const admComPrazo = (v: Record<string, unknown>) => !admIndeterminada(v as Pick<Contrato, "adm">);

/**
 * A mesma ordem do funil de contratos: o imóvel, quem aluga e a garantia, o dono, o que o inquilino paga,
 * o prazo e as multas, e por fim o que é da Sarto. Cada seção diz em uma frase o que decide.
 */
const TODOS_GRUPOS: GrupoDef[] = [
  {
    grupo: "Imóvel",
    descricao: "Qual imóvel e o que a Sarto faz nele. CEP, cidade e UF vão para a DIMOB.",
    campos: [
      {
        k: "modalidade",
        nome: "A Sarto",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "administracao", nome: "Administra (cobra e repassa)" },
          { id: "sem_inquilino", nome: "Administra, ainda sem inquilino" },
          { id: "intermediacao", nome: "Só intermediou a locação" },
        ],
      },
      { k: "finalidade", nome: "Finalidade", tipo: "opcoes", col: 3, opcoes: FINALIDADES },
      { k: "honorarios", nome: "Honorários da intermediação", tipo: "dinheiro", col: 3, se: (v) => v.modalidade === "intermediacao" },
      { k: "codigo", nome: "Código", col: 2 },
      { k: "imovel", nome: "Imóvel", col: 4, obrigatorio: true, dica: "Como a equipe chama: prédio e unidade" },
      { k: "endereco", nome: "Endereço completo", col: 4 },
      { k: "bairro", nome: "Bairro", col: 2 },
      { k: "cep", nome: "CEP", col: 2 },
      { k: "cidade", nome: "Cidade", col: 3 },
      { k: "uf", nome: "UF", col: 1 },
      ...camposMatricula(),
      { k: "codigos.iptu", nome: CODIGO.iptu.nome, col: 3, dica: `O cadastro do imóvel na Prefeitura: fica ${CODIGO.iptu.onde}` },
      ...camposMobilia(),
    ],
  },
  { grupo: "Inquilino", descricao: "Quem paga o aluguel. CPF ou CNPJ é obrigatório na DIMOB.", campos: CAMPOS_PARTE("inquilino", "Nome", true) },
  {
    grupo: "Garantia e seguro",
    descricao: "O que protege o proprietário se o inquilino não pagar, e o seguro incêndio.",
    campos: [
      { k: "garantiaTipo", nome: "Tipo", tipo: "opcoes", col: 3, opcoes: GARANTIAS },
      {
        k: "garantiaValor",
        nome: "Valor",
        tipo: "dinheiro",
        col: 3,
        se: comGarantia("caucao", "titulo", "seguro_fianca", "fianca_empresa", "outra"),
        dica: "Caução é do inquilino: fica à parte, a devolver",
      },
      { k: "garantiaEmpresa", nome: "Seguradora ou empresa", col: 3, se: comGarantia("seguro_fianca", "fianca_empresa", "titulo", "outra") },
      { k: "garantiaApolice", nome: "Nº da apólice, proposta ou título", col: 3, se: comGarantia("seguro_fianca", "fianca_empresa", "titulo", "outra") },
      { k: "garantiaLimite", nome: "Limite de cobertura", tipo: "dinheiro", col: 3, se: comGarantia("seguro_fianca", "fianca_empresa") },
      { k: "garantiaVence", nome: "Garantia vence", tipo: "data", col: 3, se: comGarantia("seguro_fianca", "fianca_empresa", "titulo", "outra") },
      ...CAMPOS_PARTE("fiador", "Fiador").map((c) => ({ ...c, se: comGarantia("fiador") })),
      { k: "garantia", nome: "Detalhes da garantia", col: 6 },
      { k: "seguroVence", nome: "Seguro incêndio vence", tipo: "data", col: 2 },
    ],
  },
  {
    grupo: "Proprietário",
    descricao: "Quem recebe o aluguel, e em qual conta ou chave Pix. Se mora fora ou outra pessoa assina por ele, marque o procurador.",
    campos: [
      ...CAMPOS_PARTE("proprietario", "Nome", true),
      { k: "imoveisDoDono", nome: "Imóveis na Sarto", tipo: "numero", col: 2, dica: "3 ou mais usa a taxa reduzida", se: (v) => v.modalidade !== "intermediacao" },
      CAMPO_TEM_PROCURADOR,
    ],
  },
  GRUPO_PROCURADOR,
  {
    grupo: "Aluguel e encargos",
    descricao: "O que o inquilino paga todo mês, como paga e em que dia vence.",
    campos: [
      { k: "aluguel", nome: "Aluguel", tipo: "dinheiro", col: 2, obrigatorio: true, se: alugado },
      { k: "aluguel", nome: "Aluguel pretendido", tipo: "dinheiro", col: 2, dica: "Dá para deixar vazio até combinar com o proprietário", se: vago },
      { k: "condominio", nome: "Condomínio", tipo: "dinheiro", col: 2 },
      { k: "iptuMensal", nome: "IPTU por mês", tipo: "dinheiro", col: 2 },
      {
        k: "encargos",
        se: alugado,
        nome: "Condomínio e IPTU",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "separados", nome: "O inquilino paga direto" },
          { id: "no_boleto", nome: "Somados ao aluguel no boleto" },
          { id: "inclusos", nome: "Inclusos no aluguel (a Sarto paga)" },
        ],
        dica: "Inclusos: a Sarto paga e tira do repasse",
      },
      {
        k: "pagamento",
        se: alugado,
        nome: "Pagamento",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "vencido", nome: "Vencido: paga o mês usado" },
          { id: "antecipado", nome: "Antecipado: 1º aluguel na assinatura" },
        ],
      },
      { k: "diaVencimento", nome: "Dia do vencimento", tipo: "numero", col: 2, se: alugado },
      {
        k: "reteIr",
        nome: "O inquilino retém o imposto de renda",
        tipo: "sim",
        col: 6,
        dica: "Empresa que aluga de pessoa física desconta o imposto do aluguel e recolhe. A fatura já sai com o valor calculado pela tabela da Receita",
        se: (v) => alugado(v) && v.modalidade !== "intermediacao" && soDigitos((v.inquilino as Pessoa | undefined)?.doc ?? "").length === 14,
      },
    ],
  },
  {
    grupo: "Prazo e reajuste",
    descricao: "Quando o contrato começa e termina, e como o aluguel é corrigido todo ano.",
    campos: [
      { k: "inicio", nome: "Início", tipo: "data", col: 2, obrigatorio: true },
      { k: "fim", nome: "Fim", tipo: "data", col: 2, obrigatorio: true },
      {
        k: "status",
        nome: "Situação",
        tipo: "opcoes",
        col: 2,
        opcoes: [
          { id: "ativo", nome: "Ativo" },
          { id: "encerrando", nome: "Em saída" },
          { id: "encerrado", nome: "Encerrado" },
        ],
      },
      { k: "indice", nome: "Índice de reajuste", tipo: "opcoes", col: 2, opcoes: ["IGP-M", "IPCA", "INPC"] },
      { k: "ultimoReajuste", nome: "Último reajuste ou início", tipo: "data", col: 2 },
    ],
  },
  {
    grupo: "Multas",
    descricao: "O que se cobra de quem atrasa e de quem sai antes do fim.",
    campos: [
      { k: "multaPct", nome: "Multa por atraso (%)", tipo: "numero", col: 2 },
      { k: "jurosMes", nome: "Juros ao mês (%)", tipo: "numero", col: 2 },
      {
        k: "rescisoriaModo",
        nome: "Multa rescisória",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "pct_restante", nome: "% dos aluguéis que faltam" },
          { id: "alugueis", nome: "Aluguéis proporcionais ao que falta" },
        ],
      },
      { k: "rescisoriaValor", nome: "% ou nº de aluguéis", tipo: "numero", col: 3, dica: "Vazio: o % de Configurações ou 3 aluguéis" },
    ],
  },
  {
    grupo: "Taxas e repasse",
    descricao: "O que fica com a Sarto e quando o proprietário recebe. Vazio usa as regras de Configurações.",
    campos: [
      { k: "taxaAdmPct", nome: "Administração (%)", tipo: "numero", col: 2, dica: "Vazio: a regra (10% ou 8%)" },
      { k: "taxaCaptacaoPct", nome: "1º aluguel (%)", tipo: "numero", col: 2 },
      { k: "taxaRenovacaoPct", nome: "Renovação (% do aluguel)", tipo: "numero", col: 2 },
      {
        k: "repasseModo",
        nome: "Repasse",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "dias_uteis", nome: "Dias úteis depois do pagamento" },
          { id: "dia_fixo", nome: "Dia fixo do mês" },
        ],
      },
      { k: "repasseDiasUteis", nome: "Dias úteis", tipo: "numero", col: 3, dica: "Vazio: o de Configurações", se: (v) => v.repasseModo === "dias_uteis" },
      { k: "diaRepasse", nome: "Dia do repasse", tipo: "numero", col: 3, se: (v) => v.repasseModo !== "dias_uteis" },
    ],
  },
  {
    grupo: "Contrato de administração",
    descricao: "O contrato entre a Sarto e o proprietário, separado do de locação.",
    campos: [
      { k: "adm.inicio", nome: "Assinado em", tipo: "data", col: 2 },
      { k: "adm.prazo", nome: "Prazo", tipo: "opcoes", col: 2, opcoes: PRAZOS_ADM },
      { k: "adm.meses", nome: "Vigência (meses)", tipo: "numero", col: 2, dica: "Vazio: o de Configurações", se: admComPrazo },
      { k: "adm.avisoDias", nome: "Aviso para não renovar (dias)", tipo: "numero", col: 2, dica: "Vazio: o de Configurações", se: admComPrazo },
      { k: "adm.avisoDias", nome: "Aviso para encerrar (dias)", tipo: "numero", col: 2, dica: "Sem data de fim: vale até alguém avisar", se: (v) => !admComPrazo(v) },
      { k: "adm.renovaAuto", nome: "Renova sozinho no fim", tipo: "sim", col: 2, se: admComPrazo },
      { k: "adm.anterior", nome: "Veio de outra administradora? Qual", col: 4, dica: "Preenchido, os documentos pedem o aditivo" },
      // na locação, a situação fica em Prazo e reajuste
      {
        k: "status",
        nome: "Situação",
        tipo: "opcoes",
        col: 2,
        se: vago,
        opcoes: [
          { id: "ativo", nome: "Ativo" },
          { id: "encerrado", nome: "Encerrado" },
        ],
      },
    ],
  },
  {
    grupo: "Códigos das contas",
    descricao: "Com o que se acha a 2ª via no site de cada empresa. Aparecem em Encargos dos imóveis, com botão de copiar. A inscrição municipal, do IPTU, fica em Imóvel.",
    campos: [
      { k: "codigos.agua", nome: CODIGO.agua.nome, col: 3, dica: `Fica ${CODIGO.agua.onde}` },
      { k: "codigos.energia", nome: CODIGO.energia.nome, col: 3, dica: `Fica ${CODIGO.energia.onde}` },
      { k: "codigos.administradora", nome: "Administradora do condomínio", col: 3 },
      { k: "codigos.administradoraContato", nome: "Telefone ou e-mail da administradora", col: 3 },
      { k: "codigos.administradoraSite", nome: "Site da 2ª via do condomínio", col: 3, dica: "Endereço completo, com https://" },
    ],
  },
  {
    grupo: "DIMOB",
    descricao: "Declaração anual à Receita dos aluguéis que a Sarto recebe. Os valores saem das cobranças pagas e dos repasses.",
    campos: [
      { k: "dimob", nome: "Incluir no relatório da DIMOB", tipo: "sim", col: 3, dica: "Na intermediação, só se a Sarto também recebe os aluguéis" },
      { k: "rural", nome: "Imóvel rural", tipo: "sim", col: 3 },
    ],
  },
  { grupo: "Observações", campos: [{ k: "obs", nome: "Observações", tipo: "area", col: 6, linhas: 3 }] },
];

/** Na intermediação o proprietário cuida da cobrança e do repasse: somem os campos da administração */
const SO_ADMINISTRACAO = new Set(["Contrato de administração", "Taxas e repasse", "Códigos das contas"]);
/** Imóvel ainda sem inquilino não tem quem aluga, garantia, prazo, multa nem DIMOB */
const SO_COM_INQUILINO = new Set(["Inquilino", "Garantia e seguro", "Prazo e reajuste", "Multas", "DIMOB"]);
const cabe = (grupo: string, v: Record<string, unknown>) => !(SO_ADMINISTRACAO.has(grupo) && v.modalidade === "intermediacao") && !(SO_COM_INQUILINO.has(grupo) && vago(v));
export const GRUPOS: GrupoDef[] = TODOS_GRUPOS.map((g) =>
  SO_ADMINISTRACAO.has(g.grupo) || SO_COM_INQUILINO.has(g.grupo) ? { ...g, campos: g.campos.map((c) => ({ ...c, se: (v) => cabe(g.grupo, v) && (!c.se || c.se(v)) })) } : g,
);

const DESCRICAO_SEM_INQUILINO: Record<string, string> = {
  Imóvel: "Qual imóvel e o que a Sarto faz nele. Ele fica na aba Administração até ser alugado.",
  "Aluguel e encargos": "O aluguel que o proprietário pretende e o que o imóvel custa por mês.",
};
/**
 * As seções como aparecem neste contrato. jaAlugado: o contrato salvo tem inquilino ou cobrança, então não volta
 * para "ainda sem inquilino"; quem sai passa pela aba Saída, e o histórico dele fica.
 */
export const gruposDe = (grupos: GrupoDef[], k: Pick<Contrato, "modalidade">, jaAlugado = false): GrupoDef[] =>
  grupos.map((g) => ({
    ...g,
    descricao: (semInquilino(k) && DESCRICAO_SEM_INQUILINO[g.grupo]) || g.descricao,
    campos: jaAlugado
      ? g.campos.map((c) => (c.k === "modalidade" ? { ...c, opcoes: (c.opcoes as { id: string; nome: string }[]).filter((o) => o.id !== "sem_inquilino") } : c))
      : g.campos,
  }));
