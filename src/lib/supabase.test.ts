import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { PERMISSOES } from "./permissao";
import { COLECOES_BANCO } from "./sincronia";
import { podeVer } from "./telas";

/** A migração real num Postgres embutido: as políticas são testadas, não lidas */
const db = new PGlite();
const ID = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const [SOCIO, LOCACAO, CORRETOR, INATIVO, SEM_CONVITE] = [1, 2, 3, 4, 5].map(ID);

async function como<T>(quem: string | null, sql: string): Promise<T[]> {
  await db.exec(`begin; set local role ${quem ? "authenticated" : "anon"}; set local test.uid = '${quem ?? ""}';`);
  try {
    const r = await db.query<T>(sql);
    await db.exec("commit");
    return r.rows;
  } catch (e) {
    await db.exec("rollback");
    throw e;
  }
}
const grava = (quem: string | null, colecao: string, id: string) =>
  como(quem, `insert into public.registros (colecao, id, dados) values ('${colecao}', '${id}', '{}') returning criado_por`);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
  `);
  // o mínimo do esquema de arquivos do Supabase, para testar as políticas
  await db.exec(`
    create schema storage; grant usage on schema storage to anon, authenticated;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id bigint generated always as identity primary key, bucket_id text references storage.buckets (id), name text, owner uuid default auth.uid());
    alter table storage.objects enable row level security;
    grant select, insert, update, delete on storage.objects to authenticated;
  `);
  // o mínimo do Vault do Supabase (lá a senha é cifrada; aqui só guardada), para testar o banco de senhas
  await db.exec(`
    create schema vault;
    create table vault.secrets (id uuid primary key default gen_random_uuid(), secret text);
    create function vault.create_secret(new_secret text) returns uuid language sql as $v$ insert into vault.secrets (secret) values (new_secret) returning id $v$;
    create function vault.update_secret(secret_id uuid, new_secret text) returns void language sql as $v$ update vault.secrets set secret = new_secret where id = secret_id $v$;
    create view vault.decrypted_secrets as select id, secret as decrypted_secret from vault.secrets;
  `);
  for (const m of [
    "0001_base.sql",
    "0002_arquivos.sql",
    "0003_gravacao_pelo_servidor.sql",
    "0004_whatsapp_ia.sql",
    "0005_papel_do_servidor.sql",
    "0006_indices_da_leitura.sql",
    "0007_perfil_administrativo.sql",
    "0008_login_por_pessoa.sql",
    "0009_pessoas.sql",
    "0010_quadros.sql",
    "0011_contratacoes.sql",
    "0012_documentos.sql",
    "0013_assinaturas.sql",
    "0014_centros_de_custo.sql",
    "0015_banco_de_senhas.sql",
    "0016_senhas_tipo_dono_login.sql",
    "0017_notas_fiscais.sql",
  ])
    await db.exec(readFileSync(`supabase/migrations/${m}`, "utf8"));
  for (const id of [SOCIO, LOCACAO, CORRETOR, INATIVO, SEM_CONVITE]) await db.exec(`insert into auth.users values ('${id}')`);
  await db.exec(`insert into public.usuarios (id, nome, email, perfil, ativo) values
    ('${SOCIO}', 'S', 's@x', 'socios', true), ('${LOCACAO}', 'L', 'l@x', 'locacao', true), ('${CORRETOR}', 'C', 'c@x', 'corretor', true), ('${INATIVO}', 'I', 'i@x', 'socios', false)`);
}, 60000);

describe("políticas do banco", () => {
  it("cada perfil grava e lê só o que é dele", async () => {
    await grava(LOCACAO, "contratos", "c1");
    await grava(CORRETOR, "captacoes", "p1");
    await expect(grava(CORRETOR, "contratos", "c2")).rejects.toThrow(/row-level security/);
    expect(await como(CORRETOR, "select * from public.registros where colecao = 'contratos'")).toEqual([]);
    expect(await como(SOCIO, "select id from public.registros order by id")).toEqual([{ id: "c1" }, { id: "p1" }]);
  });
  it("sem convite, desativado ou sem login não vê nem grava", async () => {
    for (const q of [INATIVO, SEM_CONVITE]) {
      expect(await como(q, "select * from public.registros")).toEqual([]);
      expect(await como(q, "select * from public.usuarios")).toEqual([]);
      await expect(grava(q, "captacoes", "x")).rejects.toThrow();
    }
    await expect(como(null, "select * from public.registros")).rejects.toThrow(/permission denied/);
    await expect(como(null, "select * from public.usuarios")).rejects.toThrow(/permission denied/);
  });
  it("ninguém sobe o próprio perfil nem mexe na trilha", async () => {
    await como(CORRETOR, `update public.usuarios set perfil = 'socios' where id = '${CORRETOR}'`);
    expect(await como(SOCIO, `select perfil from public.usuarios where id = '${CORRETOR}'`)).toEqual([{ perfil: "corretor" }]);
    await expect(como(SEM_CONVITE, `insert into public.usuarios (id, nome, email, perfil) values ('${SEM_CONVITE}', 'x', 'x', 'socios')`)).rejects.toThrow(/row-level security/);
    await expect(como(SOCIO, "delete from public.auditoria")).rejects.toThrow(/permission denied/);
    await expect(como(LOCACAO, "update public.permissoes set gravar = true")).rejects.toThrow(/permission denied/);
    expect((await como<{ acao: string }>(SOCIO, "select acao from public.auditoria")).length).toBeGreaterThan(0);
  });
  it("autor vem do servidor, mesmo se o navegador mentir", async () => {
    await como(LOCACAO, `update public.registros set criado_por = '${SOCIO}', atualizado_por = '${SOCIO}' where id = 'c1'`);
    expect(await como(SOCIO, "select criado_por, atualizado_por from public.registros where id = 'c1'")).toEqual([{ criado_por: LOCACAO, atualizado_por: LOCACAO }]);
  });
  it("toda coleção que vai para o banco tem permissão definida", async () => {
    const { rows } = await db.query<{ colecao: string }>("select distinct colecao from public.permissoes");
    const esperado = [...COLECOES_BANCO.filter((c) => c !== "usuarios"), "config", "ia", "whatsapp"].sort();
    expect(rows.map((r) => r.colecao).sort()).toEqual(esperado);
  });
  it("a tabela de permissões é a mesma regra que o servidor usa (src/lib/permissao.ts)", async () => {
    const { rows } = await db.query<{ colecao: string; perfil: string }>(
      "select colecao, perfil from public.permissoes where colecao not in ('config', 'ia', 'whatsapp') and perfil <> 'socios' order by 1, 2",
    );
    const doCodigo = Object.entries(PERMISSOES).flatMap(([colecao, perfis]) => perfis.map((perfil) => ({ colecao, perfil })));
    const ordem = (x: { colecao: string; perfil: string }) => `${x.colecao}|${x.perfil}`;
    expect(rows.map(ordem).sort()).toEqual(doCodigo.map(ordem).sort());
  });
  it("financeiro abre por pessoa, não pelo perfil", async () => {
    const [COM, SEM] = ["00000000-0000-0000-0000-000000000006", "00000000-0000-0000-0000-000000000007"];
    await db.exec(`insert into auth.users values ('${COM}'), ('${SEM}')`);
    await db.exec(
      `insert into public.usuarios (id, nome, email, perfil, acessos) values ('${COM}', 'Gestor', 'g@x', 'comercial', '{financeiro}'), ('${SEM}', 'Locação', 'l2@x', 'locacao', '{}')`,
    );
    await db.exec("insert into public.registros (colecao, id, dados) values ('lancamentos', 'la1', '{}')");
    expect(await como(COM, "select id from public.registros where colecao = 'lancamentos'")).toEqual([{ id: "la1" }]);
    expect(await como(SEM, "select id from public.registros where colecao = 'lancamentos'")).toEqual([]);
    // centros de custo (e a seção de cada um): o mesmo acesso do financeiro
    await como(COM, "insert into public.registros (colecao, id, dados) values ('centrosCusto', 'cc1', '{}') returning id");
    expect(await como(SEM, "select id from public.registros where colecao = 'centrosCusto'")).toEqual([]);
    await expect(como(SEM, "insert into public.registros (colecao, id, dados) values ('centrosCusto', 'cc2', '{}') returning id")).rejects.toThrow(/row-level security/);
    // dados bancários e documentos (issue #62): o mesmo acesso de financeiro e RH; o cadastro, a locação vê
    await db.exec("insert into public.registros (colecao, id, dados) values ('fichas', 'fi1', '{}'), ('pessoas', 'pe1', '{}')");
    expect(await como(COM, "select id from public.registros where colecao = 'fichas'")).toEqual([{ id: "fi1" }]);
    expect(await como(SEM, "select id from public.registros where colecao = 'fichas'")).toEqual([]);
    expect(await como(SEM, "select id from public.registros where colecao = 'pessoas'")).toEqual([{ id: "pe1" }]);
    // notas fiscais: o mesmo acesso lê, mas só o servidor grava
    await db.exec("insert into public.registros (colecao, id, dados) values ('notasFiscais', 'nf1', '{}')");
    expect(await como(COM, "select id from public.registros where colecao = 'notasFiscais'")).toEqual([{ id: "nf1" }]);
    expect(await como(SEM, "select id from public.registros where colecao = 'notasFiscais'")).toEqual([]);
    await expect(como(COM, "insert into public.registros (colecao, id, dados) values ('notasFiscais', 'nf2', '{}') returning id")).rejects.toThrow(/row-level security/);
    await expect(como(SOCIO, "insert into public.registros (colecao, id, dados) values ('notasFiscais', 'nf3', '{}') returning id")).rejects.toThrow(/row-level security/);
    // o XML da nota fica na pasta da coleção: o mesmo acesso vê; quem não tem, não
    await db.exec("insert into storage.objects (bucket_id, name) values ('documentos', 'notasFiscais/123.xml')");
    expect(await como(COM, "select name from storage.objects where name like 'notasFiscais/%'")).toEqual([{ name: "notasFiscais/123.xml" }]);
    expect(await como(SEM, "select name from storage.objects where name like 'notasFiscais/%'")).toEqual([]);
    await db.exec("delete from storage.objects where name = 'notasFiscais/123.xml'");
    await expect(db.exec(`update public.usuarios set acessos = '{tudo}' where id = '${COM}'`)).rejects.toThrow(/check constraint/);
  });
  it("lead não entra no banco, nem pelo servidor", async () => {
    await expect(db.exec("insert into public.registros (colecao, id, dados) values ('leads', 'l9', '{}')")).rejects.toThrow(/registros_sem_leads/);
  });
  it("sem login, o servidor grava com o nome informado e a trilha guarda o nome", async () => {
    await db.exec("insert into public.registros (colecao, id, dados, quem) values ('funil', 'f1', '{}', 'Verônica')");
    const { rows } = await db.query("select criado_por, quem from public.registros where id = 'f1'");
    expect(rows).toEqual([{ criado_por: null, quem: "Verônica" }]);
    const t = await db.query("select quem_nome, acao from public.auditoria where registro = 'f1'");
    expect(t.rows).toEqual([{ quem_nome: "Verônica", acao: "insert" }]);
  });
});

describe("arquivos", () => {
  const envia = (quem: string | null, nome: string) => como(quem, `insert into storage.objects (bucket_id, name) values ('documentos', '${nome}') returning name`);
  it("bucket privado: só quem pode ver a coleção vê o arquivo", async () => {
    expect(await db.query("select public from storage.buckets where id = 'documentos'")).toMatchObject({ rows: [{ public: false }] });
    await envia(LOCACAO, "contratos/c1/contrato.pdf");
    await expect(envia(CORRETOR, "contratos/c2/x.pdf")).rejects.toThrow(/row-level security/);
    expect(await como(CORRETOR, "select name from storage.objects")).toEqual([]);
    expect(await como(SOCIO, "select name from storage.objects")).toEqual([{ name: "contratos/c1/contrato.pdf" }]);
    await expect(como(null, "select name from storage.objects")).rejects.toThrow(/permission denied/);
    for (const q of [INATIVO, SEM_CONVITE]) expect(await como(q, "select name from storage.objects")).toEqual([]);
  });
});

describe("telas por perfil", () => {
  it("decide pela tela mais específica", () => {
    expect(podeVer("corretor", "/locacao/cobrancas")).toBe(false);
    expect(podeVer("comercial", "/locacao/funil")).toBe(true);
    expect(podeVer("comercial", "/locacao")).toBe(false);
    expect(podeVer("corretor", "/")).toBe(true);
    expect(podeVer("corretor", "/leads")).toBe(true);
    expect(podeVer("locacao", "/usuarios")).toBe(false);
  });
});

describe("histórico, WhatsApp e IA", () => {
  beforeAll(async () => {
    await db.exec(`
      insert into public.atividades (origem, quem, area, texto) values ('ia', '', 'WhatsApp', 'respondeu o inquilino');
      insert into public.conversas (id, telefone, nome, ref_tipo, ref_id) values ('${ID(9)}', '62999990000', 'Cliente', 'lead_jetimob', '123456');
      insert into public.mensagens (conversa_id, wa_id, sentido, autor, tipo, texto) values ('${ID(9)}', 'wamid.1', 'entrada', 'cliente', 'texto', 'Oi');
      insert into public.ia_acoes (conversa_id, ferramenta, ref_tipo, ref_id, resumo, resultado, modelo, tokens_entrada, tokens_saida, custo)
        values ('${ID(9)}', 'cadastrar_lead', 'lead_jetimob', '123456', 'cadastrou o lead no JetImob', 'feito', 'claude', 900, 120, 0.004);
    `);
  });
  it("sem login ninguém lê; com login cada perfil vê o que é dele", async () => {
    for (const tabela of ["atividades", "conversas", "mensagens", "ia_acoes"]) await expect(como(null, `select * from public.${tabela}`)).rejects.toThrow(/permission denied/);
    expect(await como(LOCACAO, "select telefone from public.conversas")).toEqual([{ telefone: "62999990000" }]);
    expect(await como(CORRETOR, "select * from public.conversas")).toEqual([]);
    expect(await como(CORRETOR, "select * from public.mensagens")).toEqual([]);
    expect(await como(LOCACAO, "select * from public.ia_acoes")).toEqual([]);
    expect(await como(SOCIO, "select ferramenta, ref_id from public.ia_acoes")).toEqual([{ ferramenta: "cadastrar_lead", ref_id: "123456" }]);
    expect((await como(CORRETOR, "select texto from public.atividades")).length).toBe(1);
    expect(await como(SEM_CONVITE, "select * from public.atividades")).toEqual([]);
  });
  it("só o servidor grava; ninguém edita o histórico", async () => {
    await expect(como(SOCIO, "insert into public.atividades (area, texto) values ('X', 'y')")).rejects.toThrow(/permission denied/);
    await expect(como(SOCIO, "delete from public.ia_acoes")).rejects.toThrow(/permission denied/);
    await expect(como(SOCIO, "update public.mensagens set texto = 'outro'")).rejects.toThrow(/permission denied/);
  });
  it("a chave secreta do servidor grava o que o painel usa e não reescreve o histórico", async () => {
    const servidor = async (sql: string) => {
      await db.exec("begin; set local role service_role;");
      try {
        await db.exec(sql);
        await db.exec("commit");
      } catch (e) {
        await db.exec("rollback");
        throw e;
      }
    };
    await servidor("insert into public.registros (colecao, id, dados, quem) values ('contratos', 'k1', '{}', 'Painel')");
    await servidor("update public.registros set dados = '{\"a\": 1}' where id = 'k1'");
    await servidor("delete from public.registros where id = 'k1'");
    await servidor("insert into public.atividades (area, texto) values ('Locação', 'ativou o contrato')");
    await servidor(`update public.conversas set com = 'pessoa', atendente = 'Verônica' where id = '${ID(9)}'`);
    await servidor("update public.ia_acoes set resultado = 'aprovado', aprovado_por = 'Verônica'");
    await expect(servidor("update public.atividades set texto = 'outro'")).rejects.toThrow(/permission denied/);
    await expect(servidor("delete from public.atividades")).rejects.toThrow(/permission denied/);
    await expect(servidor("delete from public.ia_acoes")).rejects.toThrow(/permission denied/);
  });
  it("a mesma mensagem da Meta não entra duas vezes e telefone tem formato", async () => {
    await expect(db.exec(`insert into public.mensagens (conversa_id, wa_id, sentido, autor, tipo) values ('${ID(9)}', 'wamid.1', 'entrada', 'cliente', 'texto')`)).rejects.toThrow(
      /duplicate key/,
    );
    await expect(db.exec("insert into public.conversas (telefone) values ('+55 62 9999')")).rejects.toThrow(/check constraint/);
  });
});

describe("banco de senhas", () => {
  async function servidor<T>(sql: string): Promise<T[]> {
    await db.exec("begin; set local role service_role;");
    try {
      const r = await db.query<T>(sql);
      await db.exec("commit");
      return r.rows;
    } catch (e) {
      await db.exec("rollback");
      throw e;
    }
  }
  const um = async <T>(sql: string) => (await servidor<T>(sql))[0];

  it("o navegador não lê a tabela nem chama as funções, nem logado", async () => {
    for (const q of [SOCIO, LOCACAO, null]) {
      await expect(como(q, "select * from public.senhas")).rejects.toThrow(/permission denied/);
      await expect(como(q, "select * from public.senhas_quem_apaga")).rejects.toThrow(/permission denied/);
      await expect(como(q, "select public.senha_ver(gen_random_uuid())")).rejects.toThrow(/permission denied/);
      await expect(como(q, "select public.senha_criar('x', 'y', '', 'z', 'outro', '', 'sarto', '')")).rejects.toThrow(/permission denied/);
    }
  });
  it("cadastra, mostra e muda pelo servidor; a senha fica fora da tabela", async () => {
    const { id } = await um<{ id: string }>("select public.senha_criar('  Porta da frente ', 'segredo-1', 'tem alarme', 'S', 'porta', ' ', 'sarto', 'some') as id");
    const linha = await um<{ nome: string; obs: string; criado_por: string }>(`select * from public.senhas where id = '${id}'`);
    expect(linha).toMatchObject({ nome: "Porta da frente", obs: "tem alarme", criado_por: "S", tipo: "porta", login: "", dono_tipo: "sarto", dono: "" });
    expect(JSON.stringify(linha)).not.toContain("segredo-1");
    expect(await um(`select public.senha_ver('${id}') as s`)).toEqual({ s: "segredo-1" });
    // sem senha nova, muda só nome e observação
    expect(await um(`select public.senha_mudar('${id}', 'Alarme', null, '', 'L', 'alarme', ' cod-7 ', 'pessoa', ' Pessoa A ') as ok`)).toEqual({ ok: true });
    expect(await um(`select public.senha_ver('${id}') as s`)).toEqual({ s: "segredo-1" });
    expect(await um(`select tipo, login, dono_tipo, dono from public.senhas where id = '${id}'`)).toEqual({
      tipo: "alarme",
      login: "cod-7",
      dono_tipo: "pessoa",
      dono: "Pessoa A",
    });
    expect(await um(`select public.senha_mudar('${id}', 'Porta', 'segredo-2', '', 'L', 'porta', '', 'setor', 'Financeiro') as ok`)).toEqual({ ok: true });
    expect(await um(`select public.senha_ver('${id}') as s`)).toEqual({ s: "segredo-2" });
    expect(await um(`select atualizado_por from public.senhas where id = '${id}'`)).toEqual({ atualizado_por: "L" });
    expect(await um("select public.senha_mudar(gen_random_uuid(), 'x', 'y', '', 'L', 'outro', '', 'sarto', '') as ok")).toEqual({ ok: false });
    await expect(servidor("select public.senha_criar('   ', 'x', '', 'S', 'outro', '', 'sarto', '')")).rejects.toThrow(/check constraint/);
    // tipo fora da lista e setor ou pessoa sem nome o banco recusa, mesmo que a rota deixe passar
    await expect(servidor("select public.senha_criar('x', 'x', '', 'S', 'qualquer', '', 'sarto', '')")).rejects.toThrow(/check constraint/);
    await expect(servidor("select public.senha_criar('x', 'x', '', 'S', 'outro', '', 'pessoa', '  ')")).rejects.toThrow(/check constraint/);
    await expect(servidor("select public.senha_criar('x', 'x', '', 'S', 'outro', '', 'chefe', 'A')")).rejects.toThrow(/check constraint/);
  });
  it("só quem está na lista, com conta ativa, apaga; o segredo sai junto", async () => {
    const { id } = await um<{ id: string }>("select public.senha_criar('Google', 'g-1', '', 'S', 'google', '', 'sarto', '') as id");
    const segredo = (await um<{ segredo: string }>(`select segredo from public.senhas where id = '${id}'`)).segredo;
    // sócio fora da lista não apaga
    expect(await um(`select public.pode_apagar_senhas('${SOCIO}') as ok`)).toEqual({ ok: false });
    expect(await um(`select public.senha_apagar('${id}', '${SOCIO}') as ok`)).toEqual({ ok: false });
    // conta desativada na lista também não
    await db.exec(`insert into public.senhas_quem_apaga values ('${INATIVO}'), ('${LOCACAO}')`);
    expect(await um(`select public.senha_apagar('${id}', '${INATIVO}') as ok`)).toEqual({ ok: false });
    expect(await um(`select count(*)::int as n from public.senhas where id = '${id}'`)).toEqual({ n: 1 });
    expect(await um(`select public.pode_apagar_senhas('${LOCACAO}') as ok`)).toEqual({ ok: true });
    expect(await um(`select public.senha_apagar('${id}', '${LOCACAO}') as ok`)).toEqual({ ok: true });
    expect(await um(`select count(*)::int as n from public.senhas where id = '${id}'`)).toEqual({ n: 0 });
    expect((await db.query(`select count(*)::int as n from vault.secrets where id = '${segredo}'`)).rows).toEqual([{ n: 0 }]);
    expect(await um(`select public.senha_apagar('${id}', '${LOCACAO}') as ok`)).toEqual({ ok: false });
  });
});
