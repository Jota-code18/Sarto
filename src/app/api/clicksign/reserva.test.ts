import PizZip from "pizzip";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { novaMinutaDaReserva } from "@/lib/contratoReserva";
import { agora, hoje } from "@/lib/datas";
import { docxDeTexto } from "@/lib/docx";
import { preencher } from "@/lib/juridico";
import { comValores, novaReserva } from "@/lib/reservas";
import type { Op } from "@/lib/sincronia";
import type { Assinatura, Empreendimento, Minuta, Modelo, Perfil, ReservaLancamento } from "@/lib/tipos";

// banco e ClickSign de mentira; empreendimento, pessoas e valores inventados
const { banco, arquivos, enviar, quem, status } = vi.hoisted(() => ({
  banco: new Map<string, Record<string, unknown>>(),
  arquivos: new Map<string, Uint8Array>(),
  enviar: vi.fn(),
  quem: { perfil: "comercial" },
  status: { valor: null as string | null },
}));
vi.mock("@/lib/banco", () => ({
  bancoLigado: () => true,
  // o mesmo filtro que as rotas mandam ao PostgREST: coleção, id e um campo de dentro
  lerRegistros: async (filtro: string) => {
    const f = Object.fromEntries(new URLSearchParams(filtro.slice(1)));
    const ids = f.id?.startsWith("in.") ? [...f.id.matchAll(/"([^"]+)"/g)].map((m) => m[1]) : f.id ? [f.id.slice(3)] : null;
    return [...banco].flatMap(([k, dados]) => {
      const [colecao, id] = k.split("/");
      const dentro = Object.entries(f).every(([c, v]) => !c.startsWith("dados->>") || dados[c.slice(8)] === v.slice(3));
      return `eq.${colecao}` === f.colecao && (!ids || ids.includes(id)) && dentro ? [{ colecao, id, dados }] : [];
    });
  },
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
    quemPede: async () => ({ login: true, eu: { nome: "Igor Teste" }, quem: { perfil: quem.perfil, acessos: [] } }),
    pode: (p: { quem: { perfil: Perfil; acessos: string[] } }, c: string, g: boolean) => posso(p.quem, c, g),
    naoEntrou: () => Response.json({}, { status: 401 }),
    semPermissao: () => Response.json({ erro: "Sem permissão" }, { status: 403 }),
  };
});

import { POST as gravarDados } from "../dados/route";
import { POST } from "./route";

const colunas = ["Valor final", "Entrada 10%", "Opção 1 · 36x", "Saldo 60% entrega"];
const emp: Empreendimento = {
  id: "e1",
  nome: "Torre Teste",
  incorporadora: "Construtora Teste",
  obs: "",
  criadoEm: "2026-12-01",
  contrato: { modeloId: "mod1", valorReserva: 5000 },
  tabela: {
    versao: "V1",
    titulo: "",
    arquivo: "",
    importadaEm: "2026-12-01T12:00:00.000Z",
    blocos: [{ nome: "Valores", vaga: false, colunas }],
    unidades: [{ n: "702", pavimento: 7, tipologia: "Studio", area: 32, varanda: 0, vista: "Praça", precos: [[200000, 20000, 1666.67, 120000]] }],
  },
};
const modelo: Modelo = {
  id: "mod1",
  nome: "Reserva",
  grupo: "Lançamento",
  corpo: "Unidade {{unidade}}, por {{preco}}, a {{proponente_nome}}.",
  validado: { em: "2026-12-01", por: "Gabi" },
};
const reserva: ReservaLancamento = {
  ...comValores({ ...novaReserva("e1", hoje(), "702"), id: "r1", cliente: "Ana Exemplo Teste", cpf: "12345678909", opcao: "Opção 1" }, undefined, emp, agora()),
  confirmada: { em: agora(), por: "Igor Teste" },
};
const rascunho = novaMinutaDaReserva(reserva, emp, modelo, { id: "m1", agora: agora(), hoje: hoje(), prazo: agora() });
const liberada: Minuta = { ...rascunho, status: "liberada", texto: preencher(modelo.corpo, rascunho.campos), revisao: { em: agora(), por: "Gabi" } };
const assinante = (nome: string, papel: string) => ({ nome, papel, email: `${papel}@exemplo.com`, tel: "", cpf: "", canal: "email" });
const assinantes = [assinante("Ana Exemplo Teste", "proponente"), assinante("Rui Diretor Teste", "incorporadora")];

const guarda = (colecao: string, x: { id: string }) => banco.set(`${colecao}/${x.id}`, x as unknown as Record<string, unknown>);
const pedir = async (rota: (r: Request) => Promise<Response>, corpo: unknown) => {
  const r = await rota(new Request("https://painel.test/api", { method: "POST", headers: { "sec-fetch-site": "same-origin" }, body: JSON.stringify(corpo) }));
  return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
};
const envio = () => pedir(POST, { acao: "enviar", reservaId: "r1", assinantes });
const texto = (bytes: Uint8Array) =>
  new PizZip(bytes)
    .file("word/document.xml")
    ?.asText()
    .replace(/<[^>]+>/g, "")
    .replace(/\s/g, " ") ?? "";

beforeEach(() => {
  banco.clear();
  arquivos.clear();
  quem.perfil = "comercial";
  status.valor = null;
  enviar.mockReset().mockResolvedValue({ envelopeId: "env-1", documentoId: "doc-1", semAviso: false });
  guarda("empreendimentos", emp);
  guarda("modelos", modelo);
  guarda("reservas", reserva);
  guarda("minutas", liberada);
});

describe("contrato de reserva pelo ClickSign", () => {
  it("manda o texto liberado, em Word, e guarda o envio ligado à reserva sem contato de ninguém", async () => {
    expect(await envio()).toMatchObject({ status: 200, corpo: { ok: true, envelope: "env-1" } });
    const [nome, arquivo, bytes, quemAssina] = enviar.mock.calls[0];
    expect(nome).toBe("Contrato de reserva, unidade 702, Torre Teste");
    expect(arquivo).toBe("Contrato de reserva, unidade 702, Torre Teste.docx");
    expect(texto(bytes)).toContain("Unidade 702, por R$ 200.000,00, a Ana Exemplo Teste.");
    expect(quemAssina).toHaveLength(2);
    const a = banco.get("assinaturas/env-1") as unknown as Assinatura;
    expect(a).toMatchObject({ reservaId: "r1", doc: "reserva", status: "enviado", enviado: { por: "Igor Teste" } });
    expect(JSON.stringify(a)).not.toContain("@exemplo.com");
    const historico = [...banco].filter(([k]) => k.startsWith("atividades/")).map(([, d]) => d);
    expect(historico).toEqual([{ area: "Lançamentos", texto: "enviou Contrato de reserva, unidade 702, Torre Teste para assinatura no ClickSign" }]);
  });
  it("usa o Word da Gabi enquanto o texto é o do modelo", async () => {
    arquivos.set("modelos/abc123.docx", new Uint8Array(await (await docxDeTexto("PAPEL TIMBRADO\nUnidade {{unidade}}, por {{preco}}, a {{proponente_nome}}.")).arrayBuffer()));
    guarda("modelos", { ...modelo, docx: "nuvem:modelos/abc123.docx" } as Modelo);
    await envio();
    expect(texto(enviar.mock.calls[0][2])).toContain("PAPEL TIMBRADO");
    // texto ajustado na revisão: vai o que foi revisado, não o modelo
    guarda("minutas", { ...liberada, texto: "Texto revisado à mão" } as Minuta);
    banco.delete("assinaturas/env-1");
    await envio();
    expect(texto(enviar.mock.calls[1][2])).toBe("Texto revisado à mão");
  });
  it("não lê arquivo fora da pasta dos modelos", async () => {
    arquivos.set("fichas/abc123.docx", new Uint8Array(await (await docxDeTexto("DADOS DE OUTRA PASTA")).arrayBuffer()));
    guarda("modelos", { ...modelo, docx: "nuvem:fichas/abc123.docx" } as Modelo);
    await envio();
    expect(texto(enviar.mock.calls[0][2])).not.toContain("OUTRA PASTA");
  });
  it("não sai sem a liberação, com a ficha mudada, sem a confirmação ou pela segunda vez", async () => {
    guarda("minutas", { ...liberada, status: "em_revisao" } as Minuta);
    expect((await envio()).status).toBe(409);
    guarda("minutas", liberada);
    guarda("reservas", { ...reserva, cliente: "Outra Pessoa Teste" } as ReservaLancamento);
    expect((await envio()).corpo.erro).toContain("A ficha mudou");
    guarda("reservas", { ...reserva, confirmada: undefined } as ReservaLancamento);
    expect((await envio()).status).toBe(409);
    guarda("reservas", reserva);
    expect((await envio()).status).toBe(200);
    expect((await envio()).corpo.erro).toContain("já está no ClickSign");
    expect(enviar).toHaveBeenCalledTimes(1);
  });
  it("no dia do vencimento sai até a meia-noite daqui; no dia seguinte, não", async () => {
    const corpo = `${modelo.corpo} Vence em {{reserva_vencimento}}.`;
    const campos = { ...liberada.campos, reserva_vencimento: "22/12/2026" };
    guarda("modelos", { ...modelo, corpo } as Modelo);
    guarda("minutas", { ...liberada, campos, texto: preencher(corpo, campos) } as Minuta);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime("2026-12-23T03:30:00Z");
      expect((await envio()).corpo.erro).toContain("já passou");
      // 22h30 em Anápolis, já dia 23 no relógio do servidor
      vi.setSystemTime("2026-12-23T01:30:00Z");
      expect((await envio()).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
  it("reserva que não existe, assinante faltando e perfil sem acesso são recusados", async () => {
    expect((await pedir(POST, { acao: "enviar", reservaId: "r9", assinantes })).status).toBe(404);
    expect((await pedir(POST, { acao: "enviar", reservaId: "r1", assinantes: assinantes.slice(0, 1) })).status).toBe(400);
    expect((await pedir(POST, { acao: "outra", reservaId: "r1" })).status).toBe(400);
    for (const perfil of ["locacao", "juridico", "corretor"]) {
      quem.perfil = perfil;
      expect((await envio()).status).toBe(403);
    }
    expect(enviar).not.toHaveBeenCalled();
  });
  it("assinado: guarda o PDF na pasta das reservas, só na assinatura, e não repete", async () => {
    await envio();
    const conferir = () => pedir(POST, { acao: "conferir", reservaId: "r1" });
    expect((await conferir()).corpo).toMatchObject({ assinados: 0 });
    status.valor = "assinado";
    expect((await conferir()).corpo).toMatchObject({ assinados: 1 });
    const a = banco.get("assinaturas/env-1") as unknown as Assinatura;
    expect(a.status).toBe("assinado");
    expect(a.assinado).toMatchObject({ nome: "Contrato de reserva, unidade 702, Torre Teste.pdf", por: "ClickSign" });
    expect(a.assinado?.chave).toMatch(/^nuvem:reservas\/[a-z0-9]{6,14}\.pdf$/);
    expect(arquivos.has(a.assinado?.chave.slice(6) ?? "")).toBe(true);
    expect([...banco.keys()].some((k) => k.startsWith("documentos/"))).toBe(false);
    expect((await conferir()).corpo).toMatchObject({ assinados: 0 });
    // o contrato de outra reserva não aparece aqui
    expect((await pedir(POST, { acao: "conferir", reservaId: "../r1" })).corpo).toMatchObject({ assinados: 0 });
  });
});

describe("só o jurídico libera a minuta, também no servidor", () => {
  const salvar = (m: Minuta) => pedir(gravarDados, { quem: "Igor Teste", atividades: [], ops: [{ colecao: "minutas", op: "salvar", id: m.id, dados: m }] });
  it("o comercial manda para revisão, mas a liberação dele não é gravada", async () => {
    guarda("minutas", rascunho);
    expect((await salvar({ ...rascunho, status: "em_revisao" })).corpo).toEqual({ ok: true, recusadas: 0 });
    expect((await salvar(liberada)).corpo).toEqual({ ok: true, recusadas: 1 });
    expect(banco.get("minutas/m1")?.status).toBe("em_revisao");
    // nova, já nascendo liberada
    expect((await salvar({ ...liberada, id: "m2" })).corpo).toEqual({ ok: true, recusadas: 1 });
    expect(banco.has("minutas/m2")).toBe(false);
  });
  it("o jurídico libera; depois, o comercial não muda o texto liberado", async () => {
    guarda("minutas", rascunho);
    quem.perfil = "juridico";
    expect((await salvar(liberada)).corpo).toEqual({ ok: true, recusadas: 0 });
    quem.perfil = "comercial";
    expect((await salvar({ ...liberada, texto: "Outro preço" })).corpo).toEqual({ ok: true, recusadas: 1 });
    expect(banco.get("minutas/m1")?.texto).toBe(liberada.texto);
    // regravar igual entra, e devolver para rascunho também
    expect((await salvar(liberada)).corpo).toEqual({ ok: true, recusadas: 0 });
    expect((await salvar({ ...liberada, status: "rascunho", texto: "" })).corpo).toEqual({ ok: true, recusadas: 0 });
  });
});
