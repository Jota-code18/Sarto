import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CONFIRMA_SEGUNDOS, fazerSelo, seloVale } from "./confirmacao";
import { assinaturaConfere } from "./correio";
import { avisosDoDia, emailCobranca, emailsDoRepasse, eventoDoProvedor, idDoAviso, idDoEnvio, PASSOS, reguaDe, semEmail } from "./emails";
import { chaveFiltros, lerFiltros, limparFiltros, mesmoFiltro } from "./filtros";
import type { Cobranca, Contrato, Repasse } from "./tipos";

const k = (p: Partial<Contrato> = {}) =>
  ({
    id: "k",
    imovel: "Ap 101",
    status: "ativo",
    inquilino: { nome: "Lia Teste", doc: "", tel: "", email: "lia@exemplo.com" },
    proprietario: { nome: "Ana Teste", doc: "", tel: "", email: "ana@exemplo.com", pix: "ana@pix" },
    multaPct: 10,
    jurosMes: 1,
    ...p,
  }) as Contrato;
const c = (p: Partial<Cobranca> = {}): Cobranca => ({
  id: "c",
  contratoId: "k",
  comp: "2026-05",
  vencimento: "2026-05-10",
  aluguel: 2000,
  encargos: 0,
  extra: 0,
  extraMotivo: "",
  avisos: [],
  ...p,
});
const r = { emailPassos: PASSOS };

describe("régua de e-mails", () => {
  it("sai 10, 5 e 1 dia antes, no dia, e 1 e 3 dias depois; nos outros dias, nada", () => {
    const dias = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2026, 3, 28 + i)).toISOString().slice(0, 10));
    const saem = dias.filter((d) => avisosDoDia([k()], [c()], [], r, d).length);
    expect(saem).toEqual(["2026-04-30", "2026-05-05", "2026-05-09", "2026-05-10", "2026-05-11", "2026-05-13"]);
  });
  it("não repete o que já saiu e não cobra o que não está em aberto", () => {
    const hoje = "2026-05-09";
    const sai = (ks: Contrato, cs: Cobranca, ja: string[] = []) =>
      avisosDoDia(
        [ks],
        [cs],
        ja.map((id) => ({ id })),
        r,
        hoje,
      ).length;
    expect(sai(k(), c())).toBe(1);
    expect(sai(k(), c(), [idDoAviso("c", 1)])).toBe(0);
    expect(sai(k(), c(), [idDoAviso("c", 5)])).toBe(1);
    expect(sai(k(), c({ pagoEm: "2026-05-02" }))).toBe(0);
    expect(sai(k(), c({ cancelada: { em: "", por: "", motivo: "" } }))).toBe(0);
    expect(sai(k(), c({ aluguel: 0 }))).toBe(0);
    expect(sai(k({ status: "encerrado" }), c())).toBe(0);
    expect(sai(k({ modalidade: "intermediacao" }), c())).toBe(0);
    expect(sai(k({ inquilino: { nome: "Lia", doc: "", tel: "", email: "" } }), c())).toBe(0);
  });
  it("com caso de despejo aberto, a cobrança automática para; encerrado, volta", () => {
    const sai = (despejos: { contratoId: string; fim?: { em: string; como: "pagou" } }[]) => avisosDoDia([k()], [c()], [], r, "2026-05-09", despejos).length;
    expect(sai([{ contratoId: "k" }])).toBe(0);
    expect(sai([{ contratoId: "outro" }])).toBe(1);
    expect(sai([{ contratoId: "k", fim: { em: "2026-05-01", como: "pagou" } }])).toBe(1);
  });
  it("o contrato pode ter a régua dele, ou nenhuma", () => {
    expect(reguaDe(k(), r)).toEqual(PASSOS);
    expect(reguaDe(k({ regua: [] }), r)).toEqual([]);
    expect(avisosDoDia([k({ regua: [2] })], [c()], [], r, "2026-05-08")).toHaveLength(1);
    expect(avisosDoDia([k({ regua: [] })], [c()], [], r, "2026-05-10")).toEqual([]);
    const sem = { nome: "X", doc: "", tel: "", email: "" };
    expect(semEmail([k(), k({ id: "a", inquilino: sem }), k({ id: "b", inquilino: sem, regua: [] })], r).map((x) => x.id)).toEqual(["a"]);
  });
  it("à mão, um por dia por pessoa", () => {
    expect(idDoEnvio("c", "2026-05-09")).toBe("em-c-m20260509");
    expect(idDoEnvio("c", "2026-05-09", "d2")).not.toBe(idDoEnvio("c", "2026-05-09"));
    expect(idDoAviso("c", 1)).not.toBe(idDoAviso("c", -1));
  });
});

describe("texto dos e-mails", () => {
  it("antes, no dia e em atraso, com a multa e os juros até hoje", () => {
    expect(emailCobranca(c(), k(), undefined, "2026-05-09").texto).toMatch(/vence em 10\/05\/2026, amanhã/);
    expect(emailCobranca(c(), k(), undefined, "2026-05-10").assunto).toBe("Seu aluguel vence hoje: Ap 101");
    const m = emailCobranca(c(), k(), { pix: "copia-e-cola", linha: "7569" }, "2026-05-13");
    expect(m.assunto).toBe("Aluguel em atraso: Ap 101, venceu em 10/05/2026");
    // 2.000 + 200 de multa + 3 dias de juros (2,00)
    expect(m.texto).toMatch(/Total hoje: R\$\s2\.202,00/);
    expect(m.texto).toContain("copia-e-cola");
    expect(m.html).toContain("7569");
  });
  it("nome com código não vira HTML", () => {
    const m = emailCobranca(c(), k({ imovel: '<img src=x onerror="a()">' }), undefined, "2026-05-09");
    expect(m.html).not.toContain("<img");
    expect(m.html).toContain("&lt;img src=x onerror=&quot;a()&quot;&gt;");
  });
  it("o extrato vai para cada dono com e-mail, com a parte dele", () => {
    const ks = k({
      coproprietarios: [
        { id: "c1", nome: "Beto Teste", doc: "", tel: "", email: "beto@exemplo.com", parte: 40 },
        { id: "c2", nome: "Sem Email", doc: "", tel: "", email: "", parte: 10 },
      ] as Contrato["coproprietarios"],
    });
    const rep = {
      id: "r",
      contratoId: "k",
      descontos: 0,
      descontoMotivo: "",
      previsto: "2026-05-15",
      comp: "2026-05",
      bruto: 2000,
      taxa: 200,
      taxaPct: 10,
      encargos: 0,
      liquido: 1800,
      status: "pago",
      pagoEm: "2026-05-15",
    } as Repasse;
    const l = emailsDoRepasse(rep, ks);
    expect(l.map((x) => x.para)).toEqual([["ana@exemplo.com"], ["beto@exemplo.com"]]);
    expect(l[0].mensagem.assunto).toBe("Repasse feito de maio de 2026: Ap 101");
    expect(l[0].mensagem.texto).toMatch(/Sua parte \(50%\): R\$\s900,00/);
    expect(l[1].mensagem.texto).toMatch(/Sua parte \(40%\): R\$\s720,00/);
    // ninguém vê o e-mail nem a chave do outro
    expect(l[1].mensagem.html).not.toMatch(/ana@/);
  });
});

describe("aviso do provedor", () => {
  const ev = (type: string, mais: object = {}) => ({ type, created_at: "2026-05-09T11:00:00Z", data: { email_id: "p1", tags: { registro: "em-c-1" }, ...mais } });
  it("traduz o que interessa e ignora o resto", () => {
    expect(eventoDoProvedor(ev("email.opened"))).toEqual({ id: "em-c-1", situacao: "lido", em: "2026-05-09T11:00:00.000Z", provedorId: "p1" });
    expect(eventoDoProvedor(ev("email.bounced", { bounce: { message: "caixa cheia" } }))).toMatchObject({ situacao: "devolvido", motivo: "caixa cheia" });
    expect(eventoDoProvedor(ev("email.sent", { tags: [{ name: "registro", value: "em-c-1" }] }))?.situacao).toBe("enviado");
    expect(eventoDoProvedor(ev("email.delivery_delayed"))).toBeNull();
    expect(eventoDoProvedor(ev("email.opened", { tags: { registro: "../x" } }))).toBeNull();
    expect(eventoDoProvedor(ev("email.opened", { tags: undefined }))).toBeNull();
    expect(eventoDoProvedor(null)).toBeNull();
  });
  it("só vale com a assinatura do segredo, do corpo exato e da hora certa", () => {
    const chave = Buffer.from("segredo-de-teste").toString("base64");
    const corpo = '{"type":"email.opened"}';
    const agora = 1_780_000_000;
    const assina = (t: string, s = chave) => createHmac("sha256", Buffer.from(s, "base64")).update(`m1.${agora}.${t}`).digest("base64");
    const h = (sig: string, hora = agora) => new Headers({ "svix-id": "m1", "svix-timestamp": String(hora), "svix-signature": sig });
    expect(assinaturaConfere(`whsec_${chave}`, h(`v1,${assina(corpo)}`), corpo, agora)).toBe(true);
    // troca de segredo: vêm duas assinaturas, basta uma
    expect(assinaturaConfere(`whsec_${chave}`, h(`v1,AAAA v1,${assina(corpo)}`), corpo, agora + 299)).toBe(true);
    expect(assinaturaConfere(`whsec_${chave}`, h(`v1,${assina(corpo)}`), corpo, agora + 301)).toBe(false);
    expect(assinaturaConfere(`whsec_${chave}`, h(`v1,${assina(corpo)}`), `${corpo} `, agora)).toBe(false);
    expect(assinaturaConfere(`whsec_${chave}`, h(`v2,${assina(corpo)}`), corpo, agora)).toBe(false);
    expect(assinaturaConfere("whsec_b3V0cm8=", h(`v1,${assina(corpo)}`), corpo, agora)).toBe(false);
    expect(assinaturaConfere("", h(`v1,${assina(corpo)}`), corpo, agora)).toBe(false);
    expect(assinaturaConfere(`whsec_${chave}`, new Headers(), corpo, agora)).toBe(false);
  });
});

describe("selo da senha confirmada", () => {
  it("vale 10 minutos, só para quem confirmou, e a tela não consegue esticar", () => {
    const s = fazerSelo("u1", 1000);
    expect(seloVale("u1", s, 1000)).toBe(true);
    expect(seloVale("u1", s, 1000 + CONFIRMA_SEGUNDOS * 1000 + 1)).toBe(false);
    expect(seloVale("u2", s, 1000)).toBe(false);
    expect(seloVale("u1", `${9_999_999_999_999}.${s.split(".")[1]}`, 1000)).toBe(false);
    for (const x of ["", ".", "abc.def", "1000", `${s}x`]) expect(seloVale("u1", x, 1000)).toBe(false);
  });
});

describe("filtros salvos", () => {
  const guarda = (inicio: Record<string, string>) => {
    const m = new Map(Object.entries(inicio));
    return {
      getItem: (x: string) => m.get(x) ?? null,
      setItem: (x: string, v: string) => void m.set(x, v),
      removeItem: (x: string) => void m.delete(x),
      key: (i: number) => [...m.keys()][i] ?? null,
      get length() {
        return m.size;
      },
    };
  };
  it("lê só o que tem a forma certa", () => {
    const bom = { nome: "Atrasados", filtro: { q: "x" } };
    const g = guarda({
      [chaveFiltros("a")]: JSON.stringify([bom, { nome: "" }, { nome: "y", filtro: { q: 1 } }, null]),
      [chaveFiltros("b")]: "{quebrado",
      [chaveFiltros("c")]: '"x"',
    });
    expect(lerFiltros(g, "a")).toEqual([bom]);
    for (const l of ["b", "c", "vazio"]) expect(lerFiltros(g, l)).toEqual([]);
  });
  it("vazio e ausente são o mesmo filtro", () => {
    expect(mesmoFiltro({ q: "", s: "a" }, { s: "a" })).toBe(true);
    expect(mesmoFiltro({ s: "a" }, { s: "b" })).toBe(false);
  });
  it("ao sair da conta, some tudo o que é filtro e nada mais", () => {
    const g = guarda({ [chaveFiltros("a")]: "[]", outra: "1", [chaveFiltros("b")]: "[]" });
    limparFiltros(g);
    expect(g.length).toBe(1);
    expect(g.getItem("outra")).toBe("1");
  });
});
