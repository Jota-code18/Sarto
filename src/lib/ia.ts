import { bate, buscarTudo } from "./busca";
import { pendenciasDe } from "./hoje";
import { colecaoDaLinha, posso, type Quem } from "./permissao";
import { REGRAS } from "./regras";
import { montarDados, type Registro } from "./sincronia";
import { podeVer } from "./telas";
import { dadosVazios } from "./base";

/**
 * O que uma IA de fora (Claude, ChatGPT) lê do painel, em nome de uma pessoa e só com a permissão dela.
 * Aqui é só a leitura; o que ela muda, apaga e envia está em iaEscrita.ts. Conta no banco, Pix, RG e endereço de arquivo nunca saem, e o CPF sai mascarado: o texto
 * vai para a empresa da IA. Sem rede e sem segredo: quem busca no banco é src/app/api/mcp.
 */

/** O nome que a IA usa, a coleção do banco e a tela em que ela é trabalhada. O que não está aqui a IA não lê. */
const SECOES = {
  contratos_locacao: { colecao: "contratos", nome: "Contratos de locação", tela: "/locacao" },
  funil_contrato_locacao: { colecao: "contratacoes", nome: "Funil de contrato de locação", tela: "/locacao/contratacao" },
  captacao_locacao: { colecao: "funil", nome: "Captação de locação", tela: "/locacao/funil" },
  cobrancas: { colecao: "cobrancas", nome: "Cobranças do aluguel", tela: "/locacao/cobrancas" },
  repasses: { colecao: "repasses", nome: "Repasses aos proprietários", tela: "/locacao/cobrancas" },
  boletos: { colecao: "boletos", nome: "Boletos do aluguel", tela: "/locacao/cobrancas" },
  encargos: { colecao: "contasInquilino", nome: "Encargos dos imóveis (água, energia, IPTU, condomínio)", tela: "/locacao/encargos" },
  chamados: { colecao: "chamados", nome: "Chamados de manutenção", tela: "/locacao/atendimento" },
  multas: { colecao: "multas", nome: "Multas propostas", tela: "/locacao/atendimento" },
  despejos: { colecao: "despejos", nome: "Ações de despejo", tela: "/despejos" },
  captacao_venda: { colecao: "captacoes", nome: "Captação de venda", tela: "/captacao" },
  vendas: { colecao: "vendas", nome: "Vendas e pós-captação", tela: "/pos-venda" },
  lancamentos: { colecao: "empreendimentos", nome: "Lançamentos na planta", tela: "/lancamentos" },
  reservas: { colecao: "reservas", nome: "Reservas dos lançamentos", tela: "/lancamentos" },
  varredura: { colecao: "anuncios", nome: "Anúncios da varredura dos portais", tela: "/varredura" },
  corretores: { colecao: "corretores", nome: "Corretores", tela: "/corretores" },
  pessoas: { colecao: "pessoas", nome: "Cadastro de pessoas", tela: "/pessoas" },
  documentos: { colecao: "documentos", nome: "Documentos anexados (só nome e situação)", tela: "/certidoes" },
  dossies: { colecao: "dossies", nome: "Certidões e dossiês", tela: "/certidoes" },
  minutas: { colecao: "minutas", nome: "Minutas", tela: "/minutas" },
  marketing: { colecao: "posts", nome: "Posts do marketing", tela: "/marketing" },
  agenda: { colecao: "eventos", nome: "Agenda e reuniões", tela: "/rotina" },
  pendencias_sarto: { colecao: "pendencias", nome: "O que falta da Sarto", tela: "/pendencias" },
} as const;
export type SecaoIa = keyof typeof SECOES;
const NOMES = Object.keys(SECOES) as SecaoIa[];
/** O texto do caso de despejo é uma minuta: quem vê o caso e não vê minutas também abre a seção */
const podeSecao = (q: Quem, s: SecaoIa) => posso(q, SECOES[s].colecao, false) || (s === "minutas" && posso(q, "despejos", false));
export const secoesDe = (q: Quem) => NOMES.filter((s) => podeSecao(q, s));
export const colecaoDe = (s: SecaoIa) => SECOES[s].colecao;
export const nomeDaSecao = (s: SecaoIa) => SECOES[s].nome;
export const telaDe = (s: SecaoIa) => SECOES[s].tela;

/* ---------- o que não sai ---------- */
const NAO_SAI = new Set(["pix", "outrosPix", "pixTipo", "agencia", "agenciaDv", "contaDv", "contaBancaria", "titular", "linha", "rg", "chave", "senha", "token", "foto", "fotos"]);
const TEXTO_MAX = 4000;
const CPF = /\b\d{3}\.?(\d{3})\.?(\d{3})-?\d{2}\b/g;
const CAMPO_CPF = /^(cpf|doc)$/i;
/** CPF com máscara em qualquer texto; sem máscara, só no campo dele, para não estragar código nem telefone */
const mascararCpf = (t: string, campo: string) => t.replace(CPF, (tudo, a, b) => (/[.-]/.test(tudo) || CAMPO_CPF.test(campo) ? `***.${a}.${b}-**` : tudo));

/** Tira o que não pode sair, em qualquer nível, e corta texto longo */
export function limpar(x: unknown, campo = ""): unknown {
  if (typeof x === "string") {
    if (x.startsWith("data:")) return undefined;
    const t = mascararCpf(x, campo);
    return t.length > TEXTO_MAX ? `${t.slice(0, TEXTO_MAX)}… (texto cortado)` : t;
  }
  if (Array.isArray(x)) return x.map((i) => limpar(i, campo)).filter((i) => i !== undefined);
  if (!x || typeof x !== "object") return x;
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x)) {
    // "contas" é a lista de contas no banco de quem recebe o repasse; "conta" ao lado de um Pix, a conta por extenso
    if (NAO_SAI.has(k) || (k === "contas" && Array.isArray(v)) || (k === "conta" && "pix" in x)) continue;
    const l = limpar(v, k);
    if (l !== undefined && l !== "" && l !== null) o[k] = l;
  }
  return o;
}

/* ---------- ferramentas ---------- */
const texto = (description: string) => ({ type: "string", description });
const SECAO = { type: "string", description: "Nome da seção, como veio de secoes" };
export const POR_PAGINA = 20;

/** O que a IA enxerga: nome, para que serve e o que aceita (JSON Schema) */
export const FERRAMENTAS = [
  {
    name: "secoes",
    title: "Seções do painel",
    description: "Diz quem é a pessoa conectada e quais seções do Painel Sarto ela pode ler, mudar e apagar. Comece por aqui.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "pendencias_do_dia",
    title: "O que espera alguém hoje",
    description: "O mesmo que a tela Início mostra: aprovações, atrasos, vencimentos e lembretes, já calculados para o perfil da pessoa.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "buscar",
    title: "Buscar no painel",
    description: "Procura por nome, CPF, telefone, imóvel ou código em todas as telas da pessoa. Devolve os primeiros de cada tela, com o id para usar em abrir.",
    inputSchema: { type: "object", properties: { termo: texto("O que procurar, com 2 letras ou mais") }, required: ["termo"], additionalProperties: false },
  },
  {
    name: "listar",
    title: "Listar uma seção",
    description: `Lista os registros de uma seção, ${POR_PAGINA} por página, com o total. Use filtros para igualdade (por exemplo {"status": "atrasada", "contratoId": "abc"}) e campos para pedir só o que interessa.`,
    inputSchema: {
      type: "object",
      properties: {
        secao: SECAO,
        busca: texto("Palavras que precisam aparecer no registro, opcional"),
        filtros: { type: "object", description: "Campo e valor exato. Campo de dentro usa ponto: inquilino.nome", additionalProperties: { type: ["string", "number", "boolean"] } },
        campos: { type: "array", items: { type: "string" }, description: "Campos a devolver, com ponto para os de dentro. Sem isto, vem um resumo" },
        pagina: { type: "integer", minimum: 1, description: "Página, a partir de 1" },
      },
      required: ["secao"],
      additionalProperties: false,
    },
  },
  {
    name: "abrir",
    title: "Abrir um registro",
    description: "Todos os campos de um registro, pelo id que veio de buscar ou listar.",
    inputSchema: {
      type: "object",
      properties: { id: texto("Id do registro"), secao: { ...SECAO, description: "Seção do registro, se souber" } },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "financeiro_do_mes",
    title: "Financeiro do mês",
    description: "Resultado, contas que vencem, caixa e previsão de um mês. Valores em centavos. Só para quem vê o financeiro.",
    inputSchema: { type: "object", properties: { mes: texto("Mês no formato AAAA-MM; sem ele, o mês atual") }, additionalProperties: false },
  },
] as const;
export type PedidoIa =
  | { ferramenta: "secoes" | "pendencias_do_dia" }
  | { ferramenta: "buscar"; termo: string }
  | { ferramenta: "listar"; secao: SecaoIa; busca: string; filtros: Record<string, string | number | boolean>; campos: string[]; pagina: number }
  | { ferramenta: "abrir"; id: string; secao?: SecaoIa }
  | { ferramenta: "financeiro_do_mes"; mes?: string };

const ID = /^[A-Za-z0-9_.:-]{1,60}$/;
const CAMPO = /^[A-Za-z0-9_]{1,40}(\.[A-Za-z0-9_]{1,40}){0,4}$/;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const ehObjeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const ehSecao = (x: unknown): x is SecaoIa => typeof x === "string" && Object.hasOwn(SECOES, x);
export const secaoDe = (x: unknown): SecaoIa | null => (ehSecao(x) ? x : null);

/** A entrada vem da IA: conferida campo a campo; o que a ferramenta não espera é ignorado */
export function lerPedidoIa(ferramenta: string, entrada: unknown): PedidoIa | { erro: string } {
  const e = ehObjeto(entrada) ? entrada : {};
  switch (ferramenta) {
    case "secoes":
    case "pendencias_do_dia":
      return { ferramenta };
    case "buscar": {
      const termo = typeof e.termo === "string" ? e.termo.trim().slice(0, 100) : "";
      return termo.length < 2 ? { erro: "Mande um termo com 2 letras ou mais" } : { ferramenta, termo };
    }
    case "listar": {
      if (!ehSecao(e.secao)) return { erro: "Seção desconhecida. Use secoes para ver as que existem" };
      const filtros: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(ehObjeto(e.filtros) ? e.filtros : {})) {
        if (!CAMPO.test(k) || !["string", "number", "boolean"].includes(typeof v)) return { erro: `Filtro inválido: ${k.slice(0, 40)}` };
        filtros[k] = v as string | number | boolean;
      }
      const campos = Array.isArray(e.campos) ? e.campos.filter((c): c is string => typeof c === "string" && CAMPO.test(c)).slice(0, 40) : [];
      const pagina = typeof e.pagina === "number" && Number.isInteger(e.pagina) && e.pagina >= 1 ? Math.min(e.pagina, 10_000) : 1;
      return { ferramenta, secao: e.secao, busca: typeof e.busca === "string" ? e.busca.trim().slice(0, 100) : "", filtros, campos, pagina };
    }
    case "abrir":
      if (typeof e.id !== "string" || !ID.test(e.id)) return { erro: "Id inválido" };
      if (e.secao !== undefined && !ehSecao(e.secao)) return { erro: "Seção desconhecida. Use secoes para ver as que existem" };
      return { ferramenta, id: e.id, ...(ehSecao(e.secao) ? { secao: e.secao } : {}) };
    case "financeiro_do_mes":
      if (e.mes !== undefined && (typeof e.mes !== "string" || !MES.test(e.mes))) return { erro: "O mês vai no formato AAAA-MM" };
      return { ferramenta, ...(typeof e.mes === "string" ? { mes: e.mes } : {}) };
    default:
      return { erro: "Ferramenta desconhecida" };
  }
}

/** O que foi pedido, numa frase, para o histórico (ia_acoes). O termo da busca pode ser um CPF: sai mascarado */
export function resumoPedidoIa(quem: string, p: PedidoIa): string {
  const frase = () => {
    switch (p.ferramenta) {
      case "secoes":
        return "viu as seções";
      case "pendencias_do_dia":
        return "leu as pendências do dia";
      case "buscar":
        return `buscou “${mascararCpf(p.termo, "cpf")}”`;
      case "listar":
        return `listou ${SECOES[p.secao].nome}, página ${p.pagina}`;
      case "abrir":
        return `abriu o registro ${p.id}`;
      case "financeiro_do_mes":
        return `leu o financeiro de ${p.mes ?? "este mês"}`;
    }
  };
  return `${quem}: ${frase()}`.slice(0, 500);
}

/* ---------- respostas ---------- */
/** Só as linhas que a pessoa lê. A linha de um caso de despejo segue o acesso do caso */
const queLe = (q: Quem, registros: Registro[]) => registros.filter((r) => posso(q, colecaoDaLinha(r.colecao, r.dados), false));

export function verSecoes(eu: { nome: string }, q: Quem) {
  return { pessoa: eu.nome, perfil: q.perfil, secoes: secoesDe(q).map((s) => ({ secao: s, nome: SECOES[s].nome })) };
}

const dadosDe = (q: Quem, registros: Registro[]) => {
  const { dados, regras } = montarDados(queLe(q, registros), []);
  return { dados: { ...dadosVazios(), ...dados }, regras: { ...REGRAS, ...regras } };
};

export function verPendencias(q: Quem, registros: Registro[], painel: string) {
  const { dados, regras } = dadosDe(q, registros);
  const l = pendenciasDe(q.perfil, dados, regras);
  return {
    total: l.length,
    pendencias: l.map((p) => limpar({ area: p.area, texto: p.texto, detalhe: p.detalhe, urgente: p.grave, esperaAprovacao: !!p.aprovar, tela: painel + p.href })),
  };
}

export function verBusca(q: Quem, registros: Registro[], termo: string, painel: string) {
  const { dados } = dadosDe(q, registros);
  const l = buscarTudo(dados, termo, (href) => podeVer(q.perfil, href, q.acessos));
  return { telas: l.map((s) => limpar({ nome: s.nome, tela: painel + s.href, total: s.total, achados: s.achados })) };
}

const noCaminho = (x: unknown, caminho: string): unknown => caminho.split(".").reduce<unknown>((o, k) => (ehObjeto(o) && Object.hasOwn(o, k) ? o[k] : undefined), x);
function textos(x: unknown, out: string[] = []): string[] {
  if (typeof x === "string" || typeof x === "number") out.push(String(x));
  else if (x && typeof x === "object") for (const v of Object.values(x)) textos(v, out);
  return out;
}
const simples = (v: unknown) => typeof v !== "object";
/** Um nível: os campos simples e, de cada pessoa ligada ao registro, só o nome */
function resumir(x: Record<string, unknown>) {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x)) {
    if (simples(v)) o[k] = typeof v === "string" && v.length > 200 ? `${v.slice(0, 200)}…` : v;
    else if (ehObjeto(v) && typeof v.nome === "string") o[k] = v.nome;
  }
  return o;
}

/** Filtra e busca só no que pode sair: um filtro por Pix ou CPF inteiro não serve para adivinhar o valor */
export function verLista(q: Quem, registros: Registro[], p: Extract<PedidoIa, { ferramenta: "listar" }>, painel: string) {
  const s = SECOES[p.secao];
  const todos = queLe(q, registros)
    .filter((r) => r.colecao === s.colecao)
    .map((r) => limpar(r.dados) as Record<string, unknown>)
    .filter((x) => Object.entries(p.filtros).every(([k, v]) => noCaminho(x, k) === v) && (!p.busca || bate(p.busca, ...textos(x))));
  const paginas = Math.max(1, Math.ceil(todos.length / POR_PAGINA));
  const itens = todos.slice((p.pagina - 1) * POR_PAGINA, p.pagina * POR_PAGINA);
  return {
    secao: p.secao,
    nome: s.nome,
    tela: painel + s.tela,
    total: todos.length,
    pagina: p.pagina,
    paginas,
    itens: itens.map((x) => (p.campos.length ? Object.fromEntries([["id", x.id], ...p.campos.map((c) => [c, noCaminho(x, c)])]) : resumir(x))),
  };
}

/** Sem permissão e inexistente dão a mesma resposta */
export function verRegistro(q: Quem, registros: Registro[], p: Extract<PedidoIa, { ferramenta: "abrir" }>, painel: string) {
  const achados = queLe(q, registros).flatMap((r) => {
    const secao = NOMES.find((s) => SECOES[s].colecao === r.colecao);
    if (r.id !== p.id || !secao || (p.secao && secao !== p.secao)) return [];
    const tela = secao === "contratos_locacao" ? `/locacao?c=${encodeURIComponent(r.id)}` : SECOES[secao].tela;
    return [{ secao, nome: SECOES[secao].nome, tela: painel + tela, registro: limpar(r.dados) }];
  });
  return achados.length ? { achados } : { erro: "Não achei este registro, ou esta pessoa não tem acesso a ele" };
}
