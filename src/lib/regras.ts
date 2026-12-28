import type { Dossie, Perfil, Regras } from "./tipos";

/**
 * Valores iniciais. Os que estão em A_CONFIRMAR ainda não foram passados pela
 * Sarto: são um ponto de partida editável em Configurações.
 */
export const REGRAS: Regras = {
  locacaoMinimo: 2500,
  taxaPadrao: 10,
  taxaReduzida: 8,
  taxaReduzidaAcima: 7000,
  taxaReduzidaImoveis: 3,
  multaPadrao: 10,
  jurosPadrao: 1,
  // a confirmar com a Sarto: até lá, multa e juros não entram na receita da locação
  parteSartoMulta: 0,
  // contrato de administração da Sarto: 1º aluguel inteiro, renovação de meio aluguel, 20% da rescisória
  taxaCaptacao: 100,
  taxaRenovacao: 50,
  parteSartoRescisoria: 20,
  rescisoriaPct: 20,
  repasseDiasUteis: 10,
  faturaDiasAntes: 10,
  // desligados até a Sarto ligar em Configurações: nada sai sozinho sem alguém decidir
  faturaAuto: false,
  taxaBancaria: 0,
  emailAuto: false,
  emailPassos: [10, 5, 1, 0, -1, -3],
  admMeses: 12,
  admAvisoDias: 30,
  comissaoVenda: 5,
  splitGestor: 10,
  splitImobiliaria: 10,
  primeiroCaptador: 35,
  primeiroSarto: 15,
  primeiroGestao: 25,
  primeiroAtendente: 25,
  saldosIniciais: {},
  prazoMinutaHoras: 48,
  prazoPixHoras: 24,
  prazoAnaliseHoras: 24,
  contratoParadoDias: 5,
  prazoTitularidadeDias: 30,
  garantiaAvisoDias: 30,
  // decisão da Sarto em 23/12/2026; a data da ação é escolhida em cada caso
  notificarDias: 15,
  videoPorDia: 3,
  videoDeslocamentoMin: 30,
  videoEntregaDias: 3,
  videoInicio: "08:30",
  videoFim: "18:00",
  fotosMin: { casa_rua: 20, condominio: 25, apartamento: 18, lote: 6, comercial: 12 },
  padraoPrecoMin: 0,
  padraoPrecoMax: 0,
  padraoBairros: "",
  padraoCidade: "Anápolis",
  diaFornecedores: 10,
  validadeCert: {},
  limiteCustos: 0,
  metaVgv: 0,
  metaCaptacoes: 0,
  metaLeads: 250,
  metaVisitas: 0,
  nfseRegime: "",
  nfseInscricaoMunicipal: "",
  nfseCodigoLocacao: "",
  nfseCodigoVenda: "",
  nfseAliquota: 0,
};

export const A_CONFIRMAR = new Set<keyof Regras>([
  "multaPadrao",
  "jurosPadrao",
  "parteSartoMulta",
  "garantiaAvisoDias",
  "comissaoVenda",
  "videoPorDia",
  "videoDeslocamentoMin",
  "videoEntregaDias",
  "videoInicio",
  "videoFim",
  "fotosMin",
  "limiteCustos",
  "metaVgv",
  "metaCaptacoes",
  "metaVisitas",
]);

export const PERFIS: Record<Perfil, { nome: string; area: string }> = {
  socios: { nome: "Pedro", area: "Sócios" },
  comercial: { nome: "Igor", area: "Comercial" },
  locacao: { nome: "Verônica", area: "Locação e ADM" },
  juridico: { nome: "Gabi", area: "Jurídico" },
  marketing: { nome: "Jales", area: "Marketing" },
  corretor: { nome: "Corretor", area: "Corretores" },
  administrativo: { nome: "Cris", area: "Administrativo e financeiro" },
};

export type Acao = "repasse" | "multa" | "comissao" | "pagamento" | "minuta" | "parecer" | "fotos" | "post" | "reajuste" | "regras";
const QUEM: Record<Acao, Perfil[]> = {
  repasse: ["locacao", "socios"],
  multa: ["locacao", "socios"],
  reajuste: ["locacao", "socios"],
  comissao: ["socios"],
  // Pedro, Cris e Verônica aprovam qualquer conta, sem limite de valor ou área
  pagamento: ["socios", "administrativo", "locacao"],
  minuta: ["juridico"],
  parecer: ["juridico"],
  fotos: ["comercial", "socios"],
  post: ["marketing", "socios"],
  regras: ["socios", "locacao", "comercial"],
};
export const pode = (p: Perfil, a: Acao) => QUEM[a].includes(p);
/**
 * Provisório, a pedido do dono (28/12/2026): o jurídico ainda não tem conta, então quem abre o card da locação registra
 * o parecer que recebeu dele, com o próprio nome e a hora. Venda e minuta seguem só com o jurídico. Quando a conta
 * existir, volte a `pode(p, "parecer")` e trave também no servidor: issue 172.
 */
export const podeParecer = (p: Perfil, origem: Dossie["origem"]) => origem === "locacao" || pode(p, "parecer");
export const quemPode = (a: Acao) => QUEM[a].map((p) => PERFIS[p].nome).join(" ou ");
