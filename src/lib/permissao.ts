import type { Perfil } from "./tipos";

/**
 * Quem lê e grava cada coleção do banco. É a mesma tabela `permissoes` das migrações: o teste
 * em supabase.test.ts confere que as duas batem. Sócios leem e gravam tudo.
 */
export type Acesso = "financeiro";
export const ACESSOS: Record<Acesso, string> = { financeiro: "Financeiro e RH" };

const DIA_A_DIA: Perfil[] = ["comercial", "locacao", "juridico", "marketing", "corretor", "administrativo"];
export const PERMISSOES: Record<string, Perfil[]> = {
  captacoes: ["comercial", "corretor", "locacao"],
  anuncios: ["comercial"],
  notas: ["comercial", "marketing"],
  corretores: ["comercial", "marketing", "administrativo"],
  pessoas: ["comercial", "locacao", "juridico", "marketing", "administrativo"],
  // dados bancários e documentos: administrativo e quem tem o acesso de financeiro e RH
  fichas: ["administrativo"],
  // o jurídico lê o contrato e o que está em aberto para cuidar do despejo, sem mudar nada (ver SO_LE)
  contratos: ["locacao", "administrativo", "juridico"],
  cobrancas: ["locacao", "administrativo", "juridico"],
  contasInquilino: ["locacao", "administrativo", "juridico"],
  // ações de despejo: a locação abre o caso e o jurídico conduz
  despejos: ["locacao", "juridico", "administrativo"],
  repasses: ["locacao", "administrativo"],
  chamados: ["locacao", "administrativo"],
  multas: ["locacao", "administrativo"],
  funil: ["locacao", "comercial"],
  // funil de contrato de locação: o jurídico dá o parecer e redige o contrato
  contratacoes: ["locacao", "comercial", "juridico"],
  // documentos das partes, do imóvel e do contrato: quem monta, analisa e administra a locação
  documentos: ["locacao", "comercial", "juridico", "administrativo"],
  // envios ao ClickSign: quem cuida do funil lê; só o servidor grava (ver SO_SERVIDOR)
  assinaturas: ["locacao", "comercial", "juridico"],
  // notas fiscais das receitas: quem cuida do financeiro lê; só o servidor grava (ver SO_SERVIDOR)
  notasFiscais: ["administrativo"],
  // boletos do aluguel no Sicoob e e-mails mandados: quem cuida da locação lê; só o servidor grava
  boletos: ["locacao", "administrativo"],
  emails: ["locacao", "administrativo"],
  // colunas dos quadros de captação, locação e pós-captação
  quadros: ["comercial", "corretor", "locacao", "juridico"],
  vendas: ["comercial", "juridico", "locacao"],
  // lançamentos: tabela de vendas e situação das unidades; quem cuida do comercial
  empreendimentos: ["comercial"],
  // reservas que a Sarto fez nos lançamentos, com os dados do cliente: quem cuida do comercial
  reservas: ["comercial"],
  // o administrativo abre os contratos e as certidões deles, mas não muda o dossiê (ver SO_LE)
  dossies: ["comercial", "juridico", "locacao", "administrativo"],
  // o comercial lê para gerar o contrato de reserva; a locação e o administrativo, a notificação e o acordo; só o jurídico grava (ver SO_LE)
  modelos: ["juridico", "comercial", "locacao", "administrativo"],
  minutas: ["comercial", "juridico", "locacao"],
  contasPagar: ["administrativo"],
  lancamentos: ["administrativo"],
  // centros de custo e a seção de cada um: quem cuida do financeiro
  centrosCusto: ["administrativo"],
  posts: ["marketing", "comercial"],
  metricas: ["marketing"],
  eventos: DIA_A_DIA,
  rotinas: DIA_A_DIA,
  estoque: DIA_A_DIA,
  aniversarios: DIA_A_DIA,
  registros: DIA_A_DIA,
  custos: ["administrativo"],
  pendencias: ["comercial", "locacao", "juridico", "marketing", "administrativo"],
  usuarios: [],
};

/** Coleções que o acesso "financeiro" abre para quem não é sócio nem administrativo */
const FINANCEIRO = new Set(["contasPagar", "lancamentos", "centrosCusto", "custos", "fichas", "notasFiscais"]);
/** O navegador só lê: quem grava é a rota do servidor (ClickSign, Sefin, Sicoob e o envio de e-mail) */
const SO_SERVIDOR = new Set(["assinaturas", "notasFiscais", "boletos", "emails"]);
/** Perfis que leem a coleção, mas não gravam */
const SO_LE: Record<string, Perfil[]> = {
  modelos: ["comercial", "locacao", "administrativo"],
  dossies: ["administrativo"],
  contratos: ["juridico"],
  cobrancas: ["juridico"],
  contasInquilino: ["juridico"],
};
/** Regras do painel: todos leem, só sócios mudam */
const SO_LEITURA = new Set(["config"]);

export interface Quem {
  perfil: Perfil;
  acessos: string[];
}

export function posso(q: Quem, colecao: string, gravar: boolean): boolean {
  if (gravar && SO_SERVIDOR.has(colecao)) return false;
  if (q.perfil === "socios") return true;
  if (SO_LEITURA.has(colecao)) return !gravar;
  if (FINANCEIRO.has(colecao) && q.acessos.includes("financeiro")) return true;
  if (gravar && SO_LE[colecao]?.includes(q.perfil)) return false;
  return (PERMISSOES[colecao] ?? []).includes(q.perfil);
}

/**
 * O texto e a assinatura de um caso de despejo seguem o acesso do caso: têm a dívida do inquilino, que o comercial
 * não vê. É a mesma regra da função posso_linha no banco.
 */
const DO_CASO = new Set(["minutas", "assinaturas"]);
export const colecaoDaLinha = (colecao: string, dados: unknown): string => (DO_CASO.has(colecao) && (dados as { despejoId?: string } | null)?.despejoId ? "despejos" : colecao);
/** Se a pessoa pode mandar esta mudança. Apagar vem sem os dados: a rota olha a linha guardada */
export function possoMudar(q: Quem, o: { colecao: string; dados?: unknown }): boolean {
  if (SO_SERVIDOR.has(o.colecao) || !DO_CASO.has(o.colecao)) return posso(q, o.colecao, true);
  return o.dados ? posso(q, colecaoDaLinha(o.colecao, o.dados), true) : posso(q, o.colecao, true) || posso(q, "despejos", true);
}

/** Quem cria e muda as contas do painel */
export const administraUsuarios = (p: Perfil) => p === "socios" || p === "administrativo";

/** Senha nova: pelo menos 10 caracteres, sem o próprio e-mail e sem repetir um caractere só */
export function senhaFraca(senha: string, email = ""): string | null {
  if (senha.length < 10) return "Use pelo menos 10 caracteres.";
  if (senha.length > 72) return "Use no máximo 72 caracteres.";
  if (/^(.)\1+$/.test(senha)) return "A senha não pode repetir um caractere só.";
  const nome = email.split("@")[0].toLowerCase();
  if (nome.length >= 3 && senha.toLowerCase().includes(nome)) return "A senha não pode conter o seu e-mail.";
  return null;
}
