import { type AtividadeNova, type Atividade, type Mudancas, type Op, type Registro, ultimaVersao } from "./sincronia";
import type { DadosSenha, DonoSenha, SenhaItem, TipoSenha } from "./senhas";

/**
 * O banco da Sarto (Supabase), só pelo servidor. A chave secreta vai no cabeçalho apikey e nunca
 * sai daqui: a tela fala com /api/dados e /api/arquivos. Erro do banco não é repassado à tela.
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
    signal: AbortSignal.timeout(20000),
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

export async function registrarAtividades(itens: AtividadeNova[], quem: string, origem = "painel") {
  if (!itens.length) return;
  await pedir("/rest/v1/atividades", { method: "POST", headers: { ...json, Prefer: "return=minimal" }, body: JSON.stringify(itens.map((a) => ({ ...a, quem, origem }))) });
}

/** Arquivos no bucket privado "documentos". O caminho já vem conferido pela rota. */
const objeto = (caminho: string) => `/storage/v1/object/documentos/${caminho.split("/").map(encodeURIComponent).join("/")}`;
export async function guardarArquivo(caminho: string, bytes: Uint8Array, tipo: string) {
  await pedir(objeto(caminho), { method: "POST", headers: { "Content-Type": tipo, "x-upsert": "false" }, body: bytes as unknown as BodyInit });
}
export async function lerArquivo(caminho: string): Promise<Uint8Array> {
  return new Uint8Array(await (await pedir(`/storage/v1/object/authenticated/documentos/${caminho.split("/").map(encodeURIComponent).join("/")}`)).arrayBuffer());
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
