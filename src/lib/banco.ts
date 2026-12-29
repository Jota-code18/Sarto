import { type AtividadeNova, type Atividade, type Mudancas, type Op, type Registro, ultimaVersao } from "./sincronia";
import { ORIGENS_COMISSAO } from "./fin/comissao";
import * as linha from "./fin/linhas";
import type { Livro } from "./fin/painel";
import type { Compromisso, Conta, Evento, Titulo } from "./fin/tipos";
import { ENVIO } from "./protecao";
import { REGRAS } from "./regras";
import type { LeituraDoDia } from "./ritmo";
import type { DadosSenha, DonoSenha, SenhaItem, TipoSenha } from "./senhas";
import { COMECO } from "./tipoArquivo";
import type { Regras } from "./tipos";

/**
 * O banco da Sarto (Supabase), só pelo servidor. A chave secreta vai no cabeçalho apikey e nunca
 * sai daqui: a tela fala com /api/dados e /api/arquivos. Só o arquivo grande vai do navegador direto ao
 * bucket, num endereço assinado aqui. Erro do banco não é repassado à tela.
 */
const base = () => process.env.SUPABASE_URL?.replace(/\/+$/, "");
const chave = () => process.env.SUPABASE_SECRET_KEY;

/**
 * Ligado com as duas variáveis. A senha do painel é opcional por decisão da Sarto (issue #59):
 * sem ela, qualquer pessoa com o endereço lê e muda os dados. Ver SECURITY.md.
 */
export const bancoLigado = () => !!(base() && chave());

async function pedir(caminho: string, init: RequestInit = {}) {
  const r = await fetch(`${base()}${caminho}`, {
    ...init,
    cache: "no-store",
    signal: init.signal ?? AbortSignal.timeout(20000),
    headers: { apikey: chave() ?? "", ...init.headers },
  });
  if (!r.ok) throw new Error(`banco respondeu ${r.status}`);
  return r;
}
const json = { "Content-Type": "application/json" };
const lista = (ids: string[]) => encodeURIComponent(`(${ids.map((i) => `"${i}"`).join(",")})`);

const PAGINA = 1000;
export async function lerRegistros(filtro = ""): Promise<Registro[]> {
  const todos: Registro[] = [];
  for (let de = 0; ; de += PAGINA) {
    const pg = (await (await pedir(`/rest/v1/registros?select=colecao,id,dados${filtro}&order=colecao,id&limit=${PAGINA}&offset=${de}`)).json()) as Registro[];
    todos.push(...pg);
    if (pg.length < PAGINA) return todos;
  }
}

/** Só o que mudou desde a marca: registros gravados, exclusões (pela trilha) e histórico novo */
export async function lerMudancas(desde: string): Promise<Mudancas> {
  const d = encodeURIComponent(desde);
  const [registros, apagados, atividades] = await Promise.all([
    lerRegistros(`&atualizado_em=gt.${d}`),
    pedir(`/rest/v1/auditoria?select=colecao,registro&acao=eq.delete&em=gt.${d}&order=em&limit=5000`).then((r) => r.json() as Promise<{ colecao: string; registro: string }[]>),
    pedir(`/rest/v1/atividades?select=id,em,origem,quem,area,texto&em=gt.${d}&order=em.desc&limit=400`).then((r) => r.json() as Promise<Atividade[]>),
  ]);
  return { registros, removidos: apagados.map((a) => ({ colecao: a.colecao, id: a.registro })), atividades };
}

export async function lerAtividades(quantas = 400): Promise<Atividade[]> {
  return (await pedir(`/rest/v1/atividades?select=id,em,origem,quem,area,texto&order=em.desc&limit=${quantas}`)).json();
}

/** Grava o pacote: salvar vira upsert, remover apaga de verdade */
export async function gravar(ops: Op[], quem: string) {
  const finais = ultimaVersao(ops);
  const salvar = finais.flatMap((o) => (o.op === "salvar" ? [{ colecao: o.colecao, id: o.id, dados: o.dados, quem }] : []));
  for (let i = 0; i < salvar.length; i += 500)
    await pedir("/rest/v1/registros?on_conflict=colecao,id", {
      method: "POST",
      headers: { ...json, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(salvar.slice(i, i + 500)),
    });
  const apagar = new Map<string, string[]>();
  for (const o of finais) if (o.op === "remover") apagar.set(o.colecao, [...(apagar.get(o.colecao) ?? []), o.id]);
  for (const [colecao, ids] of apagar)
    for (let i = 0; i < ids.length; i += 100)
      await pedir(`/rest/v1/registros?colecao=eq.${encodeURIComponent(colecao)}&id=in.${lista(ids.slice(i, i + 100))}`, {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
      });
}

/** Um registro pelo id, ou null */
export async function lerUm<T>(colecao: string, id: string): Promise<T | null> {
  const [r] = await lerRegistros(`&colecao=eq.${colecao}&id=eq.${encodeURIComponent(id)}`);
  return (r?.dados as T) ?? null;
}
/** Uma coleção inteira ou, com campo e valor, só os registros que batem */
export async function lerColecao<T>(colecao: string, campo?: string, valor?: string): Promise<T[]> {
  const filtro = campo && valor !== undefined ? `&dados->>${campo}=eq.${encodeURIComponent(valor)}` : "";
  return (await lerRegistros(`&colecao=eq.${colecao}${filtro}`)).map((r) => r.dados as T);
}

/** As regras de Configurações sobre as de fábrica */
export const lerRegras = async (): Promise<Regras> => ({ ...REGRAS, ...((await lerUm<Partial<Regras>>("config", "regras")) ?? {}) });

/** Entra só o que ainda não existe; devolve os ids que entraram. É o que impede cobrar ou avisar duas vezes. */
export async function inserirNovos(itens: { colecao: string; id: string; dados: Record<string, unknown> }[], quem: string): Promise<string[]> {
  if (!itens.length) return [];
  const r = await pedir("/rest/v1/registros?on_conflict=colecao,id&select=id", {
    method: "POST",
    headers: { ...json, Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify(itens.map((i) => ({ ...i, quem }))),
  });
  return ((await r.json()) as { id: string }[]).map((x) => x.id);
}
/**
 * Troca o registro só se ele ainda está como foi lido (`campo` com o valor de antes). Dois pedidos ao mesmo tempo:
 * um passa, o outro recebe false.
 */
export async function trocarSeIgual(colecao: string, id: string, campo: string, valor: string, dados: Record<string, unknown>, quem: string): Promise<boolean> {
  const r = await pedir(
    `/rest/v1/registros?colecao=eq.${encodeURIComponent(colecao)}&id=eq.${encodeURIComponent(id)}&dados->>${encodeURIComponent(campo)}=eq.${encodeURIComponent(valor)}&select=id`,
    { method: "PATCH", headers: { ...json, Prefer: "return=representation" }, body: JSON.stringify({ dados, quem }) },
  );
  return ((await r.json()) as unknown[]).length > 0;
}
/** O aviso do provedor de e-mail (migração 0025): o evento entra uma vez e a situação só anda para a frente */
export const emailEvento = (id: string, situacao: string, em: string, provedor: string | null, motivo: string | null) =>
  rpc<boolean>("email_evento", { p_id: id, p_situacao: situacao, p_em: em, p_provedor: provedor, p_motivo: motivo });

export async function registrarAtividades(itens: AtividadeNova[], quem: string, origem = "painel") {
  if (!itens.length) return;
  await pedir("/rest/v1/atividades", { method: "POST", headers: { ...json, Prefer: "return=minimal" }, body: JSON.stringify(itens.map((a) => ({ ...a, quem, origem }))) });
}

/** O que uma IA leu ou mudou, e em nome de quem: fica em ia_acoes, que só os sócios leem */
export async function registrarAcaoIa(a: { ferramenta: string; resumo: string; resultado: "feito" | "pendente" | "recusado" | "erro" }) {
  await pedir("/rest/v1/ia_acoes", { method: "POST", headers: { ...json, Prefer: "return=minimal" }, body: JSON.stringify(a) });
}

/** Uma leitura por dia da situação de um lançamento (migração 0024), da mais antiga à mais nova */
export async function lerLeituras(empreendimento: string, desde: string): Promise<LeituraDoDia[]> {
  const filtro = `&empreendimento=eq.${encodeURIComponent(empreendimento)}&dia=gte.${encodeURIComponent(desde)}`;
  return (await pedir(`/rest/v1/lancamento_leituras?select=dia,ocupadas,vagas${filtro}&order=dia&limit=400`)).json() as Promise<LeituraDoDia[]>;
}
/** A leitura do dia não muda: a segunda do mesmo dia é ignorada pelo banco */
export async function guardarLeitura(empreendimento: string, l: LeituraDoDia) {
  await pedir("/rest/v1/lancamento_leituras?on_conflict=empreendimento,dia", {
    method: "POST",
    headers: { ...json, Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({ empreendimento, ...l }),
  });
}

/** Arquivos no bucket privado "documentos". O caminho já vem conferido pela rota. */
const objeto = (caminho: string) => `/storage/v1/object/documentos/${caminho.split("/").map(encodeURIComponent).join("/")}`;
export async function guardarArquivo(caminho: string, bytes: Uint8Array, tipo: string) {
  await pedir(objeto(caminho), { method: "POST", headers: { "Content-Type": tipo, "x-upsert": "false" }, body: bytes as unknown as BodyInit });
}
const guardado = (caminho: string) => `/storage/v1/object/authenticated/documentos/${caminho.split("/").map(encodeURIComponent).join("/")}`;
export async function lerArquivo(caminho: string): Promise<Uint8Array> {
  return new Uint8Array(await (await pedir(guardado(caminho))).arrayBuffer());
}
/** O arquivo em partes, para não passar inteiro pela memória, com o começo à parte para conferir o tipo */
export async function abrirArquivo(caminho: string): Promise<{ comeco: Uint8Array; corpo: ReadableStream<Uint8Array> }> {
  const r = await pedir(guardado(caminho), { signal: AbortSignal.timeout(290_000) });
  const leitor = (r.body ?? new Blob([]).stream()).getReader();
  const partes: Uint8Array[] = [];
  let lidos = 0;
  while (lidos < COMECO) {
    const { done, value } = await leitor.read();
    if (done) break;
    partes.push(value);
    lidos += value.length;
  }
  const comeco = new Uint8Array(lidos);
  let em = 0;
  for (const p of partes) {
    comeco.set(p, em);
    em += p.length;
  }
  const corpo = new ReadableStream<Uint8Array>({
    start(c) {
      if (lidos) c.enqueue(comeco);
    },
    async pull(c) {
      const { done, value } = await leitor.read();
      if (done) c.close();
      else c.enqueue(value);
    },
    cancel: (motivo) => leitor.cancel(motivo),
  });
  return { comeco, corpo };
}
/** Só o começo, para conferir o tipo, e o tamanho do que está guardado */
export async function lerComeco(caminho: string): Promise<{ bytes: Uint8Array; tamanho: number }> {
  const r = await pedir(guardado(caminho), { headers: { Range: `bytes=0-${COMECO - 1}` } });
  const bytes = new Uint8Array(await r.arrayBuffer());
  const total = Number(/\/(\d+)$/.exec(r.headers.get("content-range") ?? "")?.[1]);
  return { bytes: bytes.slice(0, COMECO), tamanho: total || bytes.length };
}
/** Endereço de envio de um arquivo novo: vale por 2 horas, só para este caminho, e não troca arquivo que já existe */
export async function enderecoDeEnvio(caminho: string): Promise<string> {
  const r = (await (await pedir(`${ENVIO}${caminho.split("/").map(encodeURIComponent).join("/")}`, { method: "POST", headers: json, body: "{}" })).json()) as { url?: string };
  if (!r.url?.startsWith("/object/upload/sign/documentos/")) throw new Error("endereço de envio inesperado");
  return `${base()}/storage/v1${r.url}`;
}
export async function apagarArquivo(caminho: string) {
  await pedir(objeto(caminho), { method: "DELETE" });
}

/**
 * Banco de senhas (migrações 0015 e 0016): a senha fica no Vault do Supabase e só sai pela função senha_ver.
 * A lista não leva senha. Apagar confere no banco se a pessoa está em senhas_quem_apaga.
 */
type LinhaSenha = {
  id: string;
  nome: string;
  tipo: TipoSenha;
  dono_tipo: DonoSenha;
  dono: string;
  login: string;
  obs: string;
  criado_por: string;
  criado_em: string;
  atualizado_por: string;
  atualizado_em: string;
};
const rpc = async <T>(f: string, args: Record<string, unknown>): Promise<T> =>
  (await pedir(`/rest/v1/rpc/${f}`, { method: "POST", headers: json, body: JSON.stringify(args) })).json() as Promise<T>;
const argsSenha = (d: DadosSenha) => ({ p_nome: d.nome, p_obs: d.obs, p_tipo: d.tipo, p_login: d.login, p_dono_tipo: d.donoTipo, p_dono: d.dono });

export async function listarSenhas(): Promise<SenhaItem[]> {
  const campos = "id,nome,tipo,dono_tipo,dono,login,obs,criado_por,criado_em,atualizado_por,atualizado_em";
  const l = (await (await pedir(`/rest/v1/senhas?select=${campos}&order=nome&limit=2000`)).json()) as LinhaSenha[];
  return l.map((s) => ({
    id: s.id,
    nome: s.nome,
    tipo: s.tipo,
    donoTipo: s.dono_tipo,
    dono: s.dono,
    login: s.login,
    obs: s.obs,
    criadoPor: s.criado_por,
    criadoEm: s.criado_em,
    atualizadoPor: s.atualizado_por,
    atualizadoEm: s.atualizado_em,
  }));
}
export const criarSenha = (d: DadosSenha, senha: string, quem: string) => rpc<string>("senha_criar", { ...argsSenha(d), p_senha: senha, p_quem: quem });
export const verSenha = (id: string) => rpc<string | null>("senha_ver", { p_id: id });
export const mudarSenha = (id: string, d: DadosSenha, senha: string | null, quem: string) =>
  rpc<boolean>("senha_mudar", { ...argsSenha(d), p_id: id, p_senha: senha, p_quem: quem });
export const apagarSenha = (id: string, usuario: string) => rpc<boolean>("senha_apagar", { p_id: id, p_usuario: usuario });
export const podeApagarSenhas = (usuario: string) => rpc<boolean>("pode_apagar_senhas", { p_usuario: usuario });
export async function nomeDaSenha(id: string): Promise<string | null> {
  const l = (await (await pedir(`/rest/v1/senhas?select=nome&id=eq.${encodeURIComponent(id)}`)).json()) as { nome: string }[];
  return l[0]?.nome ?? null;
}

/**
 * Financeiro novo (migrações 0018 e 0019). O livro só recebe pela função fin_lancar e o título nasce
 * inteiro por fin_gravar_titulo; as regras de lançamento rodam antes, em src/lib/fin.
 */
async function lerTodas<T>(caminho: string): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const pg = (await (await pedir(`${caminho}&limit=${PAGINA}&offset=${de}`)).json()) as T[];
    todas.push(...pg);
    if (pg.length < PAGINA) return todas;
  }
}

const TITULOS =
  "/rest/v1/fin_titulos?select=id,lado,descricao,area,quem_id,quem_nome,valor,vencimento,competencia,situacao,compromisso_id,vez,aprovado_em,aprovado_por,documento,obs,origem_tipo,origem_id,fin_titulo_partes(conta_id,valor)&order=id";

/** Só os títulos das comissões dos lançamentos e os repasses delas */
export const lerComissoes = async (): Promise<Titulo[]> => (await lerTodas<linha.LinhaTitulo>(`${TITULOS}&origem_tipo=in.(${ORIGENS_COMISSAO.join(",")})`)).map(linha.titulo);

export async function lerLivro(): Promise<Livro> {
  const [contas, titulos, eventos, compromissos, fechamento] = await Promise.all([
    lerTodas<linha.LinhaConta>("/rest/v1/fin_contas?select=id,nome,natureza,grupo,tipo,pai,codigo_contabil,ativa&order=id"),
    lerTodas<linha.LinhaTitulo>(TITULOS),
    lerTodas<linha.LinhaEvento>("/rest/v1/fin_eventos?select=id,tipo,data,competencia,referente,descricao,area,titulo_id,estorna,chave,por,fin_partidas(conta_id,valor)&order=id"),
    lerTodas<linha.LinhaCompromisso>("/rest/v1/fin_compromissos?select=*&order=id"),
    pedir("/rest/v1/fin_fechamento?select=ate").then((r) => r.json() as Promise<{ ate: string }[]>),
  ]);
  return {
    contas: contas.map(linha.conta),
    titulos: titulos.map(linha.titulo),
    eventos: eventos.map(linha.evento),
    compromissos: compromissos.map(linha.compromisso),
    ...(fechamento[0] ? { fechadoAte: fechamento[0].ate.slice(0, 7) } : {}),
  };
}

/** O plano padrão entra uma vez; a conta que já existe (renomeada ou desativada pela Sarto) fica como está */
export async function garantirContas(contas: Conta[]) {
  if (!contas.length) return;
  await pedir("/rest/v1/fin_contas?on_conflict=id", {
    method: "POST",
    headers: { ...json, Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify(contas.map(linha.linhaConta)),
  });
}

/** Devolve o id gravado, ou null quando a vez do compromisso já era um título */
export const gravarTitulo = (t: Titulo, por: string) => rpc<string | null>("fin_gravar_titulo", { p_titulo: { ...t, por } });
/** Todos ou nenhum: a comissão de uma reserva, com os repasses. Id repetido faz o banco recusar o pacote inteiro */
export const gravarTitulos = (ts: Titulo[], por: string) => rpc<number>("fin_gravar_titulos", { p_titulos: ts.map((t) => ({ ...t, por })) });
/** Cancela as comissões em aberto e os repasses que esperavam por elas; devolve quantas saíram */
export const cancelarComissoes = (ids: string[]) => rpc<number>("fin_cancelar_comissao", { p_receber: ids });
/** O repasse vence no dia em que a comissão entrou, antes ou depois do previsto */
export async function vencerRepasses(receberId: string, dia: string) {
  await pedir(`/rest/v1/fin_titulos?origem_tipo=eq.comissao&origem_id=eq.${encodeURIComponent(receberId)}&situacao=eq.aberto`, {
    method: "PATCH",
    headers: { ...json, Prefer: "return=minimal" },
    body: JSON.stringify({ vencimento: dia }),
  });
}
export const lancar = (e: Evento) => rpc<string>("fin_lancar", { p_evento: e });

export async function gravarCompromisso(c: Compromisso, por: string) {
  await pedir("/rest/v1/fin_compromissos", { method: "POST", headers: { ...json, Prefer: "return=minimal" }, body: JSON.stringify(linha.linhaCompromisso(c, por)) });
}

/** Muda um título em aberto; devolve se achou. Título pago não muda: o banco recusa (estorne a baixa). */
async function mudarTituloAberto(id: string, filtro: string, campos: Record<string, unknown>): Promise<boolean> {
  const r = await pedir(`/rest/v1/fin_titulos?id=eq.${encodeURIComponent(id)}&situacao=eq.aberto${filtro}`, {
    method: "PATCH",
    headers: { ...json, Prefer: "return=representation" },
    body: JSON.stringify(campos),
  });
  return ((await r.json()) as unknown[]).length > 0;
}
export const aprovarTitulo = (id: string, por: string) => mudarTituloAberto(id, "&aprovado_em=is.null", { aprovado_em: new Date().toISOString(), aprovado_por: por });
export const cancelarTitulo = (id: string) => mudarTituloAberto(id, "", { situacao: "cancelado" });
