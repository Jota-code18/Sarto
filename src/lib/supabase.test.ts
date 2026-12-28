import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { montarDossie, parteDoNegocio } from "./certidoes";
import { certidoesSoltas, dossieDe, dossieQueRecebe, levarAoDossie } from "./dossieLocacao";
import { areasVisiveis } from "./fin/acesso";
import { titulosDaComissao } from "./fin/comissao";
import { PLANO } from "./fin/plano";
import { MODELOS_PROVISORIOS } from "./modelos";
import { colecaoDaLinha, PERMISSOES, posso, possoMudar } from "./permissao";
import { COLECOES_BANCO } from "./sincronia";
import { podeVer } from "./telas";
import type { Contrato, Documento, Dossie, Empreendimento, Perfil, ReservaLancamento } from "./tipos";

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
    "0018_livro_financeiro.sql",
    "0019_titulo_inteiro.sql",
    "0020_empreendimentos.sql",
    "0021_reservas_lancamentos.sql",
    "0022_modelos_comercial.sql",
    "0023_comissao_lancamento.sql",
    "0024_ritmo_lancamentos.sql",
    "0025_faturas_boletos_emails.sql",
    "0026_certidoes_no_dossie.sql",
    "0027_despejos.sql",
    "0028_notificacao_e_acordo.sql",
    "0029_token_de_ia.sql",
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
    // os modelos do despejo já vêm da migração
    expect(await como(SOCIO, "select id from public.registros where colecao <> 'modelos' order by id")).toEqual([{ id: "c1" }, { id: "p1" }]);
  });
  it("o token de uma IA não lê nem grava direto no banco, nem o de um sócio", async () => {
    const ia = `set local request.jwt.claims = '{"client_id": "app"}';`;
    const comIa = async (sql: string) => {
      await db.exec(`begin; set local role authenticated; set local test.uid = '${SOCIO}'; ${ia}`);
      try {
        return (await db.query(sql)).rows;
      } finally {
        await db.exec("rollback");
      }
    };
    expect((await como(SOCIO, "select id from public.registros")).length).toBeGreaterThan(0);
    for (const t of ["registros", "usuarios", "permissoes", "atividades", "fin_contas"]) expect(await comIa(`select * from public.${t}`), t).toEqual([]);
    await expect(comIa("insert into public.registros (colecao, id, dados) values ('contratos', 'ia', '{}')")).rejects.toThrow();
    // tabela nova com política de leitura precisa da trava também
    const semTrava = await db.query(`select p.tablename from pg_policies p where p.schemaname in ('public', 'storage') and p.permissive = 'PERMISSIVE'
      and not exists (select 1 from pg_policies r where r.schemaname = p.schemaname and r.tablename = p.tablename and r.permissive = 'RESTRICTIVE' and r.policyname like '%sem_ia')`);
    expect(semTrava.rows).toEqual([]);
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
  it("comercial lê o modelo de contrato, com o Word, e não muda", async () => {
    const IGOR = "00000000-0000-0000-0000-000000000008";
    await db.exec(`insert into auth.users values ('${IGOR}')`);
    await db.exec(`insert into public.usuarios (id, nome, email, perfil) values ('${IGOR}', 'Comercial', 'co@x', 'comercial')`);
    await db.exec("insert into public.registros (colecao, id, dados) values ('modelos', 'mo1', '{}')");
    await db.exec("insert into storage.objects (bucket_id, name) values ('documentos', 'modelos/abc123.docx')");
    expect(await como(IGOR, "select id from public.registros where colecao = 'modelos' and id = 'mo1'")).toEqual([{ id: "mo1" }]);
    expect(await como(IGOR, "select name from storage.objects where name like 'modelos/%'")).toEqual([{ name: "modelos/abc123.docx" }]);
    await expect(grava(IGOR, "modelos", "mo2")).rejects.toThrow(/row-level security/);
    expect(await como(IGOR, "update public.registros set dados = '{\"corpo\":\"x\"}' where id = 'mo1' returning id")).toEqual([]);
    expect(await como(CORRETOR, "select id from public.registros where colecao = 'modelos'")).toEqual([]);
    await db.exec("delete from storage.objects where name = 'modelos/abc123.docx'; delete from public.registros where id = 'mo1'");
  });
  it("jurídico conduz o despejo e lê o contrato e as faturas dele, sem mudar", async () => {
    const GABI = "00000000-0000-0000-0000-000000000010";
    await db.exec(`insert into auth.users values ('${GABI}')`);
    await db.exec(`insert into public.usuarios (id, nome, email, perfil) values ('${GABI}', 'Jurídico', 'ju@x', 'juridico')`);
    const LE = ["contratos", "cobrancas", "contasInquilino"];
    for (const c of LE) {
      await db.exec(`insert into public.registros (colecao, id, dados) values ('${c}', 'dj1', '{}')`);
      expect(await como(GABI, `select id from public.registros where colecao = '${c}' and id = 'dj1'`)).toEqual([{ id: "dj1" }]);
      await expect(grava(GABI, c, "dj2")).rejects.toThrow(/row-level security/);
      expect(await como(GABI, `update public.registros set dados = '{"x":1}' where colecao = '${c}' and id = 'dj1' returning id`)).toEqual([]);
      expect(await como(GABI, `delete from public.registros where colecao = '${c}' and id = 'dj1' returning id`)).toEqual([]);
      expect(posso({ perfil: "juridico", acessos: [] }, c, false)).toBe(true);
      expect(posso({ perfil: "juridico", acessos: [] }, c, true)).toBe(false);
    }
    // o dinheiro do proprietário continua fora
    await db.exec("insert into public.registros (colecao, id, dados) values ('repasses', 'dj1', '{}')");
    expect(await como(GABI, "select id from public.registros where colecao = 'repasses'")).toEqual([]);
    for (const q of [GABI, LOCACAO]) await grava(q, "despejos", `dp${q.at(-1)}`);
    expect(await como(GABI, "select id from public.registros where colecao = 'despejos' order by id")).toEqual([{ id: "dp0" }, { id: "dp2" }]);
    expect(await como(CORRETOR, "select id from public.registros where colecao = 'despejos'")).toEqual([]);
    await expect(grava(CORRETOR, "despejos", "dp9")).rejects.toThrow(/row-level security/);
    await db.exec("delete from public.registros where id = 'dj1' or colecao = 'despejos'");
  });
  it("texto e assinatura do despejo seguem o acesso do caso, não o da minuta", async () => {
    const [CO, JU, AD] = ["00000000-0000-0000-0000-000000000012", "00000000-0000-0000-0000-000000000013", "00000000-0000-0000-0000-000000000014"];
    await db.exec(`insert into auth.users values ('${CO}'), ('${JU}'), ('${AD}')`);
    await db.exec(
      `insert into public.usuarios (id, nome, email, perfil) values ('${CO}', 'Co', 'co2@x', 'comercial'), ('${JU}', 'Ju', 'ju2@x', 'juridico'), ('${AD}', 'Ad', 'ad2@x', 'administrativo')`,
    );
    const nova = (q: string, id: string, dados: object, colecao = "minutas") =>
      como<{ id: string }>(q, `insert into public.registros (colecao, id, dados) values ('${colecao}', '${id}', '${JSON.stringify(dados)}') returning id`);
    const muda = (q: string, id: string, dados: object) =>
      como(q, `update public.registros set dados = '${JSON.stringify(dados)}' where colecao = 'minutas' and id = '${id}' returning id`);
    const ve = (q: string, colecao: string) => como<{ id: string }>(q, `select id from public.registros where colecao = '${colecao}' order by id`);
    const caso = { despejoId: "dp1", corpo: "dívida" };

    await nova(LOCACAO, "mi-caso", caso);
    await nova(CO, "mi-venda", { corpo: "venda" });
    await db.exec(`insert into public.registros (colecao, id, dados) values ('assinaturas', 'as-caso', '${JSON.stringify(caso)}'), ('assinaturas', 'as-venda', '{}')`);

    // comercial: só a minuta e a assinatura que não são de despejo
    expect(await ve(CO, "minutas")).toEqual([{ id: "mi-venda" }]);
    expect(await ve(CO, "assinaturas")).toEqual([{ id: "as-venda" }]);
    await expect(nova(CO, "mi-x", caso)).rejects.toThrow(/row-level security/);
    expect(await muda(CO, "mi-caso", { corpo: "x" })).toEqual([]);
    await expect(muda(CO, "mi-venda", caso)).rejects.toThrow(/row-level security/);
    expect(await como(CO, "delete from public.registros where id = 'mi-caso' returning id")).toEqual([]);

    // quem conduz o caso lê e muda o texto dele; o administrativo não ganha as outras minutas
    for (const q of [LOCACAO, JU]) expect(await ve(q, "minutas")).toEqual([{ id: "mi-caso" }, { id: "mi-venda" }]);
    expect(await ve(AD, "minutas")).toEqual([{ id: "mi-caso" }]);
    expect(await ve(AD, "assinaturas")).toEqual([{ id: "as-caso" }]);
    for (const q of [LOCACAO, JU, AD]) expect(await muda(q, "mi-caso", { ...caso, corpo: q })).toEqual([{ id: "mi-caso" }]);
    await expect(nova(AD, "mi-y", { corpo: "contrato" })).rejects.toThrow(/row-level security/);
    // tirar o vínculo mostraria a dívida a mais gente: o administrativo não consegue
    await expect(muda(AD, "mi-caso", { corpo: "solta" })).rejects.toThrow(/row-level security/);

    // a assinatura continua só com o servidor, com ou sem caso
    for (const q of [LOCACAO, JU, AD, SOCIO]) await expect(nova(q, "as-z", caso, "assinaturas")).rejects.toThrow(/row-level security/);
    expect(await ve(CORRETOR, "minutas")).toEqual([]);

    // a mesma regra no servidor
    const quem = (perfil: Perfil) => ({ perfil, acessos: [] });
    expect(colecaoDaLinha("minutas", caso)).toBe("despejos");
    expect(colecaoDaLinha("minutas", { corpo: "" })).toBe("minutas");
    expect(colecaoDaLinha("contratos", caso)).toBe("contratos");
    expect(possoMudar(quem("comercial"), { colecao: "minutas", dados: caso })).toBe(false);
    expect(possoMudar(quem("comercial"), { colecao: "minutas", dados: {} })).toBe(true);
    expect(possoMudar(quem("administrativo"), { colecao: "minutas", dados: caso })).toBe(true);
    expect(possoMudar(quem("administrativo"), { colecao: "minutas", dados: {} })).toBe(false);
    expect(possoMudar(quem("juridico"), { colecao: "assinaturas", dados: caso })).toBe(false);
    // apagar vem sem os dados: passa quem grava um dos dois lados, e a rota olha a linha guardada
    for (const [p, pode] of [
      ["comercial", true],
      ["administrativo", true],
      ["marketing", false],
      ["corretor", false],
    ] as const)
      expect(possoMudar(quem(p), { colecao: "minutas" })).toBe(pode);
    await db.exec("delete from public.registros where id in ('mi-caso', 'mi-venda', 'as-caso', 'as-venda')");
  });
  it("quem abre o caso lê os modelos, com o texto igual ao do painel, e só o jurídico muda", async () => {
    const doDespejo = MODELOS_PROVISORIOS.filter((m) => ["mod_notificacao", "mod_acordo"].includes(m.id));
    expect(doDespejo).toHaveLength(2);
    const linhas = await como<{ id: string; dados: { nome: string; grupo: string; corpo: string; validado?: unknown } }>(
      LOCACAO,
      "select id, dados from public.registros where colecao = 'modelos'",
    );
    for (const m of doDespejo) {
      const l = linhas.find((x) => x.id === m.id)?.dados;
      expect({ nome: l?.nome, grupo: l?.grupo, corpo: l?.corpo }).toEqual({ nome: m.nome, grupo: m.grupo, corpo: m.corpo });
      // a advogada ainda não conferiu
      expect(l?.validado).toBeUndefined();
    }
    await expect(grava(LOCACAO, "modelos", "mo9")).rejects.toThrow(/row-level security/);
    expect(await como(LOCACAO, "update public.registros set dados = '{}' where id = 'mod_acordo' returning id")).toEqual([]);
  });
  it("comprovante do envio fica com quem vê o caso", async () => {
    await como(LOCACAO, "insert into storage.objects (bucket_id, name) values ('documentos', 'despejos/dp1/ar.pdf') returning name");
    expect(await como(LOCACAO, "select name from storage.objects where name like 'despejos/%'")).toEqual([{ name: "despejos/dp1/ar.pdf" }]);
    expect(await como(CORRETOR, "select name from storage.objects where name like 'despejos/%'")).toEqual([]);
    await db.exec("delete from storage.objects where name = 'despejos/dp1/ar.pdf'");
  });
  it("administrativo lê o dossiê de certidões e não muda", async () => {
    const ADM = "00000000-0000-0000-0000-000000000009";
    await db.exec(`insert into auth.users values ('${ADM}')`);
    await db.exec(`insert into public.usuarios (id, nome, email, perfil) values ('${ADM}', 'Adm', 'adm@x', 'administrativo')`);
    await db.exec("insert into public.registros (colecao, id, dados) values ('dossies', 'do1', '{}')");
    await db.exec("insert into storage.objects (bucket_id, name) values ('documentos', 'dossies/abc123.pdf')");
    expect(await como(ADM, "select id from public.registros where colecao = 'dossies'")).toEqual([{ id: "do1" }]);
    expect(await como(ADM, "select name from storage.objects where name like 'dossies/%'")).toEqual([{ name: "dossies/abc123.pdf" }]);
    await expect(grava(ADM, "dossies", "do2")).rejects.toThrow(/row-level security/);
    expect(await como(ADM, "update public.registros set dados = '{\"titulo\":\"x\"}' where id = 'do1' returning id")).toEqual([]);
    expect(await como(CORRETOR, "select id from public.registros where colecao = 'dossies'")).toEqual([]);
    // boletos e e-mails: quem cuida da locação lê, e nem os sócios gravam pelo navegador
    await db.exec("insert into public.registros (colecao, id, dados) values ('boletos', 'bo1', '{}'), ('emails', 'em1', '{}')");
    for (const q of [ADM, LOCACAO, SOCIO]) {
      expect(await como(q, "select id from public.registros where colecao in ('boletos', 'emails') order by id")).toEqual([{ id: "bo1" }, { id: "em1" }]);
      await expect(grava(q, "boletos", "bo2")).rejects.toThrow(/row-level security/);
      await expect(grava(q, "emails", "em2")).rejects.toThrow(/row-level security/);
      await expect(como(q, "select public.email_evento('em1', 'lido', 'x')")).rejects.toThrow(/permission denied/);
    }
    expect(await como(CORRETOR, "select id from public.registros where colecao in ('boletos', 'emails')")).toEqual([]);
    await db.exec("delete from storage.objects where name = 'dossies/abc123.pdf'; delete from public.registros where id in ('do1', 'bo1', 'em1')");
  });
  it("aviso do e-mail fora de ordem ou repetido não volta a situação nem repete o histórico", async () => {
    await db.exec(`insert into public.registros (colecao, id, dados) values ('emails', 'em9', '{"situacao":"na_fila","eventos":[]}')`);
    const evento = async (s: string, em: string, prov: string | null = null, motivo: string | null = null) =>
      (await db.query<{ email_evento: boolean }>("select public.email_evento('em9', $1, $2, $3, $4)", [s, em, prov, motivo])).rows[0].email_evento;
    const ler = async () =>
      (
        await db.query<{ dados: { situacao: string; provedorId?: string; motivo?: string; eventos: { situacao: string }[] } }>(
          "select dados from public.registros where id = 'em9'",
        )
      ).rows[0].dados;
    expect(await evento("lido", "3")).toBe(true);
    expect(await evento("enviado", "1", "prov-1")).toBe(true);
    expect(await evento("entregue", "2")).toBe(true);
    expect(await evento("entregue", "2")).toBe(true);
    expect(await ler()).toMatchObject({ situacao: "lido", provedorId: "prov-1" });
    expect((await ler()).eventos.map((e) => e.situacao)).toEqual(["lido", "enviado", "entregue"]);
    // devolvido e spam valem mais do que lido
    await evento("devolvido", "4", null, "caixa cheia");
    expect(await ler()).toMatchObject({ situacao: "devolvido", motivo: "caixa cheia" });
    await evento("spam", "5");
    await evento("lido", "6");
    expect((await ler()).situacao).toBe("spam");
    expect(await evento("inventado", "7")).toBe(false);
    for (let i = 10; i < 60; i++) await evento("lido", String(i));
    expect((await ler()).eventos).toHaveLength(30);
    expect((await db.query<{ email_evento: boolean }>("select public.email_evento('nao-existe', 'lido', '1')")).rows[0].email_evento).toBe(false);
    await db.exec("delete from public.registros where id = 'em9'");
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

describe("livro do financeiro (0018)", () => {
  const LOC_FIN = "00000000-0000-0000-0000-000000000018";
  const COM_FIN = "00000000-0000-0000-0000-000000000019";
  const ADM = "00000000-0000-0000-0000-000000000020";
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
  /** Vários comandos de uma vez, como o servidor numa transação só */
  async function servidorVarios(sql: string) {
    await db.exec("begin; set local role service_role;");
    try {
      await db.exec(sql);
      await db.exec("commit");
    } catch (e) {
      await db.exec("rollback");
      throw e;
    }
  }
  const lancar = (evento: Record<string, unknown>) => servidor<{ id: string }>(`select public.fin_lancar('${JSON.stringify(evento)}'::jsonb) as id`);
  const ev = (x: Record<string, unknown> = {}) => ({
    tipo: "ajuste",
    data: "2026-12-05",
    competencia: "2026-12",
    descricao: "teste",
    area: "administrativo",
    por: "S",
    partidas: [
      { contaId: "banco:a", valor: 1000 },
      { contaId: "receitas-diversas", valor: -1000 },
    ],
    ...x,
  });

  beforeAll(async () => {
    await db.exec(`insert into auth.users values ('${LOC_FIN}'), ('${COM_FIN}'), ('${ADM}')`);
    await db.exec(`insert into public.usuarios (id, nome, email, perfil, ativo, acessos) values
      ('${LOC_FIN}', 'Loc', 'lf@x', 'locacao', true, '{financeiro}'), ('${COM_FIN}', 'Com', 'cf@x', 'comercial', true, '{financeiro}'), ('${ADM}', 'Adm', 'ad@x', 'administrativo', true, '{}')`);
    await servidorVarios(`insert into public.fin_contas (id, nome, natureza, grupo, tipo) values
      ('banco:a', 'Banco A', 'ativo', 'Disponível', 'banco'), ('banco:b', 'Banco B', 'ativo', 'Disponível', 'banco'),
      ('sistemas', 'Sistemas', 'despesa', 'Administrativas', 'comum'), ('receitas-diversas', 'Receitas diversas', 'receita', 'Outras receitas', 'comum'),
      ('taxa-administracao', 'Taxa de administração', 'receita', 'Locação', 'comum'), ('proprietario:p1', 'Proprietário 1', 'passivo', 'Valores a repassar', 'terceiros')`);
  });

  it("evento que fecha em zero entra; desequilibrado ou com uma conta só, não", async () => {
    const [{ id }] = await lancar(ev());
    expect(await servidor(`select conta_id, valor from public.fin_partidas where evento_id = '${id}' order by valor`)).toEqual([
      { conta_id: "receitas-diversas", valor: -1000 },
      { conta_id: "banco:a", valor: 1000 },
    ]);
    await expect(
      lancar(
        ev({
          partidas: [
            { contaId: "banco:a", valor: 1000 },
            { contaId: "receitas-diversas", valor: -900 },
          ],
        }),
      ),
    ).rejects.toThrow(/desequilibrado/);
    await expect(lancar(ev({ partidas: [{ contaId: "banco:a", valor: 1000 }] }))).rejects.toThrow(/desequilibrado/);
    // evento sem partida nenhuma também não fecha
    await expect(servidor("insert into public.fin_eventos (tipo, data, competencia, area) values ('ajuste', '2026-12-05', '2026-12-01', 'administrativo')")).rejects.toThrow(
      /desequilibrado/,
    );
  });
  it("o livro não muda nem pelo servidor, nem por quem administra o banco: correção é estorno", async () => {
    await expect(servidor("update public.fin_partidas set valor = 5")).rejects.toThrow(/permission denied/);
    await expect(servidor("delete from public.fin_eventos")).rejects.toThrow(/permission denied/);
    await expect(db.exec("update public.fin_partidas set valor = 5")).rejects.toThrow(/não muda/);
    await expect(db.exec("delete from public.fin_eventos")).rejects.toThrow(/não muda/);
    const [{ id }] = await lancar(ev({ descricao: "errado" }));
    await lancar({ ...ev(), tipo: "estorno", estorna: id, partidas: ev().partidas.map((p) => ({ ...p, valor: -p.valor })) });
    await expect(lancar({ ...ev(), tipo: "estorno", estorna: id })).rejects.toThrow(/duplicate key/);
  });
  it("a mesma chave não entra duas vezes: devolve o evento que já existe", async () => {
    const [a] = await lancar(ev({ chave: "banco-123" }));
    const [b] = await lancar(
      ev({
        chave: "banco-123",
        partidas: [
          { contaId: "banco:a", valor: 7 },
          { contaId: "receitas-diversas", valor: -7 },
        ],
      }),
    );
    expect(b.id).toBe(a.id);
    expect(await servidor("select count(*)::int as n from public.fin_eventos where chave = 'banco-123'")).toEqual([{ n: 1 }]);
  });
  it("título: as partes somam o valor; a baixa quita uma vez só e o estorno reabre", async () => {
    await expect(
      servidorVarios(`insert into public.fin_titulos (id, lado, descricao, area, valor, vencimento, competencia) values ('tx', 'pagar', 'X', 'administrativo', 1000, '2026-12-10', '2026-12-01');
        insert into public.fin_titulo_partes values ('tx', 'sistemas', 900)`),
    ).rejects.toThrow(/somam 900/);
    await servidorVarios(`insert into public.fin_titulos (id, lado, descricao, area, valor, vencimento, competencia, aprovado_em, aprovado_por) values ('t1', 'pagar', 'Sistema', 'administrativo', 1000, '2026-12-10', '2026-12-01', now(), 'S');
      insert into public.fin_titulo_partes values ('t1', 'sistemas', 1000)`);
    const baixa = ev({
      tipo: "baixa",
      tituloId: "t1",
      partidas: [
        { contaId: "sistemas", valor: 1000 },
        { contaId: "banco:a", valor: -1000 },
      ],
    });
    const [{ id }] = await lancar(baixa);
    expect(await servidor("select situacao from public.fin_titulos where id = 't1'")).toEqual([{ situacao: "quitado" }]);
    await expect(lancar(baixa)).rejects.toThrow(/não está em aberto/);
    await expect(servidor("update public.fin_titulos set valor = 5 where id = 't1'")).rejects.toThrow(/estorne a baixa/);
    await expect(servidor("update public.fin_titulo_partes set valor = 5 where titulo_id = 't1'")).rejects.toThrow(/estorne a baixa/);
    await lancar({ ...baixa, tipo: "estorno", estorna: id, partidas: baixa.partidas.map((p) => ({ ...p, valor: -p.valor })) });
    expect(await servidor("select situacao from public.fin_titulos where id = 't1'")).toEqual([{ situacao: "aberto" }]);
  });
  it("mês fechado não recebe lançamento, nem pelo caixa nem pelo resultado, e não reabre", async () => {
    await servidor("insert into public.fin_fechamento (ate, por) values ('2026-11-01', 'S')");
    await expect(lancar(ev({ data: "2026-11-30" }))).rejects.toThrow(/Mês fechado/);
    await expect(lancar(ev({ competencia: "2026-11" }))).rejects.toThrow(/Mês fechado/);
    // conta de novembro paga em dezembro: entra em dezembro, referente a novembro
    const [{ id }] = await lancar(ev({ data: "2026-12-02", competencia: "2026-12", referente: "2026-11" }));
    expect(await servidor(`select referente::text from public.fin_eventos where id = '${id}'`)).toEqual([{ referente: "2026-11-01" }]);
    await expect(servidor("update public.fin_fechamento set ate = '2026-10-01'")).rejects.toThrow(/não reabre/);
    await expect(servidor("delete from public.fin_fechamento")).rejects.toThrow(/permission denied/);
    await expect(db.exec("delete from public.fin_fechamento")).rejects.toThrow(/não reabre/);
  });
  it("extrato: a mesma linha do banco não entra duas vezes e só a conciliação muda", async () => {
    await servidor("insert into public.fin_extrato (conta_id, data, valor, texto, id_externo) values ('banco:a', '2026-12-03', -500, 'Pix enviado', 'x1')");
    await expect(servidor("insert into public.fin_extrato (conta_id, data, valor, id_externo) values ('banco:a', '2026-12-03', -500, 'x1')")).rejects.toThrow(/duplicate key/);
    await expect(servidor("update public.fin_extrato set valor = -400 where id_externo = 'x1'")).rejects.toThrow(/só a conciliação/);
    await expect(servidor("delete from public.fin_extrato where id_externo = 'x1'")).rejects.toThrow(/permission denied/);
    await expect(db.exec("delete from public.fin_extrato where id_externo = 'x1'")).rejects.toThrow(/só a conciliação/);
    const [{ id }] = await lancar(
      ev({
        partidas: [
          { contaId: "sistemas", valor: 500 },
          { contaId: "banco:a", valor: -500 },
        ],
      }),
    );
    await servidor(`update public.fin_extrato set evento_id = '${id}' where id_externo = 'x1'`);
  });
  it("o navegador só lê, e cada um a sua área", async () => {
    await servidorVarios(`insert into public.fin_titulos (id, lado, descricao, area, valor, vencimento, competencia) values
        ('tl', 'receber', 'Aluguel', 'locacao', 500, '2026-12-10', '2026-12-01'), ('tv', 'receber', 'Comissão', 'vendas', 700, '2026-12-10', '2026-12-01');
      insert into public.fin_titulo_partes values ('tl', 'proprietario:p1', 500), ('tv', 'receitas-diversas', 700)`);
    const titulos = (q: string) => como<{ id: string }>(q, "select id from public.fin_titulos where id in ('tl', 'tv', 't1') order by id");
    expect(await titulos(SOCIO)).toEqual([{ id: "t1" }, { id: "tl" }, { id: "tv" }]);
    expect(await titulos(ADM)).toEqual([{ id: "t1" }, { id: "tl" }, { id: "tv" }]);
    expect(await titulos(LOC_FIN)).toEqual([{ id: "tl" }]);
    expect(await titulos(COM_FIN)).toEqual([{ id: "tv" }]);
    expect(await titulos(LOCACAO)).toEqual([]);
    expect(await titulos(CORRETOR)).toEqual([]);
    // as partes seguem o título; o extrato só quem vê tudo
    expect(await como(LOC_FIN, "select titulo_id from public.fin_titulo_partes where titulo_id in ('tl', 'tv')")).toEqual([{ titulo_id: "tl" }]);
    expect(await como(LOC_FIN, "select id from public.fin_extrato")).toEqual([]);
    expect((await como(SOCIO, "select id from public.fin_extrato")).length).toBe(1);
    // eventos da área administrativa não aparecem para a locação
    expect(await como(LOC_FIN, "select id from public.fin_eventos")).toEqual([]);
    expect((await como(SOCIO, "select id from public.fin_eventos")).length).toBeGreaterThan(0);
    // ninguém grava pelo navegador, nem sócio
    await expect(como(SOCIO, "insert into public.fin_contas (id, nome, natureza, grupo) values ('x', 'X', 'receita', 'Vendas')")).rejects.toThrow(/permission denied/);
    await expect(como(SOCIO, "update public.fin_titulos set valor = 1")).rejects.toThrow(/permission denied/);
    await expect(como(SOCIO, `select public.fin_lancar('${JSON.stringify(ev())}'::jsonb)`)).rejects.toThrow(/permission denied/);
    await expect(como(null, "select id from public.fin_titulos")).rejects.toThrow(/permission denied/);
  });
  it("a regra de área do banco é a mesma do código (src/lib/fin/acesso.ts)", async () => {
    const casos = [
      [SOCIO, "socios", []],
      [ADM, "administrativo", []],
      [LOC_FIN, "locacao", ["financeiro"]],
      [COM_FIN, "comercial", ["financeiro"]],
      [LOCACAO, "locacao", []],
      [CORRETOR, "corretor", []],
    ] as const;
    for (const [id, perfil, acessos] of casos) {
      const [{ areas }] = await como<{ areas: string[] }>(id, "select public.fin_areas() as areas");
      expect(areas, perfil).toEqual(areasVisiveis(perfil, [...acessos]));
    }
    for (const q of [INATIVO, SEM_CONVITE]) expect(await como(q, "select public.fin_areas() as areas")).toEqual([{ areas: [] }]);
  });
  it("o título nasce inteiro numa transação; a vez de um compromisso não entra duas vezes (0019)", async () => {
    const gravar = (t: Record<string, unknown>) => servidor<{ id: string | null }>(`select public.fin_gravar_titulo('${JSON.stringify(t)}'::jsonb) as id`);
    const t = {
      id: "nt1",
      lado: "pagar",
      descricao: "Sistema",
      area: "administrativo",
      quem: { id: "p1", nome: "Fornecedor" },
      valor: 2000,
      partes: [{ contaId: "sistemas", valor: 2000 }],
      vencimento: "2026-12-15",
      competencia: "2026-12",
      aprovado: { em: "2026-12-01T10:00:00Z", por: "S" },
      vinculos: [{ tipo: "pessoa", id: "p1" }],
      por: "S",
    };
    expect(await gravar(t)).toEqual([{ id: "nt1" }]);
    expect(await servidor("select quem_nome, competencia::text, aprovado_por from public.fin_titulos where id = 'nt1'")).toEqual([
      { quem_nome: "Fornecedor", competencia: "2026-12-01", aprovado_por: "S" },
    ]);
    expect(await servidor("select tipo, ref_id from public.fin_vinculos where titulo_id = 'nt1'")).toEqual([{ tipo: "pessoa", ref_id: "p1" }]);
    // partes que não somam o valor: nada entra
    await expect(gravar({ ...t, id: "nt2", partes: [{ contaId: "sistemas", valor: 1500 }] })).rejects.toThrow(/somam 1500/);
    expect(await servidor("select count(*)::int as n from public.fin_titulos where id = 'nt2'")).toEqual([{ n: 0 }]);
    // a mesma vez de um compromisso, gravada de novo, não duplica
    await servidor(
      `insert into public.fin_compromissos (id, lado, descricao, area, conta_id, valor, freq, inicio) values ('cp1', 'pagar', 'Sistema', 'administrativo', 'sistemas', 2000, 'mensal', '2026-12-15')`,
    );
    const vez = { ...t, id: "cp1.1", compromissoId: "cp1", vez: 1, vinculos: [] };
    expect(await gravar(vez)).toEqual([{ id: "cp1.1" }]);
    expect(await gravar({ ...vez, id: "outro-id" })).toEqual([{ id: null }]);
    expect(await servidor("select count(*)::int as n from public.fin_titulos where compromisso_id = 'cp1'")).toEqual([{ n: 1 }]);
    await expect(como(SOCIO, `select public.fin_gravar_titulo('${JSON.stringify({ ...t, id: "nt3" })}'::jsonb)`)).rejects.toThrow(/permission denied/);
  });
  it("a comissão do lançamento entra inteira, uma vez só, e o cancelamento leva só o que falta receber (0023)", async () => {
    const venda = {
      reserva: { id: "rc1", unidade: "702", colunas: ["Valor final"], valores: [200000] } as unknown as ReservaLancamento,
      empreendimento: { id: "e1", nome: "Torre Teste", incorporadora: "Construtora Teste" } as unknown as Empreendimento,
      corretor: { id: "c1", nome: "Corretora Teste" },
    };
    const titulos = titulosDaComissao(venda, 3, "2027-01-10", []).map((t) => ({ ...t, por: "S" }));
    const gravar = (ts: unknown[]) => servidor<{ n: number }>(`select public.fin_gravar_titulos('${JSON.stringify(ts)}'::jsonb) as n`);
    const ver = () =>
      servidor<{ id: string; situacao: string }>("select id, situacao from public.fin_titulos where id like 'com:rc1:%' order by id").then((l) =>
        l.map((x) => `${x.id.slice(8)} ${x.situacao}`),
      );
    // as contas do plano que a comissão usa
    for (const c of PLANO.filter((x) => titulos.some((t) => t.partes[0].contaId === x.id)))
      await servidor(
        `insert into public.fin_contas (id, nome, natureza, grupo, tipo) values ('${c.id}', '${c.nome.replace(/'/g, "")}', '${c.natureza}', '${c.grupo}', '${c.tipo}') on conflict do nothing`,
      );
    // um título quebrado no fim do pacote: nada entra
    await expect(gravar([...titulos.slice(0, 8), { ...titulos[8], area: "outra" }])).rejects.toThrow();
    expect(await ver()).toEqual([]);
    expect(await gravar(titulos)).toEqual([{ n: 9 }]);
    // o mesmo pedido de novo, ou outro com mais parcelas ao mesmo tempo: o banco recusa inteiro
    await expect(gravar(titulos)).rejects.toThrow(/já existe/);
    await expect(gravar(titulosDaComissao(venda, 5, "2027-01-10", []).reverse())).rejects.toThrow(/já existe/);
    expect(await ver()).toHaveLength(9);
    expect(await servidor("select origem_tipo, origem_id from public.fin_titulos where id = 'com:rc1:1:2:gestor'")).toEqual([
      { origem_tipo: "comissao", origem_id: "com:rc1:1:2" },
    ]);

    // a 1ª entrou: cancelar tudo deixa ela e os repasses dela
    await servidor("update public.fin_titulos set situacao = 'quitado' where id = 'com:rc1:1:1'");
    const cancelar = (ids: string[]) => servidor<{ n: number }>(`select public.fin_cancelar_comissao(array[${ids.map((i) => `'${i}'`).join(",")}]) as n`);
    // repasse ou conta comum não saem por aqui
    expect(await cancelar(["com:rc1:1:2:corretor"])).toEqual([{ n: 0 }]);
    expect(await cancelar(["com:rc1:1:1", "com:rc1:1:2", "com:rc1:1:3"])).toEqual([{ n: 2 }]);
    expect(await ver()).toEqual([
      "1:1 quitado",
      "1:1:corretor aberto",
      "1:1:gestor aberto",
      "1:2 cancelado",
      "1:2:corretor cancelado",
      "1:2:gestor cancelado",
      "1:3 cancelado",
      "1:3:corretor cancelado",
      "1:3:gestor cancelado",
    ]);
    // só o servidor chama
    await expect(como(SOCIO, "select public.fin_cancelar_comissao(array['com:rc1:1:1'])")).rejects.toThrow(/permission denied/);
    await expect(como(SOCIO, "select public.fin_gravar_titulos('[]'::jsonb)")).rejects.toThrow(/permission denied/);
  });
  it("a leitura do ritmo é do servidor, uma por dia, e não muda depois (0024)", async () => {
    const inserir = (dia: string, vagas = 1) => `insert into public.lancamento_leituras (empreendimento, dia, ocupadas, vagas) values ('e1', '${dia}', array['101'], ${vagas})`;
    await servidor(inserir("2026-12-20"));
    await servidor(inserir("2026-12-21"));
    await expect(servidor(inserir("2026-12-21"))).rejects.toThrow(/duplicate key/);
    await expect(servidor(inserir("2026-12-22", -1))).rejects.toThrow(/check constraint/);
    expect(await servidor("select ocupadas, vagas from public.lancamento_leituras where empreendimento = 'e1' order by dia")).toEqual([
      { ocupadas: ["101"], vagas: 1 },
      { ocupadas: ["101"], vagas: 1 },
    ]);
    for (const sql of ["update public.lancamento_leituras set vagas = 9", "delete from public.lancamento_leituras"])
      await expect(servidor(sql)).rejects.toThrow(/permission denied/);
    // nem sócio lê ou grava pelo navegador: a tela recebe pela rota
    for (const sql of ["select * from public.lancamento_leituras", inserir("2026-12-23")]) await expect(como(SOCIO, sql)).rejects.toThrow(/permission denied/);
  });
});

describe("certidões dos contratos no dossiê (migração 0026)", () => {
  const MIGRACAO = readFileSync("supabase/migrations/0026_certidoes_no_dossie.sql", "utf8");
  const pessoa = (nome: string, doc = "") => ({ nome, doc, tel: "", email: "" });
  const contrato = (id: string, x: object) =>
    ({ id, codigo: `L-${id}`, imovel: "Edifício Teste, 101", proprietario: pessoa("Dono Exemplo"), inquilino: pessoa("Inquilino Exemplo", "111.444.777-35"), ...x }) as Contrato;
  const contratos = [
    contrato("mk1", {
      fiador: pessoa("Fiadora Exemplo"),
      coproprietarios: [
        { id: "c1", ...pessoa("Um Dono") },
        { id: "c2", ...pessoa("Outra Dona", "11.222.333/0001-81") },
      ],
    }),
    contrato("mk2", { codigo: "", inquilino: pessoa("Loja Exemplo") }),
    contrato("mk3", {}),
  ];
  let n = 0;
  const doc = (contratoId: string, nome: string, papel?: string, x: Partial<Documento> = {}): Documento => {
    n += 1;
    const id = `md${String(n).padStart(2, "0")}`;
    const arquivo = { chave: `nuvem:documentos/${id}.pdf`, nome: `${id}.pdf`, em: "2026-12-01T10:00:00", por: "Equipe" };
    return { id, tipo: "outro", nome, arquivo, pessoas: [], ...(papel ? { papel } : {}), contratoId, criadoEm: "2026-12-01", ...x };
  };
  const outro = (id: string) => ({ chave: `nuvem:documentos/${id}.pdf`, nome: `${id}.pdf`, em: "2026-12-01T10:00:00", por: "Equipe" });
  const documentos = [
    doc("mk1", "Certidão Cível", "inquilino"),
    doc("mk1", "CERTIDÃO CÍVEL antiga", "inquilino", { criadoEm: "2026-11-01", obs: "folha 2" }),
    doc("mk1", "Certidão criminal federal", "fiador"),
    doc("mk1", "Certidão CRIMINIAL", "fiador", { obs: "" }),
    doc("mk1", "Certidão de débitos trabalhistas da Outra Dona CNPJ", "coproprietario"),
    doc("mk1", "Certidão federal um dono", "coproprietario"),
    doc("mk1", "Certidão estadual", "coproprietario"),
    doc("mk1", "Certidão negativa de débitos do imóvel"),
    doc("mk1", "Certidão de quitação do condomínio", "imovel"),
    doc("mk1", "Certidão de protesto do locador"),
    doc("mk1", "Nada consta de ações trabalhistas", "proprietario"),
    doc("mk1", "Débito inscrito em dívida ativa", "proprietario"),
    doc("mk1", "Certidão da Ordem", "inquilino"),
    { ...doc("mk1", "Certidão negativa civil", "inquilino"), arquivo: { ...outro("a1"), obs: "duas folhas", mais: [outro("a2")] } },
    doc("mk2", "Certidão federal CNPJ", "inquilino"),
    doc("mk2", "Certidão de indisponibilidade do fiador"),
    doc("mk2", "Certidão municipal", "inquilino"),
    // ficam onde estão: documento da pessoa ou do imóvel, outro tipo, sem contrato, ou contrato sem certidão
    doc("mk1", "Certidão de casamento", "inquilino"),
    doc("mk1", "Certidão de matrícula", "imovel"),
    doc("mk1", "Certidão de construção", "imovel"),
    doc("mk1", "Certidão cível", "inquilino", { tipo: "renda" }),
    doc("mk1", "Conta de água", "imovel"),
    doc("sumiu", "Certidão cível", "inquilino"),
    doc("mk3", "Contrato social", "inquilino"),
  ];
  let m = 0;
  const inquilino = parteDoNegocio("Inquilino", contratos[0].inquilino, "p1");
  const pronto = montarDossie({ titulo: "Aberto antes", origem: "locacao", origemId: "mk1", partes: [inquilino] }, () => `x${m++}`, "2026-11-20");
  const velho = { ...montarDossie({ titulo: "Mais velho", origem: "locacao", origemId: "mk1", partes: [] }, () => "velho", "2026-01-01") };
  const existentes: Dossie[] = [{ ...pronto, certidoes: pronto.certidoes.map((c) => (c.tipo === "tjgo_civel" ? { ...c, obs: "pedir ao cliente" } : c)) }, velho];

  const ler = async <T>(colecao: string) =>
    (await db.query<{ dados: T }>(`select dados from public.registros where colecao = '${colecao}' and id ~ '^(mk|md|x|velho)|^[0-9a-f]{12}$' order by id`)).rows.map(
      (r) => r.dados,
    );
  /** Os ids sorteados não importam: cada parte vira a posição dela */
  const semIds = (d?: Dossie) =>
    d && {
      ...d,
      id: "",
      criadoEm: "",
      partes: d.partes.map((p) => ({ ...p, id: "" })),
      certidoes: d.certidoes.map((c) => ({ ...c, id: "", parteId: d.partes.findIndex((p) => p.id === c.parteId) })),
    };

  it("dá o mesmo dossiê que o botão do painel, não repete e dá para desfazer", async () => {
    for (const [colecao, itens] of Object.entries({ contratos, documentos, dossies: existentes }))
      for (const x of itens) await db.query("insert into public.registros (colecao, id, dados) values ($1, $2, $3)", [colecao, x.id, JSON.stringify(x)]);
    await db.exec(MIGRACAO);

    const dossies = await ler<Dossie>("dossies");
    let i = 0;
    const id = () => `n${i++}`;
    for (const k of contratos) {
      const partes = { ...k, contratoId: k.id };
      const soltas = certidoesSoltas(documentos, partes);
      const base = dossieQueRecebe(existentes, partes, id);
      const esperado = soltas.length && base ? levarAoDossie(soltas, base, id).dossie : undefined;
      expect(semIds(dossieDe(dossies, k.id))).toEqual(semIds(esperado));
    }
    expect(dossies).toHaveLength(3);
    expect(dossies.find((d) => d.id === "velho")).toEqual(velho);
    const ficam = documentos.slice(17).map((d) => d.id);
    expect((await ler<Documento>("documentos")).map((d) => d.id)).toEqual(ficam);
    // todo arquivo que saiu dos documentos está em algum dossiê
    const chaves = new Set(dossies.flatMap((d) => d.certidoes.map((c) => c.arquivo)));
    for (const d of documentos.slice(0, 17)) for (const a of [d.arquivo, ...(d.arquivo.mais ?? [])]) expect(chaves).toContain(a.chave);

    await db.exec(MIGRACAO);
    expect(await ler<Dossie>("dossies")).toEqual(dossies);
    expect((await db.query("select 1 from public.atividades where area = 'Certidões'")).rows).toHaveLength(2);
    // a cópia tem nome de cliente: nem sócio lê pelo navegador
    await expect(como(SOCIO, "select * from public.certidoes_movidas")).rejects.toThrow(/permission denied/);

    const voltar = [...MIGRACAO.matchAll(/^-- {3}((?:delete|insert) .*;)\r?$/gm)].map((x) => x[1]);
    expect(voltar).toHaveLength(2);
    for (const sql of voltar) await db.exec(sql);
    expect(await ler<Documento>("documentos")).toEqual(JSON.parse(JSON.stringify(documentos)));
    expect((await ler<Dossie>("dossies")).map((d) => d.id).sort()).toEqual(existentes.map((d) => d.id).sort());
    expect(dossieDe(await ler<Dossie>("dossies"), "mk1")).toEqual(existentes[0]);
  });
  it("arquivo sem endereço para tudo: nada é movido pela metade", async () => {
    const quebrado = { ...doc("mk4", "Certidão cível", "inquilino"), arquivo: { chave: "", nome: "x.pdf", em: "", por: "" } };
    const bom = doc("mk4", "Certidão cível", "inquilino", { criadoEm: "2026-01-01" });
    await db.query("insert into public.registros (colecao, id, dados) values ('contratos', 'mk4', $1)", [JSON.stringify(contrato("mk4", {}))]);
    for (const x of [quebrado, bom]) await db.query("insert into public.registros (colecao, id, dados) values ('documentos', $1, $2)", [x.id, JSON.stringify(x)]);
    await expect(db.exec(`begin; ${MIGRACAO} commit;`)).rejects.toThrow(/não chegou ao dossiê/);
    await db.exec("rollback");
    const ids = (await ler<Documento>("documentos")).map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining([quebrado.id, bom.id]));
  });
});
