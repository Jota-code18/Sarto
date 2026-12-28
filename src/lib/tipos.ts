import type { Dia } from "./datas";
import type { Campo } from "./qualidade";

export type Perfil = "socios" | "comercial" | "locacao" | "juridico" | "marketing" | "corretor" | "administrativo";

/** Marca de quem fez e quando. Todo processo precisa disso visível. */
export interface Feito {
  em: string;
  por: string;
}
export type Checklist = Record<string, Feito | undefined>;
/** A escolha do que este contrato ou dossiê precisa. Vazia: é novo e ninguém concluiu. Ausente: é de antes da escolha existir. */
interface Selecao {
  feita?: Feito;
}
/** Um documento só deste contrato, fora da lista padrão */
export interface DocExtra {
  id: string;
  nome: string;
  dono: "proprietario" | "imovel" | "inquilino" | "fiador" | "contrato";
}
/** O que sai da lista fica em docsDispensados; aqui fica o que entra além da regra */
export interface SelecaoDocs extends Selecao {
  /** itens "se aplicável" que este contrato pede */
  pedidos?: string[];
  extras?: DocExtra[];
}
/** Um arquivo guardado. A chave aponta para o bucket (ou o navegador, sem banco). */
export interface Arquivo extends Feito {
  chave: string;
  nome: string;
}
/** Documento anexado a um item ou campo: o primeiro arquivo, os outros em mais e uma observação */
export interface Anexo extends Arquivo {
  /** os outros arquivos do mesmo item (laudo em partes, várias fotos) */
  mais?: Arquivo[];
  /** observação sobre o que foi anexado, como a do laudo de vistoria */
  obs?: string;
}
export type Anexos = Record<string, Anexo | undefined>;

export interface Corretor {
  id: string;
  nome: string;
  tel: string;
  email: string;
  creci: string;
  nascimento?: Dia;
  /** id do corretor no JetImob: os imóveis dele vêm de lá */
  jetimobId?: string;
  /** % do corretor na comissão, quando foge da regra */
  comissao?: number;
  gestor?: string;
  /** Instagram e outras redes */
  redes?: string;
  entrada: Dia;
  saida?: Dia;
  status: "entrando" | "ativo" | "inativo";
  checklist: Checklist;
  obs: string;
}

/** Todos os envolvidos com a Sarto (issue #62). Corretores têm cadastro próprio, com o checklist. */
export type TipoPessoa = "interno" | "fornecedor" | "comprador" | "cliente" | "inquilino" | "proprietario";
export interface PessoaSarto {
  id: string;
  nome: string;
  tipos: TipoPessoa[];
  /** função na Sarto ou o que fornece */
  funcao: string;
  doc: string;
  email: string;
  tel: string;
  nascimento?: Dia;
  endereco: string;
  obs: string;
  criadoEm: Dia;
}
/** CPF, endereço, dados bancários e documentos de uma pessoa ou corretor: só quem vê financeiro e RH */
export interface Ficha {
  /** o mesmo id da pessoa ou do corretor */
  id: string;
  cpf: string;
  endereco: string;
  banco: string;
  agencia: string;
  conta: string;
  pix: string;
  titular: string;
  anexos: Anexos;
}

export type LeadStatus = "novo" | "atendimento" | "visita" | "proposta" | "ganho" | "perdido";
export interface Lead {
  id: string;
  nome: string;
  tel: string;
  email: string;
  canal: string;
  interesse: "comprar" | "alugar" | "vender" | "investir";
  tipoImovel: string;
  bairros: string;
  min: number;
  max: number;
  imovelCod: string;
  corretorId: string;
  status: LeadStatus;
  obs: string;
  criadoEm: Dia;
  atualizadoEm: Dia;
  noJetimob: boolean;
}

export type TipoImovel = "casa_rua" | "condominio" | "apartamento" | "lote" | "comercial";
export interface Captacao {
  id: string;
  codigo: string;
  tipo: TipoImovel;
  finalidade: "venda" | "locacao";
  titulo: string;
  proprietario: Pessoa;
  cep: string;
  endereco: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  condominioNome: string;
  valor: number;
  valorCondominio: number;
  iptu: number;
  area: number;
  terreno: number;
  quartos: number;
  suites: number;
  banheiros: number;
  vagas: number;
  matricula: string;
  descricao: string;
  diferenciais: string;
  exclusividade: "" | "sim" | "nao";
  etapa: string;
  checklist: Checklist;
  fotos: string[];
  fotosAprovadas?: Feito;
  anexos?: Anexos;
  corretorId: string;
  origem: string;
  /** anúncio da varredura de onde a captação saiu */
  anuncioUrl?: string;
  criadoEm: Dia;
  /** finalizada na última coluna do quadro: sai do quadro e fica só no registro */
  finalizada?: Feito;
}

export interface Anuncio {
  id: string;
  portal: string;
  url: string;
  titulo: string;
  tipo: string;
  bairro: string;
  cidade: string;
  preco: number;
  precoAnterior: number;
  area: number;
  quartos: number;
  anunciante: string;
  /** código do imóvel na imobiliária que anuncia */
  codAnunciante: string;
  particular: boolean;
  /** só quando o anúncio publica */
  telefone?: string;
  foto?: string;
  /** empreendimento que o anúncio cita, achado mesmo com erro de escrita */
  empreendimento?: string;
  /** quem anuncia, no portal: junta os anúncios da mesma pessoa */
  idAnunciante?: string;
  /** o número veio de outro anúncio da mesma pessoa */
  telefoneDeOutro?: boolean;
  negocio?: "venda" | "aluguel";
  publicadoEm?: Dia;
  primeiraVez: Dia;
  /** a varredura (rodada da Apify) que trouxe o anúncio pela primeira vez */
  rodada?: string;
  vistoEm: Dia;
  /** não veio na última varredura que trouxe o portal inteiro */
  saiuEm?: Dia;
  status: "abordar" | "contatado" | "captado" | "descartado";
  obs: string;
}

/** Nota ou alerta de um anúncio, sempre vindo do Canal Pro ou do Jetimob */
export interface NotaPortal {
  id: string;
  cod: string;
  portal: string;
  nota: number | null;
  anterior?: number;
  motivo: string;
  /** o que o Canal Pro marca como faltando (Campo de qualidade.ts) */
  faltando?: Campo[];
  /** Ótima, Muito Boa, Boa... como o Canal Pro classifica */
  classe?: string;
  em: Dia;
}

/** O que o contrato diz da pessoa além do nome e do CPF. Empresa usa só o endereço, o da sede */
export interface Qualificacao {
  /** com o órgão emissor, como sai no contrato */
  rg?: string;
  nacionalidade?: string;
  estadoCivil?: string;
  profissao?: string;
  /** rua, número, bairro, cidade, UF e CEP */
  endereco?: string;
}
export interface Pessoa extends Qualificacao {
  nome: string;
  doc: string;
  /** o principal: recebe os avisos e o pedido de assinatura. Telefone de fora do Brasil começa com + */
  tel: string;
  email: string;
  /** telefones e e-mails além do principal */
  outrosTels?: string[];
  outrosEmails?: string[];
}
export type TipoChavePix = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";
/** Para onde vai o dinheiro de quem recebe o repasse: a conta no banco, a chave Pix ou as duas */
export interface ContaPagamento {
  id: string;
  tipo: "corrente" | "poupanca" | "pagamento";
  /** código do banco, ou "outro" com o nome em bancoNome */
  banco: string;
  bancoNome?: string;
  /** só a Caixa usa */
  operacao?: string;
  agencia: string;
  agenciaDv?: string;
  conta: string;
  contaDv?: string;
  pixTipo: TipoChavePix | "";
  pix: string;
  obs?: string;
  /** fica guardada e não recebe */
  inativa?: boolean;
}
/** Dono do imóvel: para onde vai o repasse e, quando mora fora ou outra pessoa assina por ele, o procurador */
export interface Proprietario extends Pessoa {
  /** a primeira ativa recebe o repasse */
  contas?: ContaPagamento[];
  /** cadastro de antes das contas: só as chaves. Quem lê é contasDe, em src/lib/contasPagamento.ts */
  pix?: string;
  outrosPix?: string[];
  /** marcado: o procurador assina o contrato e a vistoria pelo proprietário */
  temProcurador?: boolean;
  procurador?: Pessoa;
}
/** Outro dono do mesmo imóvel: assina junto e, com a parte dele em %, recebe a sua fatia do repasse */
export interface Coproprietario extends Pessoa {
  id: string;
  /** vazia: recebe pela conta do proprietário */
  contas?: ContaPagamento[];
  /** cadastro de antes das contas */
  pix?: string;
  /** % do repasse; vazio: o repasse inteiro vai para o proprietário principal */
  parte?: number;
  /** recebe uma parte do repasse, mas não é dono: não assina nem entra na DIMOB */
  soRecebe?: boolean;
}
/** Quem aluga ou garante junto: assina e responde pela dívida. A cobrança continua com o principal */
export interface OutraParte extends Pessoa {
  id: string;
}
/** Quem mora no imóvel com o inquilino, autorizado no contrato: não assina e não responde pelo aluguel */
export interface Ocupante {
  id: string;
  nome: string;
  doc: string;
  tel?: string;
  nascimento?: Dia;
  /** cônjuge, filho, mãe, funcionário… */
  vinculo?: string;
}
export type Finalidade = "residencial" | "comercial";
/** Sem mobília, semimobiliado (planejados ou alguns móveis) ou 100% mobiliado */
export type Mobilia = "sem" | "semi" | "total";
/** Garantia locatícia: o mercado usa várias, e "outra" cobre o que não está na lista */
export type TipoGarantia = "fiador" | "seguro_fianca" | "fianca_empresa" | "caucao" | "titulo" | "sem" | "outra";
/** Vencido: paga o mês usado. Antecipado: paga o mês que vai usar (o 1º aluguel sai na assinatura). */
type ModoPagamento = "vencido" | "antecipado";
/** Separados: o inquilino paga condomínio e IPTU direto. No boleto: somam ao aluguel. Inclusos: o aluguel já cobre, e a Sarto paga e desconta do repasse. */
export type ModoEncargos = "separados" | "no_boleto" | "inclusos";

export type PrazoAdministracao = "determinado" | "indeterminado";
/** Contrato de administração com o proprietário (adesão e procuração) */
interface Administracao {
  inicio?: Dia;
  /** vazio é com prazo; indeterminado vale até alguém avisar que quer encerrar: não vence nem renova */
  prazo?: PrazoAdministracao;
  /** vigência em meses; o comum é 12 */
  meses?: number;
  renovaAuto?: boolean;
  /** aviso para não renovar, em dias */
  avisoDias?: number;
  /** imóvel que veio de outra administradora: entra por aditivo */
  anterior?: string;
}

/** Renovação assinada: novo prazo e novo valor */
export interface Renovacao {
  /** início do novo período */
  em: Dia;
  fim: Dia;
  aluguel: number;
  feito?: Feito;
}

export interface Contrato {
  id: string;
  codigo: string;
  imovel: string;
  endereco: string;
  bairro: string;
  /** número da matrícula e o cartório de registro do imóvel */
  matricula?: string;
  cartorio?: string;
  finalidade?: Finalidade;
  proprietario: Proprietario;
  coproprietarios?: Coproprietario[];
  /** o principal: é com ele a cobrança, o boleto, os avisos e a DIMOB */
  inquilino: Pessoa;
  outrosInquilinos?: OutraParte[];
  ocupantes?: Ocupante[];
  /** o que entra na fatura além do aluguel e dos encargos: único, recorrente ou parcelado */
  lancamentos?: LancamentoContrato[];
  /** o inquilino empresa retém o IR do aluguel: as faturas novas já saem com o valor sugerido */
  reteIr?: boolean;
  /** avisos por e-mail deste contrato, em dias até o vencimento; ausente: a régua de Configurações; vazio: nenhum */
  regua?: number[];
  /** última vez que o destino do repasse mudou; o servidor escreve, para a tela avisar antes de pagar */
  pixMudou?: Feito;
  aluguel: number;
  condominio: number;
  iptuMensal: number;
  encargosNoBoleto: boolean;
  diaVencimento: number;
  diaRepasse: number;
  inicio: Dia;
  fim: Dia;
  indice: "IGP-M" | "IPCA" | "INPC";
  ultimoReajuste: Dia;
  /** texto livre da garantia (detalhe do que o tipo não diz) */
  garantia: string;
  garantiaVence: Dia;
  garantiaTipo?: TipoGarantia;
  /** valor da caução, do título ou da cobertura */
  garantiaValor?: number;
  /** seguradora, empresa de fiança ou banco do título */
  garantiaEmpresa?: string;
  /** número da apólice, da proposta ou do título */
  garantiaApolice?: string;
  /** limite de cobertura do seguro fiança */
  garantiaLimite?: number;
  fiador?: Pessoa;
  outrosFiadores?: OutraParte[];
  seguroVence: Dia;
  imoveisDoDono: number;
  multaPct: number;
  jurosMes: number;
  /** sem valor, valem as regras de Configurações */
  taxaAdmPct?: number;
  taxaCaptacaoPct?: number;
  taxaRenovacaoPct?: number;
  pagamento?: ModoPagamento;
  /** ausente: lê encargosNoBoleto, dos contratos antigos */
  encargos?: ModoEncargos;
  codigos?: CodigosImovel;
  /** o imóvel tem (ou não tem) esta conta; ausente: condomínio só quando há valor ou administradora */
  contas?: Partial<Record<ContaTipo, boolean>>;
  /** dia fixo do mês ou N dias úteis depois de o aluguel cair */
  repasseModo?: "dia_fixo" | "dias_uteis";
  repasseDiasUteis?: number;
  adm?: Administracao;
  /** multa rescisória: % dos aluguéis que faltam ou N aluguéis proporcionais ao tempo que falta */
  rescisoriaModo?: "pct_restante" | "alugueis";
  rescisoriaValor?: number;
  /** contrato atípico: aluguéis (pelo nº, o 1º é a primeira cobrança) sem aluguel; os encargos continuam */
  carencia?: number[];
  /** aluguel escalonado: cada valor vale a partir do aluguel nº aPartirDoMes */
  faixas?: FaixaAluguel[];
  /** sem reajuste antes desta data; dali em diante, anual pelo índice */
  primeiroReajuste?: Dia;
  /** índice que entra se o do contrato deixar de existir */
  indiceSubstituto?: "IGP-M" | "IPCA" | "INPC";
  /** aviso prévio do inquilino para sair, em dias, e a multa em aluguéis de quem sai sem avisar */
  avisoPrevioDias?: number;
  multaSemAviso?: number;
  mobilia?: Mobilia;
  /** antigo, antes da escolha de mobília: lido por mobiliaDe */
  mobiliado?: boolean;
  moveis?: string;
  /** o que o proprietário pede: animais, obras, uso do imóvel */
  regrasDono?: string;
  renovacoes?: Renovacao[];
  /** documentos do checklist que não se aplicam a este contrato */
  docsDispensados?: Checklist;
  docsSelecao?: SelecaoDocs;
  status: "ativo" | "encerrando" | "encerrado";
  /**
   * Ausente ou "administracao": locação que a Sarto administra. "sem_inquilino": a Sarto administra o imóvel, mas
   * ainda não há locação. "intermediacao": a Sarto fez a locação e o proprietário cuida do resto (sem cobrança nem repasse).
   */
  modalidade?: "administracao" | "sem_inquilino" | "intermediacao";
  /** honorários da intermediação, cobrados uma vez */
  honorarios?: number;
  /** entra no relatório da DIMOB; ausente: sim na administração, não na intermediação */
  dimob?: boolean;
  /** endereço completo para a DIMOB */
  cep?: string;
  cidade?: string;
  uf?: string;
  rural?: boolean;
  checklist: Checklist;
  saida: Checklist;
  anexos?: Anexos;
  anexosSaida?: Anexos;
  obs: string;
}

export interface FaixaAluguel {
  aPartirDoMes: number;
  aluguel: number;
}

/** Os três lados da fatura: quem paga, quem recebe e a Sarto */
export type LadoFatura = "locatario" | "locador" | "intermediador";
/** Um lançamento na fatura: sai de um lado (débito) e entra em outro (crédito) */
export interface LancamentoFatura {
  id: string;
  /** o lançamento do contrato que gerou esta linha */
  regraId?: string;
  categoria: string;
  debito: LadoFatura;
  credito: LadoFatura;
  valor: number;
  taxaAdm?: boolean;
  dimob?: boolean;
  /** "3 de 10" */
  parcela?: string;
  descricao?: string;
}
/** Lançamento combinado no contrato: vira uma linha na fatura de cada mês em que vale */
export interface LancamentoContrato {
  id: string;
  categoria: string;
  debito: LadoFatura;
  credito: LadoFatura;
  /** R$ ou, com emPct, % do aluguel do mês. No parcelado, o valor de cada parcela */
  valor: number;
  emPct?: boolean;
  tipo: "unico" | "recorrente" | "parcelado";
  /** primeiro mês, "2027-01" */
  comp: string;
  /** recorrente: último mês; vazio vai até o fim do contrato */
  ate?: string;
  parcelas?: number;
  /** parcelado que já começou em outro sistema: a primeira parcela daqui (3 de 10) */
  parcela?: number;
  taxaAdm?: boolean;
  dimob?: boolean;
  descricao?: string;
  /** cancelado: não entra mais deste mês em diante; o que já foi pago continua */
  canceladoDe?: string;
  criado?: Feito;
}

export interface Cobranca {
  id: string;
  contratoId: string;
  comp: string;
  vencimento: Dia;
  aluguel: number;
  encargos: number;
  extra: number;
  extraMotivo: string;
  /** lançamentos do contrato que valem neste mês, copiados quando a fatura nasce */
  lancamentos?: LancamentoFatura[];
  /** IR que o inquilino empresa retém: paga a menos, e sai do repasse */
  irrf?: number;
  /** fatura cancelada não é cobrada nem gerada de novo; dá para reativar */
  cancelada?: Feito & { motivo: string };
  pagoEm?: Dia;
  valorPago?: number;
  avisos: { em: string; tipo: string }[];
}

export type ContaTipo = "iptu" | "condominio" | "agua" | "energia";
/** A conta de um mês por inteiro: quanto, quando vence, a linha para pagar e os arquivos */
export interface ContaDetalhe {
  valor?: number;
  vencimento?: Dia;
  /** linha digitável, só os números (47 do boleto, 48 da conta de consumo ou imposto) */
  linha?: string;
  pagoEm?: Dia;
  /** parte do condomínio que é do proprietário: obra, fundo de reserva, taxa extra */
  doDono?: number;
  /** IPTU em cota única: vale para o ano todo */
  anual?: boolean;
  boleto?: Anexo;
  comprovante?: Anexo;
}
export interface ContaInquilino {
  id: string;
  contratoId: string;
  comp: string;
  itens: Partial<Record<ContaTipo, "ok" | "pendente" | "atrasada">>;
  pedidoEm?: string;
  detalhes?: Partial<Record<ContaTipo, ContaDetalhe>>;
}
/** Com o que se acha a conta do imóvel no site de cada empresa */
export interface CodigosImovel {
  /** nº da conta na Saneago */
  agua?: string;
  /** unidade consumidora na Equatorial */
  energia?: string;
  /** inscrição do imóvel na Prefeitura */
  iptu?: string;
  administradora?: string;
  administradoraSite?: string;
  administradoraContato?: string;
}

export interface Repasse {
  id: string;
  contratoId: string;
  comp: string;
  bruto: number;
  taxaPct: number;
  taxa: number;
  descontos: number;
  descontoMotivo: string;
  liquido: number;
  previsto: Dia;
  status: "calculado" | "aprovado" | "pago";
  aprovado?: Feito;
  pagoEm?: Dia;
  /** de onde vem a taxa: administração, 1º aluguel (captação) ou renovação */
  tipoTaxa?: "adm" | "captacao" | "renovacao";
  /** condomínio e IPTU inclusos no aluguel, pagos pela Sarto e tirados do repasse */
  encargos?: number;
  /** multa rescisória recebida: a parte do proprietário entra no bruto, a da Sarto fica aqui */
  rescisoriaSarto?: number;
  /** saldo dos lançamentos da fatura para o proprietário: soma (positivo) ou tira (negativo) */
  lancamentos?: number;
  /** a parte desse saldo que entra na DIMOB */
  lancamentosDimob?: number;
  /** IR que o inquilino empresa reteve */
  irrf?: number;
  /** tarifa do banco descontada do repasse */
  taxaBancaria?: number;
  /** mais de uma pessoa recebe: quanto vai para cada uma, na chave que valia na hora do cálculo */
  partes?: ParteRepasse[];
  /** dia combinado para transferir, já aprovado; o painel avisa no dia */
  programado?: Feito & { para: Dia };
}
export interface ParteRepasse {
  /** "principal" ou o id do coproprietário */
  id: string;
  nome: string;
  pix: string;
  /** a conta no banco por extenso, quando há */
  conta?: string;
  valor: number;
}

/** Boleto registrado no Sicoob para uma fatura. Só o servidor grava. */
export interface Boleto {
  id: string;
  cobrancaId: string;
  contratoId: string;
  comp: string;
  ambiente: "producao" | "teste";
  situacao: "enviando" | "aberto" | "pago" | "baixado" | "recusado";
  /** o que o boleto cobra; em atraso, já com a multa e os juros até a emissão */
  valor: number;
  /** o total da fatura quando ele saiu: se ela mudar, o boleto está desatualizado */
  valorFatura: number;
  vencimento: Dia;
  /** o banco soma depois do vencimento */
  multaPct: number;
  jurosMes: number;
  nossoNumero?: string;
  linha?: string;
  /** Pix copia e cola do mesmo boleto */
  pix?: string;
  valorPago?: number;
  pagoEm?: Dia;
  erro?: string;
  em: string;
  por: string;
  /** o que aconteceu com ele, do mais antigo ao mais novo */
  historico: { em: string; texto: string }[];
}

export type SituacaoEmail = "na_fila" | "enviado" | "entregue" | "lido" | "devolvido" | "falhou" | "spam";
/** E-mail mandado pelo painel. Só o servidor grava; a situação vem do provedor de envio. */
export interface EmailEnviado {
  id: string;
  tipo: "aviso" | "repasse";
  /** aviso da régua: dias até o vencimento (10, 5, 1, 0, -1, -3); envio à mão não tem */
  passo?: number;
  contratoId: string;
  cobrancaId?: string;
  repasseId?: string;
  para: string[];
  assunto: string;
  situacao: SituacaoEmail;
  /** id no provedor */
  provedorId?: string;
  motivo?: string;
  em: string;
  por: string;
  eventos: { em: string; situacao: SituacaoEmail }[];
}

export interface FunilLocacao {
  id: string;
  imovel: string;
  bairro: string;
  proprietario: Pessoa;
  interessado: Pessoa;
  aluguel: number;
  etapa: string;
  checklist: Checklist;
  desde: Dia;
  obs: string;
  criadoEm: Dia;
  /** captação concluída: o imóvel está no ar esperando proposta */
  noAr?: Feito;
  /** código do imóvel no site e no JetImob: quando aparece entre os publicados, o card sai do quadro */
  codigo?: string;
  /** anúncio da varredura de onde o card saiu */
  anuncioUrl?: string;
}

/** Parecer do jurídico sobre a documentação; recusa traz o que precisa ser feito */
export interface Parecer extends Feito {
  aceita: boolean;
  obs: string;
}
/** Card do funil de contrato de locação: da proposta fechada à entrega das chaves */
/** O que o card do funil de contrato faz: locação nova ou mudança num contrato que já existe */
/** "intermediacao": locação nova em que a Sarto só faz o contrato; o proprietário cuida da cobrança e do repasse */
export type Operacao = "nova" | "intermediacao" | "renovacao" | "aditivo" | "distrato" | "cancelamento";

/** O que a equipe combinou para uma etapa: quem cuida e até quando. Ausente: vale o padrão da etapa. */
export interface EtapaCombinada {
  responsaveis?: Perfil[];
  prazo?: Dia;
}

export interface ContratacaoLocacao {
  id: string;
  /** ausente: locação nova */
  operacao?: Operacao;
  /** contrato que a renovação, o aditivo ou o distrato muda */
  contratoId?: string;
  imovel: string;
  bairro: string;
  /** código do imóvel no JetImob */
  codigo: string;
  proprietario: Proprietario;
  coproprietarios?: Coproprietario[];
  inquilino: Pessoa;
  outrosInquilinos?: OutraParte[];
  ocupantes?: Ocupante[];
  aluguel: number;
  garantia: string;
  coluna: string;
  /** quando o card entrou na coluna, para o prazo de 24h */
  entrouEm: string;
  /** responsáveis e prazo por etapa do checklist */
  etapas?: Record<string, EtapaCombinada>;
  checklist: Checklist;
  /** pasta do Drive com a documentação, só https */
  drive: string;
  driveEm?: Feito;
  pareceres: Parecer[];
  corretorId?: string;
  /** captação de onde veio o imóvel */
  captacaoId?: string;
  /** ficha-resumo que vai ao jurídico; tudo opcional, o card antigo segue valendo */
  ficha?: FichaLocacao;
  /** documentos que não se aplicam a este card */
  docsDispensados?: Checklist;
  docsSelecao?: SelecaoDocs;
  obs: string;
  criadoEm: Dia;
}

/** Ficha-resumo da locação: o que o jurídico precisa para redigir o contrato */
interface FichaLocacao {
  garantiaTipo?: TipoGarantia;
  garantiaValor?: number;
  garantiaEmpresa?: string;
  fiador?: Pessoa;
  outrosFiadores?: OutraParte[];
  inicio?: Dia;
  meses?: number;
  diaVencimento?: number;
  pagamento?: ModoPagamento;
  condominio?: number;
  iptuMensal?: number;
  encargos?: ModoEncargos;
  finalidade?: Finalidade;
  ocupantes?: string;
  animais?: string;
  mobilia?: Mobilia;
  mobiliado?: boolean;
  moveis?: string;
  /** o que o proprietário pede: animais, obras, uso do imóvel */
  regrasDono?: string;
  avisoPrevioDias?: number;
  rescisoriaModo?: "pct_restante" | "alugueis";
  rescisoriaValor?: number;
  /** contrato atípico: as condições especiais vão para o contrato ao ativar */
  indice?: "IGP-M" | "IPCA" | "INPC";
  carencia?: number[];
  faixas?: FaixaAluguel[];
  primeiroReajuste?: Dia;
  indiceSubstituto?: "IGP-M" | "IPCA" | "INPC";
  multaSemAviso?: number;
  /** pintura e limpeza na devolução, como o contrato pedir */
  entrega?: string;
  clausulas?: string;
  /** honorários da intermediação, pagos pelo proprietário */
  honorarios?: number;
  /** fora da DIMOB: só quando a Sarto não recebe os aluguéis (a intermediação já fica fora) */
  semDimob?: boolean;
  /** prazo do contrato de administração; vai para o contrato ao ativar */
  admPrazo?: PrazoAdministracao;
  cep?: string;
  /** cadastro do imóvel na Prefeitura; ao ativar, vai para os códigos do contrato (codigos.iptu) */
  inscricaoMunicipal?: string;
  matricula?: string;
  cartorio?: string;
  /** renovação: novo fim e novo valor */
  novoFim?: Dia;
  novoAluguel?: number;
  /** distrato e cancelamento: data de saída combinada */
  saidaEm?: Dia;
  /** quando foi ao jurídico */
  enviada?: Feito;
}

/**
 * Documento guardado no painel, ligado a quem ele pertence: pessoas (pela chave de CPF/CNPJ ou
 * nome), imóvel, contrato e card do funil. O mesmo RG serve a todos os contratos da pessoa.
 */
export interface Documento {
  id: string;
  /** tipo do catálogo (src/lib/documentos.ts) ou "outro" */
  tipo: string;
  nome: string;
  arquivo: Anexo;
  pessoas: string[];
  /** de quem é no contrato: o dono do item em src/lib/documentos.ts, como proprietario, inquilino ou imovel */
  papel?: string;
  imovel?: string;
  contratoId?: string;
  contratacaoId?: string;
  /** comprovante de residência, certidão, apólice: depois disso pede outro */
  validade?: Dia;
  /** aceito mesmo com uma pendência, que continua à vista até alguém resolver */
  ressalva?: Ressalva;
  obs?: string;
  criadoEm: Dia;
}
/** Por que o documento foi aceito com pendência, quem aceitou e quando */
export interface Ressalva extends Feito {
  motivo: string;
}

/** Quem assina no ClickSign e por onde recebe o pedido */
export type PapelAssinante =
  "proprietario" | "coproprietario" | "procurador" | "inquilino" | "fiador" | "proponente" | "incorporadora" | "testemunha" | "sarto" | "vistoriador" | "outro";
export type CanalAssinatura = "email" | "whatsapp";
/**
 * Um envio ao ClickSign (issue #81): um envelope com um PDF do card. Só o servidor grava: a rota
 * de envio cria, e o webhook (ou o "Conferir agora") marca assinado, cancelado ou recusado.
 */
/**
 * Nota fiscal de serviço emitida pela Sefin Nacional para uma receita. Só o servidor grava, depois de
 * a Sefin responder; o id é o da receita, então cada receita tem uma nota só.
 */
export interface NotaFiscal {
  id: string;
  contaId: string;
  ambiente: "producao" | "teste";
  numero: number;
  idDps: string;
  situacao: "autorizada" | "recusada" | "enviando";
  chave?: string;
  valor: number;
  tomador: string;
  /** ISS retido pelo tomador, com a alíquota usada (%) */
  issRetido?: boolean;
  aliquota?: number;
  erros?: string[];
  em: string;
  por: string;
}

export interface Assinatura {
  /** o id do envelope no ClickSign */
  id: string;
  documentoId: string;
  /** o card da locação; vazio no contrato de reserva */
  contratacaoId: string;
  /** a reserva do lançamento, no contrato de reserva */
  reservaId?: string;
  /** o caso de despejo, no acordo */
  despejoId?: string;
  doc: "contrato" | "vistoria" | "reserva" | "acordo";
  /** o PDF enviado, do bucket do painel; o contrato de reserva e o acordo são montados na hora do envio e não têm chave */
  arquivo: { chave: string; nome: string };
  assinantes: { nome: string; papel: PapelAssinante; canal: CanalAssinatura }[];
  status: "enviado" | "assinado" | "cancelado";
  enviado: Feito;
  concluido?: Feito;
  /** o PDF assinado, guardado em documentos */
  documentoAssinado?: string;
  /** o PDF assinado do contrato de reserva ou do acordo, na pasta da coleção dele */
  assinado?: Anexo;
  /** o pedido saiu, mas o aviso aos assinantes não: reenviar pelo ClickSign */
  semAviso?: boolean;
}

export interface Chamado {
  id: string;
  contratoId: string;
  titulo: string;
  descricao: string;
  quemPaga: "proprietario" | "inquilino" | "a definir";
  custo: number;
  status: "aberto" | "orcamento" | "aprovado" | "concluido";
  abertoEm: Dia;
}

export interface MultaProposta {
  id: string;
  contratoId: string;
  motivo: string;
  clausula: string;
  valor: number;
  status: "proposta" | "aprovada" | "recusada";
  criadaEm: Dia;
  decisao?: Feito;
}

export interface Participante {
  nome: string;
  papel: string;
  pct: number;
}
/** Situação de uma unidade de lançamento: a do site da incorporadora ou a marcada à mão */
export type SituacaoUnidade = "livre" | "reservada" | "vendida" | "indisponivel";
/** Um grupo de preços da tabela de vendas: "Sem vaga", "Com vaga"... A 1ª coluna é o preço total. */
export interface BlocoPreco {
  nome: string;
  vaga: boolean;
  colunas: string[];
}
export interface UnidadeVenda {
  /** número da unidade, como a incorporadora escreve ("101", "2301") */
  n: string;
  pavimento: number;
  tipologia: string;
  area: number;
  varanda: number;
  vista: string;
  /** valores de cada bloco, na ordem das colunas do bloco */
  precos: number[][];
}
/** Tabela de vendas da incorporadora, como veio do arquivo. Trocar de versão é subir a nova. */
export interface TabelaVendas {
  versao: string;
  /** linha de título do arquivo: costuma dizer validade e índice de correção */
  titulo: string;
  arquivo: string;
  importadaEm: string;
  blocos: BlocoPreco[];
  unidades: UnidadeVenda[];
}
/** Um final do andar-tipo (01, 02...): toda unidade com esse final tem estes dados */
export interface PosicaoPlanta {
  final: string;
  tipologia: string;
  /** m² */
  area: number;
  varanda: number;
  vista: string;
}
/** Condição de pagamento da tabela; os números são % do preço, exceto quantidades e juros */
export interface CondicaoPlanta {
  nome: string;
  /** parcelado: entrada, mensais, balões e o resto na entrega; price: entrada e o resto em parcelas iguais com juros */
  tipo: "parcelado" | "price";
  entrada: number;
  /** quantidade de mensais (no price, de parcelas do financiamento) */
  mensais: number;
  mensaisPct: number;
  baloes: number;
  baloesPct: number;
  /** % ao mês, só no price */
  juros: number;
}
/** A tabela montada no painel, sem planilha: andares, finais, preço do m², vaga e condições */
export interface Planta {
  versao: string;
  de: number;
  ate: number;
  posicoes: PosicaoPlanta[];
  /** R$ por m² no primeiro andar */
  m2: number;
  /** quanto da varanda conta como área no preço (%) */
  varandaPct: number;
  /** cada andar acima soma este % ao preço do m² */
  porAndarPct: number;
  /** R$ da vaga; 0 é sem opção com vaga */
  vaga: number;
  condicoes: CondicaoPlanta[];
  /** preço sem vaga escrito à mão numa unidade; vale mais que o do m² */
  precos: Record<string, number>;
}
/** Quem assina o contrato de reserva por uma empresa */
export interface Signatario {
  nome: string;
  email: string;
  tel: string;
  cpf: string;
}
/** O que vale para o contrato de reserva de todas as unidades do lançamento */
interface ContratoLancamento {
  /** o modelo da incorporadora, em Minutas e modelos */
  modeloId?: string;
  /** o valor fixo que o cliente paga pela reserva, abatido da entrada */
  valorReserva?: number;
  incorporadora?: Partial<Signatario>;
  sarto?: Partial<Signatario>;
}
/** Comissão do lançamento: % sobre o preço da unidade e quanto dela é de cada um; o resto fica com a Sarto */
export interface RegraComissao {
  pct: number;
  corretor: number;
  gestor: number;
}
/** Descontos que a incorporadora dá a quem paga mais rápido, em % do preço de tabela; em branco, a condição não existe */
export interface DescontosLancamento {
  /** o preço inteiro à vista */
  vista?: number;
  /** o preço em poucas parcelas mensais */
  parcelas?: number;
  vezes?: number;
  semCorrecao?: boolean;
  /** uma parte do preço à vista e o resto na entrega */
  fluxo?: number;
  /** quanto do preço é pago à vista (%) */
  parte?: number;
}
/** Uma condição com desconto, como fica guardada na reserva no dia em que foi escolhida */
export interface DescontoReserva {
  /** "À vista", "Em 12 parcelas", "Fluxo de 35% à vista": é também o nome da opção */
  nome: string;
  tipo: "vista" | "parcelas" | "fluxo";
  /** % do preço de tabela */
  pct: number;
  vezes?: number;
  semCorrecao?: boolean;
  parte?: number;
}
/** Empreendimento em lançamento: tabela de vendas e de onde vem a situação das unidades */
export interface Empreendimento {
  id: string;
  nome: string;
  incorporadora: string;
  /** endereço https que o site da incorporadora usa para mostrar a situação ao vivo */
  fonteSituacao?: string;
  /** endereço https do tour da incorporadora (tour.json): de lá vêm a tabela nova, as vagas e as plantas */
  fonteTour?: string;
  totalVagas?: number;
  tabela?: TabelaVendas;
  descontos?: DescontosLancamento;
  /** quando a tabela foi montada no painel: o que a gera (sem planilha) */
  planta?: Planta;
  /** sem endereço da situação: o que o Igor marcou à mão; unidade fora daqui está livre */
  situacaoManual?: Record<string, SituacaoUnidade>;
  obs: string;
  criadoEm: Dia;
  /** prazo da incorporadora para registrar a incorporação; até lá, a reserva não vira promessa de compra */
  registroAte?: Dia;
  /** quando a incorporação foi registrada */
  registradoEm?: Dia;
  contrato?: ContratoLancamento;
  /** em branco, vale COMISSAO_PADRAO (src/lib/fin/comissao.ts) */
  comissao?: Partial<RegraComissao>;
}

/**
 * Reserva que a Sarto fez num lançamento: os dados do cliente, a unidade, a vaga e a opção de pagamento,
 * como na planilha de reservas. Os valores ficam guardados do jeito que estavam na tabela no dia: quem
 * reservou mantém o preço, mesmo que venha tabela nova.
 */
export interface ReservaLancamento {
  id: string;
  /** id do empreendimento */
  empreendimento: string;
  /** nº da unidade, como na tabela */
  unidade: string;
  cliente: string;
  /** só os dígitos */
  cpf: string;
  /** só os dígitos */
  telefone: string;
  email: string;
  profissao?: string;
  /** com o órgão emissor, como sai no contrato */
  rg?: string;
  nacionalidade?: string;
  estadoCivil?: string;
  /** rua, número, bairro, cidade, UF e CEP */
  endereco?: string;
  /** em quantas vezes o cliente paga a entrada, depois de abatido o valor da reserva */
  entradaVezes?: number;
  /** banco, agência e conta, ou Pix: para onde a incorporadora devolve o valor se o cliente desistir */
  conta?: string;
  /** nº da vaga; em branco, a reserva é sem vaga */
  vaga: string;
  /** a condição de pagamento escolhida, como "Opção 1" */
  opcao: string;
  /** quando a opção escolhida tem desconto; os valores guardados continuam os de tabela */
  desconto?: DescontoReserva;
  /** quem vendeu: recebe a parte do corretor na comissão */
  corretorId?: string;
  obs: string;
  criadoEm: Dia;
  /** versão da tabela de onde vieram os valores */
  versao: string;
  /** o bloco de preço usado, como "Com vaga (+ R$ 30.000)" */
  bloco: string;
  colunas: string[];
  valores: number[];
  /** início do bloqueio de 24 h, enquanto a incorporadora não confirma */
  bloqueioEm?: string;
  /** a incorporadora confirmou a reserva */
  confirmada?: Feito;
  /** dia em que o cliente assinou a promessa de compra e venda: a reserva virou venda */
  promessaEm?: Dia;
  /** quando a comissão entrou no financeiro. Só um lembrete para a tela: o que vale são os títulos no banco */
  comissaoEm?: string;
  /** na fila da unidade desde quando; sem isto, a reserva ocupa a unidade */
  filaEm?: string;
  /** a reserva caiu: fica no histórico e solta a unidade */
  encerrada?: Feito & { motivo: string };
  /** documentos do cliente e o comprovante, por item de DOCS_RESERVA; em `outros`, os avulsos; em `contrato`, o que foi assinado fora do painel */
  docs?: Anexos;
}

export interface Venda {
  id: string;
  imovel: string;
  imovelCod: string;
  vendedor: Pessoa;
  comprador: Pessoa;
  valor: number;
  comissaoPct: number;
  forma: "avista" | "financiado" | "permuta";
  financiado: number;
  banco: string;
  sinal: number;
  condicoes: string;
  corretorId: string;
  /** tipo da venda efetuada: vira a categoria da receita */
  tipoVenda?: string;
  /** grupo do checklist em que a venda está (o primeiro com item aberto); não é a coluna */
  etapa: number;
  /** coluna do quadro de pós-captação; sem ela, a coluna é a da etapa */
  coluna?: string;
  /** venda fechada na pós-captação: o card passou para o funil de contrato de venda */
  contrato?: Feito;
  /** coluna do funil de contrato de venda */
  colunaContrato?: string;
  /** quando o card entrou na coluna do funil de contrato, para o prazo de 24h */
  entrouEm?: string;
  /** pasta do Drive com a documentação, só https */
  drive?: string;
  driveEm?: Feito;
  pareceres?: Parecer[];
  /** finalizada na assinatura do contrato: sai do quadro e vai para Imóveis vendidos */
  finalizada?: Feito;
  desde: string;
  checklist: Checklist;
  anexos?: Anexos;
  assinadoEm?: string;
  pixEm?: string;
  participantes: Participante[];
  comissaoStatus: "calcular" | "enviada" | "aprovada" | "lancada";
  comissaoAprovada?: Feito;
  avisos: { em: string; para: string; texto: string }[];
  obs: string;
  criadaEm: Dia;
}

export interface Parte {
  id: string;
  papel: string;
  tipo: "PF" | "PJ" | "IMOVEL";
  nome: string;
  doc: string;
  nascimento: Dia;
  mae: string;
  matricula: string;
  inscricao: string;
}
export type ResultadoCert = "negativa" | "positiva" | "positiva_efeito_negativa" | "informativa";
export interface Certidao {
  id: string;
  parteId: string;
  tipo: string;
  status: "pendente" | "solicitada" | "emitida" | "dispensada";
  emitidaEm?: Dia;
  validade?: Dia;
  resultado?: ResultadoCert;
  numero?: string;
  arquivo?: string;
  arquivoNome?: string;
  alertas?: string[];
  conferida?: Feito;
  obs?: string;
}
export interface Dossie {
  id: string;
  titulo: string;
  origem: "venda" | "captacao" | "locacao" | "avulso";
  origemId?: string;
  partes: Parte[];
  certidoes: Certidao[];
  selecao?: Selecao;
  parecer: string;
  risco: "a_analisar" | "liberado" | "com_ressalva" | "travado";
  revisao?: Feito;
  criadoEm: Dia;
}

export type MotivoDespejo = "falta_pagamento" | "fim_prazo" | "garantia" | "infracao" | "outro";
export type DesfechoDespejo = "pagou" | "quitou_juizo" | "acordo" | "desocupou" | "desistiu";
export type MeioNotificacao = "ar" | "cartorio" | "email" | "whatsapp" | "maos";
/** Uma vez que a notificação foi mandada, com a prova */
export interface EnvioNotificacao {
  id: string;
  meio: MeioNotificacao;
  em: Dia;
  /** a prova de que chegou: o dia do AR, da certidão do cartório, da resposta do inquilino */
  recebidaEm?: Dia;
  /** código de rastreio, número no cartório, quem recebeu */
  obs: string;
  comprovante?: Anexo;
}
export interface ParcelaAcordo {
  id: string;
  em: Dia;
  valor: number;
  /** baixa feita à mão */
  pago?: { em: Dia; por: string };
}
/** O parcelamento da dívida do caso; regras em src/lib/acordo.ts */
export interface AcordoDespejo {
  /** o dia até quando a dívida foi calculada */
  calculadoEm: Dia;
  /** honorários e custas que entraram no acordo */
  extras: number;
  /** o que foi combinado; as parcelas saem daqui e podem ser acertadas uma a uma */
  plano: { valor: number; entrada: number; entradaEm: Dia; vezes: number; primeiraEm: Dia };
  parcelas: ParcelaAcordo[];
  /** o proprietário concordou com estas parcelas; mudou o combinado, pede de novo */
  dono?: Feito;
  donoComo?: string;
  /** assinado fora do painel */
  assinado?: Anexo;
}
/** Um caso de despejo de um contrato. A etapa e os prazos da lei saem das datas (src/lib/despejo.ts). */
export interface Despejo {
  id: string;
  contratoId: string;
  motivo: MotivoDespejo;
  abertoEm: Dia;
  advogado: string;
  notificadoEm?: Dia;
  /** até quando a notificação deu para responder ou pagar */
  respostaAte?: Dia;
  acordoEm?: Dia;
  /** dias que a notificação dá para pagar; vazio, vale o padrão */
  prazoDias?: number;
  envios?: EnvioNotificacao[];
  acordo?: AcordoDespejo;
  /** número do processo no padrão do CNJ */
  processo?: string;
  vara?: string;
  ajuizadaEm?: Dia;
  citadoEm?: Dia;
  /** o depósito veio a menos e o inquilino foi chamado a completar */
  complementoEm?: Dia;
  sentencaEm?: Dia;
  /** o inquilino recebeu a ordem de saída; vazio em diasSaida, vale o prazo da lei */
  intimadoSaidaEm?: Dia;
  diasSaida?: "" | "15" | "30";
  desocupadoEm?: Dia;
  /** o fiador avisou que não quer mais responder pelo contrato */
  fiadorSaiuEm?: Dia;
  /** soma as contas do imóvel em atraso (água, energia, condomínio, IPTU) ao débito */
  comContas?: boolean;
  custas: number;
  custasDe: "" | "sarto" | "proprietario";
  /** honorários sobre a dívida: 10% se o contrato não disser outro */
  honorariosPct: number;
  prazos: { id: string; nome: string; em: Dia }[];
  /** prazos cumpridos, da lei e os anotados, pelo id */
  cumpridos?: Record<string, Feito>;
  andamentos: { id: string; em: Dia; texto: string; por: string }[];
  fim?: { em: Dia; como: DesfechoDespejo };
  obs: string;
}

/** Os textos de um caso de despejo que passam pela Gabi */
export type TextoDespejo = "notificacao" | "acordo";
export interface Modelo {
  id: string;
  nome: string;
  grupo: string;
  corpo: string;
  /** chave no IndexedDB quando o modelo é um .docx da Gabi */
  docx?: string;
  docxNome?: string;
  validado?: Feito;
}
export interface Minuta {
  id: string;
  titulo: string;
  modeloId: string;
  vendaId?: string;
  contratoId?: string;
  /** a reserva do lançamento de onde o contrato saiu */
  reservaId?: string;
  /** o caso de despejo de onde o texto saiu, e qual dos dois textos é */
  despejoId?: string;
  despejoDoc?: TextoDespejo;
  /** o que a ficha da reserva ou o caso preencheu: se mudar, o texto precisa ser refeito */
  base?: Record<string, string>;
  campos: Record<string, string>;
  texto: string;
  status: "rascunho" | "em_revisao" | "ajustar" | "liberada";
  criadaEm: string;
  prazo: string;
  revisao?: Feito;
  notas: string;
}

/** Seção do financeiro: geral da Sarto ou locação (o dinheiro da locação fica no Asaas) */
export type Secao = "geral" | "locacao" | "vendas";
/** De quanto em quanto tempo a conta volta, como no Aloed */
export type Frequencia = "semanal" | "quinzenal" | "mensal" | "bimestral" | "trimestral" | "semestral" | "anual";
export type Repete = "unica" | Frequencia | "parcelada";
/** Conta fixa ou recorrente: cada vez é uma conta, ligada às outras pela série */
export interface Serie {
  /** id comum a todas as vezes: o da primeira */
  id: string;
  /** esta é a vez n */
  n: number;
  freq: Frequencia;
  /** quantas vezes ao todo; sem o campo, sem fim (as próximas vão sendo criadas) */
  de?: number;
  /** dia do vencimento nas frequências de mês: o 31 não vira 28 para sempre */
  dia?: number;
  /** o valor muda a cada vez (água, energia): as próximas ficam com o último valor, estimado */
  variavel?: boolean;
  /** a série terminou nesta vez: nada nasce depois dela */
  fim?: boolean;
}
/** Centro de custo: cada um pertence a uma seção do financeiro */
export interface CentroCusto {
  id: string;
  nome: string;
  secao: Secao;
}
/** Conta a pagar ou a receber (a coleção guarda as duas; o nome ficou do começo) */
export type DescontarDe = "proprietario" | "inquilino" | "comprador";
export interface ContaPagar {
  id: string;
  /** a quem paga ou de quem recebe; vazio quando não há (imposto, tarifa, salário) */
  fornecedor: string;
  categoria: string;
  valor: number;
  vencimento: Dia;
  recorrente: boolean;
  pagoEm?: Dia;
  /** sem o campo, a pagar */
  tipo?: "pagar" | "receber";
  /** sem o campo, geral */
  secao?: Secao;
  /** a pessoa do cadastro */
  pessoaId?: string;
  descricao?: string;
  /** de onde sai ou para onde entra: banco da Sarto, Asaas */
  contaBancaria?: string;
  /** o sim de Pedro, Cris ou Verônica, antes de pagar */
  aprovada?: Feito;
  quitadaPor?: Feito;
  /** boleto ou nota e comprovante */
  anexos?: Anexos;
  /** linha do extrato que confirmou o pagamento */
  conferidaCom?: string;
  /** PIX, boleto, transferência... */
  forma?: string;
  obs?: string;
  /** mês a que a conta pertence (AAAA-MM); sem o campo, o do vencimento */
  competencia?: string;
  /** nº da nota, do boleto ou do cheque */
  documento?: string;
  /** CPF ou CNPJ de quem paga ou recebe, opcional */
  doc?: string;
  centroCusto?: string;
  /** corretor da venda ou da locação (o atendente, no 1º aluguel) */
  corretorId?: string;
  /** corretor captador, no 1º aluguel da locação */
  captadorId?: string;
  /** venda de onde a conta nasceu ou a que se refere */
  vendaId?: string;
  /** contrato de locação a que a conta se refere */
  contratoId?: string;
  /** adiantamento pago ao corretor: é lembrado e pode ser descontado quando ele for pago */
  adiantamento?: boolean;
  /** conta em que o adiantamento foi descontado */
  descontadoEm?: string;
  /** conta a receber que gerou este repasse (comissão da venda, 1º aluguel) */
  repasseDe?: string;
  /** a receber: comissão de venda, entrada de venda, parcela em cheque... */
  formaReceber?: string;
  /** sem o campo, vale recorrente: mensal ou única */
  repete?: Repete;
  /** conta fixa ou recorrente: a vez n da série */
  serie?: Serie;
  /** valor ainda estimado (conta fixa que varia): vira o real quando a conta chega ou é paga */
  estimado?: boolean;
  /** parcela n de N; grupo é o id comum às parcelas */
  parcela?: { n: number; de: number; grupo: string };
  /** despesa paga pela Sarto por outra pessoa, a descontar dela depois (ex.: matrícula do imóvel, do proprietário) */
  descontar?: { de: DescontarDe; nome: string; feito?: Feito };
  /** acréscimos e desconto na baixa; total é o que saiu ou entrou */
  baixa?: { juros: number; multa: number; desconto: number; total: number };
}
export interface Lancamento {
  id: string;
  data: Dia;
  descricao: string;
  valor: number;
  categoria: string;
  origem: "manual" | "extrato" | "comissao" | "locacao";
  fitid?: string;
  /** linha do extrato: o texto como veio do banco. A descrição fica com o que a Sarto escreveu */
  banco?: string;
  /** sem o campo, geral */
  secao?: Secao;
  /** a conta que este lançamento paga ou recebe */
  contaId?: string;
  /** conta bancária: Inter, Sicoob, Asaas */
  conta?: string;
  centroCusto?: string;
  /** o outro lado de uma transferência entre contas */
  transferencia?: string;
}

export interface Post {
  id: string;
  data: Dia;
  tipo: "imovel" | "vendido" | "institucional" | "curiosidade" | "video";
  titulo: string;
  status: "ideia" | "producao" | "aprovacao" | "agendado" | "publicado";
  refId?: string;
  legenda: string;
  aprovado?: Feito;
}
export interface MetricaMkt {
  id: string;
  comp: string;
  seguidores: number;
  alcance: number;
  interacoes: number;
  investido: number;
  leadsPagos: number;
}

interface Evento {
  id: string;
  agenda: string;
  titulo: string;
  data: Dia;
  inicio: string;
  fim: string;
  local: string;
  quem: string;
  semanal?: boolean;
  entrega?: Dia;
  entregue?: boolean;
  obs: string;
}

export interface RotinaDia {
  id: string;
  data: Dia;
  turno: "abertura" | "fechamento";
  itens: Checklist;
}
export interface Estoque {
  id: string;
  item: string;
  qtd: number;
  minimo: number;
  unidade: string;
}
export interface Aniversario {
  id: string;
  nome: string;
  /** mm-dd */
  dia: string;
  tipo: "cliente" | "equipe";
  tel: string;
  contexto: string;
  enviadoAno?: number;
}
interface Registro {
  id: string;
  data: Dia;
  pessoa: string;
  bloco: string;
  atividade: string;
  categoria: string;
}
export interface Custo {
  id: string;
  comp: string;
  modulo: string;
  descricao: string;
  valor: number;
}
export interface Pendencia {
  id: string;
  area: string;
  quem: string;
  item: string;
  bloqueia: string;
  status: "pedir" | "pedido" | "recebido";
  nota: string;
}
interface Log {
  id: string;
  em: string;
  quem: string;
  area: string;
  texto: string;
}

export interface Regras {
  locacaoMinimo: number;
  taxaPadrao: number;
  taxaReduzida: number;
  taxaReduzidaAcima: number;
  taxaReduzidaImoveis: number;
  multaPadrao: number;
  jurosPadrao: number;
  /** parte da Sarto na multa e nos juros pagos pelo inquilino, em % */
  parteSartoMulta: number;
  /** 1º aluguel que fica com a Sarto, em % */
  taxaCaptacao: number;
  /** renovação do contrato, em % de um aluguel */
  taxaRenovacao: number;
  /** parte da Sarto na multa rescisória recebida, em % */
  parteSartoRescisoria: number;
  /** multa rescisória padrão: % dos aluguéis que faltam */
  rescisoriaPct: number;
  /** repasse em N dias úteis depois de o aluguel cair */
  repasseDiasUteis: number;
  /** a fatura fica pronta N dias antes do vencimento */
  faturaDiasAntes: number;
  /** o servidor gera a fatura sozinho no dia da previsão */
  faturaAuto: boolean;
  /** tarifa do banco tirada do repasse, em R$; zero: a Sarto paga */
  taxaBancaria: number;
  /** avisos do aluguel por e-mail, mandados pelo servidor todo dia às 8h */
  emailAuto: boolean;
  /** dias até o vencimento em que o aviso sai; negativo é depois de vencer */
  emailPassos: number[];
  /** contrato de administração: vigência e aviso */
  admMeses: number;
  admAvisoDias: number;
  comissaoVenda: number;
  splitGestor: number;
  splitImobiliaria: number;
  /** divisão do 1º aluguel da locação, em % */
  primeiroCaptador: number;
  primeiroSarto: number;
  primeiroGestao: number;
  primeiroAtendente: number;
  /** saldo de cada conta bancária antes do primeiro lançamento do painel */
  saldosIniciais: Record<string, number>;
  prazoMinutaHoras: number;
  prazoPixHoras: number;
  prazoAnaliseHoras: number;
  /** card do funil de contrato sem nenhum movimento há quantos dias vira lembrete; zero desliga */
  contratoParadoDias: number;
  prazoTitularidadeDias: number;
  /** conta do imóvel em atraso há quantos dias pede o acionamento da garantia */
  garantiaAvisoDias: number;
  /** aluguel vencido há quantos dias pede a notificação do inquilino */
  notificarDias: number;
  videoPorDia: number;
  videoDeslocamentoMin: number;
  videoEntregaDias: number;
  videoInicio: string;
  videoFim: string;
  fotosMin: Record<TipoImovel, number>;
  padraoPrecoMin: number;
  padraoPrecoMax: number;
  padraoBairros: string;
  padraoCidade: string;
  diaFornecedores: number;
  validadeCert: Record<string, number>;
  limiteCustos: number;
  metaVgv: number;
  metaCaptacoes: number;
  metaLeads: number;
  metaVisitas: number;
  /** nota fiscal (NFS-e nacional): regime, inscrição municipal e código do serviço por seção, passados pelo contador */
  nfseRegime?: "" | "me_epp" | "mei" | "nao_optante";
  nfseInscricaoMunicipal?: string;
  nfseCodigoLocacao?: string;
  nfseCodigoVenda?: string;
  /** alíquota do ISS no Simples (%), que muda com a faixa: vai na nota quando o tomador retém o ISS */
  nfseAliquota?: number;
}

/** Quem entrou no painel com login. Vem do servidor; o navegador só mostra. */
export interface Sessao {
  nome: string;
  email: string;
  perfil: Perfil;
  acessos: string[];
  trocarSenha: boolean;
}

/** Pessoa da equipe, só no navegador. Com o login ligado, as contas ficam no Supabase (tela Usuários). */
interface Usuario {
  id: string;
  nome: string;
  email: string;
  tel: string;
  perfil: Perfil;
  ativo: boolean;
  criadoEm: Dia;
}

export type QuadroId = "captacao" | "captacaoLocacao" | "contratoLocacao" | "vendas" | "contratoVenda";
export interface ColunaQuadro {
  id: string;
  nome: string;
}
/** Colunas de um quadro, criadas e ordenadas pela equipe. O id é o do quadro. */
export interface ColunasDoQuadro {
  id: QuadroId;
  colunas: ColunaQuadro[];
}

export interface Dados {
  usuarios: Usuario[];
  corretores: Corretor[];
  pessoas: PessoaSarto[];
  fichas: Ficha[];
  leads: Lead[];
  captacoes: Captacao[];
  anuncios: Anuncio[];
  notas: NotaPortal[];
  contratos: Contrato[];
  cobrancas: Cobranca[];
  contasInquilino: ContaInquilino[];
  repasses: Repasse[];
  funil: FunilLocacao[];
  contratacoes: ContratacaoLocacao[];
  documentos: Documento[];
  assinaturas: Assinatura[];
  notasFiscais: NotaFiscal[];
  boletos: Boleto[];
  emails: EmailEnviado[];
  quadros: ColunasDoQuadro[];
  chamados: Chamado[];
  multas: MultaProposta[];
  vendas: Venda[];
  empreendimentos: Empreendimento[];
  reservas: ReservaLancamento[];
  dossies: Dossie[];
  modelos: Modelo[];
  minutas: Minuta[];
  despejos: Despejo[];
  contasPagar: ContaPagar[];
  lancamentos: Lancamento[];
  centrosCusto: CentroCusto[];
  posts: Post[];
  metricas: MetricaMkt[];
  eventos: Evento[];
  rotinas: RotinaDia[];
  estoque: Estoque[];
  aniversarios: Aniversario[];
  registros: Registro[];
  custos: Custo[];
  pendencias: Pendencia[];
  logs: Log[];
}
export type Colecao = keyof Dados;

/** Imóvel lido do site público */
export interface ImovelSite {
  cod: string;
  titulo: string;
  tipo: string;
  bairro: string | null;
  cidade: string | null;
  cond: string | null;
  venda: number | null;
  aluguel: number | null;
  quartos: number | null;
  suites: number | null;
  banheiros: number | null;
  vagas: number | null;
  area: number | null;
  terreno: number | null;
  condominio: number | null;
  excl: boolean;
  fotos: number;
  precoNoTexto: number | null;
  capa: string | null;
  url: string;
}
