import { beforeEach, describe, expect, it, vi } from "vitest";
import { novoTexto } from "@/lib/acordo";
import { agora, hoje, maisDias } from "@/lib/datas";
import { novoDespejo } from "@/lib/despejo";
import { textoDoDocx } from "@/lib/docx";
import { preencher } from "@/lib/juridico";
import { cob, k } from "@/lib/locacao.fixture";
import { MODELOS_PROVISORIOS } from "@/lib/modelos";
import type { Op } from "@/lib/sincronia";
import type { Assinatura, Cobranca, Contrato, Despejo, Minuta, Modelo, Perfil } from "@/lib/tipos";

// banco e ClickSign de mentira; pessoas, documentos e valores inventados
const { banco, arquivos, enviar, quem, status } = vi.hoisted(() => ({
  banco: new Map<string, Record<string, unknown>>(),
  arquivos: new Map<string, Uint8Array>(),
  enviar: vi.fn(),
  quem: { perfil: "locacao" },
  status: { valor: null as string | null },
}));
vi.mock("@/lib/banco", () => ({
  bancoLigado: () => true,
  lerRegistros: async (filtro = "") => {
    const f = Object.fromEntries(new URLSearchParams(filtro.slice(1)));
    const ids = f.id?.startsWith("in.") ? [...f.id.matchAll(/"([^"]+)"/g)].map((m) => m[1]) : f.id ? [f.id.slice(3)] : null;
    return [...banco].flatMap(([chave, dados]) => {
      const [colecao, id] = chave.split("/");
      const dentro = Object.entries(f).every(([c, v]) => !c.startsWith("dados->>") || dados[c.slice(8)] === v.slice(3));
      return (!f.colecao || `eq.${colecao}` === f.colecao) && (!ids || ids.includes(id)) && dentro ? [{ colecao, id, dados }] : [];
    });
  },
  lerMudancas: async () => ({ registros: [...banco].map(([c, dados]) => ({ colecao: c.split("/")[0], id: c.split("/")[1], dados })), removidos: REMOVIDOS, atividades: [] }),
  lerAtividades: async () => [],
  gravar: async (ops: Op[]) => {
    for (const o of ops) o.op === "salvar" ? banco.set(`${o.colecao}/${o.id}`, o.dados) : banco.delete(`${o.colecao}/${o.id}`);
  },
  registrarAtividades: async (itens: { area: string; texto: string }[]) => {
    for (const a of itens) banco.set(`atividades/${banco.size}`, a);
  },
  lerArquivo: async (c: string) => arquivos.get(c),
  guardarArquivo: async (c: string, b: Uint8Array) => arquivos.set(c, b),
}));
vi.mock("@/lib/clicksign", () => ({
  clicksignLigado: () => true,
  enviarParaAssinatura: enviar,
  statusNoClicksign: async () => status.valor,
  baixarAssinado: async () => new TextEncoder().encode("%PDF-1.7 assinado"),
  RecusaClicksign: class extends Error {},
}));
vi.mock("../quem", async () => {
  const { posso } = await import("@/lib/permissao");
  return {
    quemPede: async () => ({ login: true, eu: { nome: "Verônica Teste" }, quem: { perfil: quem.perfil, acessos: [] } }),
    pode: (p: { quem: { perfil: Perfil; acessos: string[] } }, c: string, g: boolean) => posso(p.quem, c, g),
    naoEntrou: () => Response.json({}, { status: 401 }),
    semPermissao: () => Response.json({ erro: "Sem permissão" }, { status: 403 }),
  };
});
const REMOVIDOS = [
  { colecao: "minutas", id: "apagada" },
  { colecao: "repasses", id: "r9" },
];

import { GET as lerDados, POST as gravarDados } from "../dados/route";
import { POST } from "./route";

const modelo = { ...(MODELOS_PROVISORIOS.find((m) => m.id === "mod_acordo") as Modelo), validado: { em: "2026-12-01", por: "Gabi" } };
const contrato: Contrato = k("k1", {
  imovel: "Casa de teste",
  endereco: "Rua Um, 10",
  garantia: "Sem garantia",
  proprietario: { nome: "Rui Dono Teste", doc: "11144477735", tel: "", email: "rui@exemplo.com", pix: "" },
  inquilino: { nome: "Lia Teste Exemplo", doc: "12345678909", tel: "", email: "lia@exemplo.com" },
});
const vencida = cob("k1", hoje().slice(0, 7), { id: "f1", vencimento: maisDias(hoje(), -40) });
const caso: Despejo = {
  ...novoDespejo("d1", "k1", maisDias(hoje(), -5)),
  acordo: {
    calculadoEm: hoje(),
    extras: 0,
    plano: { valor: 3000, entrada: 0, entradaEm: hoje(), vezes: 1, primeiraEm: maisDias(hoje(), 30) },
    parcelas: [{ id: "p1", em: maisDias(hoje(), 30), valor: 3000 }],
    dono: { em: agora(), por: "Verônica Teste" },
  },
};
const rascunho = novoTexto("acordo", { d: caso, k: contrato, cobrancas: [vencida], contas: [] }, modelo, { id: "m1", agora: agora(), hoje: hoje(), prazo: agora() });
const liberada: Minuta = { ...rascunho, status: "liberada", texto: preencher(modelo.corpo, rascunho.campos), revisao: { em: agora(), por: "Gabi" } };
const assinante = (nome: string, papel: string) => ({ nome, papel, email: `${papel}@exemplo.com`, tel: "", cpf: "", canal: "email" });
const assinantes = [assinante("Rui Dono Teste", "proprietario"), assinante("Lia Teste Exemplo", "inquilino")];

const guarda = (colecao: string, x: { id: string }) => banco.set(`${colecao}/${x.id}`, x as unknown as Record<string, unknown>);
const pedir = async (rota: (r: Request) => Promise<Response>, corpo: unknown) => {
  const r = await rota(new Request("https://painel.test/api", { method: "POST", headers: { "sec-fetch-site": "same-origin" }, body: JSON.stringify(corpo) }));
  return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
};
const envio = (mais: object = {}) => pedir(POST, { acao: "enviar", despejoId: "d1", assinantes, ...mais });

beforeEach(() => {
  banco.clear();
  arquivos.clear();
  quem.perfil = "locacao";
  status.valor = null;
  enviar.mockReset().mockResolvedValue({ envelopeId: "env-1", documentoId: "doc-1", semAviso: false });
  guarda("contratos", contrato);
  guarda("cobrancas", vencida);
  guarda("modelos", modelo);
  guarda("despejos", caso);
  guarda("minutas", liberada);
});

describe("acordo do despejo pelo ClickSign", () => {
  it("manda o texto liberado, em Word, e guarda o envio ligado ao caso sem contato de ninguém", async () => {
    // o que o navegador mandar de texto ou valor não conta
    expect(await envio({ texto: "outro acordo", valor: 1 })).toMatchObject({ status: 200, corpo: { ok: true, envelope: "env-1" } });
    const [nome, arquivo, bytes, quemAssina] = enviar.mock.calls[0];
    expect([nome, arquivo]).toEqual(["Acordo de pagamento, Casa de teste", "Acordo de pagamento, Casa de teste.docx"]);
    const texto = (await textoDoDocx(new Blob([bytes as BlobPart]))).replace(/\s+/g, " ");
    expect(texto).toContain("CONFISSÃO DE DÍVIDA E ACORDO DE PAGAMENTO");
    expect(texto).toContain("1ª parcela: R$ 3.000,00");
    expect(texto).not.toContain("outro acordo");
    expect(quemAssina).toHaveLength(2);
    const a = banco.get("assinaturas/env-1") as unknown as Assinatura;
    expect(a).toMatchObject({ despejoId: "d1", contratacaoId: "", doc: "acordo", status: "enviado", enviado: { por: "Verônica Teste" } });
    expect(JSON.stringify(a)).not.toContain("@exemplo.com");
    const historico = [...banco].filter(([c]) => c.startsWith("atividades/")).map(([, d]) => d);
    expect(historico).toEqual([{ area: "Jurídico", texto: "enviou Acordo de pagamento, Casa de teste para assinatura no ClickSign" }]);
  });
  it("não sai sem a liberação, sem o ok do proprietário, com a dívida mudada ou pela segunda vez", async () => {
    guarda("minutas", { ...liberada, status: "em_revisao" } as Minuta);
    expect((await envio()).status).toBe(409);
    guarda("minutas", liberada);
    guarda("despejos", { ...caso, acordo: { ...(caso.acordo as NonNullable<Despejo["acordo"]>), dono: undefined } } as Despejo);
    expect((await envio()).corpo.erro).toContain("ok do proprietário");
    guarda("despejos", caso);
    // pagou uma fatura depois do texto: a dívida é recalculada aqui, não vem da tela
    guarda("cobrancas", { ...vencida, pagoEm: hoje(), valorPago: 3000 } as Cobranca);
    expect((await envio()).corpo.erro).toContain("mudou depois do texto");
    guarda("cobrancas", vencida);
    expect((await envio()).status).toBe(200);
    expect((await envio()).corpo.erro).toContain("já está no ClickSign");
    expect(enviar).toHaveBeenCalledTimes(1);
  });
  it("caso que não existe, assinante faltando e perfil sem acesso são recusados", async () => {
    expect((await envio({ despejoId: "d9" })).status).toBe(404);
    expect((await envio({ despejoId: "../d1" })).status).toBe(400);
    expect((await envio({ assinantes: assinantes.slice(0, 1) })).corpo.erro).toContain("Falta o inquilino");
    guarda("contratos", { ...contrato, garantiaTipo: "fiador", fiador: { nome: "Bia Fiadora", doc: "", tel: "", email: "" } } as Contrato);
    expect((await envio()).corpo.erro).toContain("Falta o fiador");
    expect((await envio({ acao: "outra" })).status).toBe(400);
    for (const perfil of ["comercial", "corretor", "marketing"]) {
      quem.perfil = perfil;
      expect((await envio()).status).toBe(403);
    }
    expect(enviar).not.toHaveBeenCalled();
  });
  it("assinado: guarda o PDF na pasta dos despejos, o caso ganha a data do acordo, e não repete", async () => {
    await envio();
    const conferir = () => pedir(POST, { acao: "conferir", despejoId: "d1" });
    expect((await conferir()).corpo).toMatchObject({ assinados: 0 });
    status.valor = "assinado";
    expect((await conferir()).corpo).toMatchObject({ assinados: 1 });
    const a = banco.get("assinaturas/env-1") as unknown as Assinatura;
    expect(a.assinado?.chave).toMatch(/^nuvem:despejos\/[a-z0-9]{6,14}\.pdf$/);
    expect(arquivos.has(a.assinado?.chave.slice(6) ?? "")).toBe(true);
    expect(banco.get("despejos/d1")).toMatchObject({ acordoEm: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), acordo: { parcelas: [{ id: "p1" }] } });
    expect([...banco.keys()].some((c) => c.startsWith("documentos/"))).toBe(false);
    expect((await conferir()).corpo).toMatchObject({ assinados: 0 });
    expect((await envio()).corpo.erro).toContain("já foi assinado");
  });
});

describe("o texto do caso segue o acesso do caso, também no servidor", () => {
  const venda = { id: "m2", titulo: "Venda", texto: "", status: "rascunho", campos: {} } as unknown as Minuta;
  const mandar = (...ops: object[]) => pedir(gravarDados, { quem: "x", atividades: [], ops });
  const salvar = (m: Minuta) => mandar({ colecao: "minutas", op: "salvar", id: m.id, dados: m });
  const apagar = (id: string) => mandar({ colecao: "minutas", op: "remover", id });
  const ler = async (desde = "") =>
    (await (await lerDados(new Request(`https://painel.test/api/dados${desde}`))).json()) as { registros: { colecao: string; id: string }[]; removidos?: { id: string }[] };
  const minutas = async (desde = "") => (await ler(desde)).registros.filter((r) => r.colecao === "minutas").map((r) => r.id);
  beforeEach(() => {
    guarda("minutas", rascunho);
    guarda("minutas", venda);
  });
  it("cada um lê o que é dele", async () => {
    quem.perfil = "comercial";
    expect(await minutas()).toEqual(["m2"]);
    quem.perfil = "administrativo";
    expect(await minutas()).toEqual(["m1"]);
    for (const p of ["locacao", "juridico"]) {
      quem.perfil = p;
      expect(await minutas()).toEqual(["m1", "m2"]);
    }
  });
  it("do que foi apagado, quem lê o caso fica sabendo do texto", async () => {
    const desde = `?desde=${encodeURIComponent(new Date(Date.now() - 60_000).toISOString())}`;
    quem.perfil = "administrativo";
    expect((await ler(desde)).removidos?.map((r) => r.id)).toEqual(["apagada", "r9"]);
    quem.perfil = "marketing";
    expect((await ler(desde)).removidos).toEqual([]);
  });
  it("o comercial não cria, não troca e não apaga o texto do caso, nem dizendo que é outra minuta", async () => {
    quem.perfil = "comercial";
    expect((await salvar({ ...rascunho, id: "m3" })).corpo).toEqual({ ok: true, recusadas: 1 });
    const { despejoId: _, ...solta } = rascunho;
    expect((await salvar({ ...solta, titulo: "tomei" })).corpo).toEqual({ ok: true, recusadas: 1 });
    expect((await apagar("m1")).corpo).toEqual({ ok: true, recusadas: 1 });
    expect(banco.get("minutas/m1")).toMatchObject({ despejoId: "d1", titulo: rascunho.titulo });
    expect(banco.has("minutas/m3")).toBe(false);
    // a dele continua dele
    expect((await salvar({ ...venda, titulo: "Venda 2" })).corpo).toEqual({ ok: true, recusadas: 0 });
    expect((await apagar("m2")).corpo).toEqual({ ok: true, recusadas: 0 });
  });
  it("o administrativo muda e apaga só o texto do caso, e não libera", async () => {
    quem.perfil = "administrativo";
    expect((await salvar({ ...rascunho, status: "em_revisao" })).corpo).toEqual({ ok: true, recusadas: 0 });
    expect((await salvar(liberada)).corpo).toEqual({ ok: true, recusadas: 1 });
    expect((await salvar({ ...venda, despejoId: "d1", despejoDoc: "acordo" })).corpo).toEqual({ ok: true, recusadas: 1 });
    expect((await apagar("m2")).corpo).toEqual({ ok: true, recusadas: 1 });
    expect(banco.get("minutas/m2")).toEqual(venda);
    expect((await apagar("m1")).corpo).toEqual({ ok: true, recusadas: 0 });
  });
});
