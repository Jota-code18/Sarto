import { describe, expect, it } from "vitest";
import {
  assinantesDoCard,
  comAssinaturas,
  corpoAssinante,
  corpoAutenticacao,
  corpoDocumento,
  corpoQualificacao,
  eventoDoWebhook,
  faltaNoAssinante,
  faltaNosAssinantes,
  statusDoEnvelope,
  validarEnvio,
  validarEnvioAcordo,
  validarEnvioReserva,
} from "./assinaturas";
import { ITENS_VISTORIA_ASSINADA } from "./contratacao";
import { posso } from "./permissao";
import type { Assinatura } from "./tipos";

// dados de exemplo; CPF de teste conhecido, ninguém real
const CPF = "529.982.247-25";
const ana = { nome: "Ana Exemplo Teste", email: "ana@exemplo.com", tel: "(62) 99999-0000", cpf: "", papel: "inquilino" as const, canal: "email" as const };
const pedido = (extra: Record<string, unknown> = {}) => ({
  acao: "enviar",
  contratacaoId: "card-1",
  doc: "contrato",
  arquivo: "nuvem:documentos/abc123def456.pdf",
  nomeArquivo: "Contrato final.pdf",
  assinantes: [ana],
  ...extra,
});

describe("validarEnvio", () => {
  it("aceita o pedido certo e guarda só os campos esperados", () => {
    const v = validarEnvio({ ...pedido(), perfil: "socios", assinantes: [{ ...ana, admin: true }] });
    expect("pedido" in v && v.pedido).toEqual({
      contratacaoId: "card-1",
      doc: "contrato",
      arquivo: "nuvem:documentos/abc123def456.pdf",
      nomeArquivo: "Contrato final.pdf",
      assinantes: [{ nome: "Ana Exemplo Teste", email: "ana@exemplo.com", tel: "(62) 99999-0000", cpf: "", papel: "inquilino", canal: "email" }],
    });
  });
  it("recusa arquivo que não é PDF do bucket de documentos e id estranho", () => {
    expect(validarEnvio(pedido({ arquivo: "nuvem:fichas/abc123def456.pdf" }))).toEqual({ erro: "Pedido inválido" });
    expect(validarEnvio(pedido({ arquivo: "nuvem:documentos/abc123def456.jpg" }))).toEqual({ erro: "Pedido inválido" });
    expect(validarEnvio(pedido({ contratacaoId: "../x" }))).toEqual({ erro: "Pedido inválido" });
    expect(validarEnvio(pedido({ doc: "distrato" }))).toEqual({ erro: "Pedido inválido" });
  });
  it("diz o que falta em cada assinante", () => {
    expect(validarEnvio(pedido({ assinantes: [] }))).toEqual({ erro: "Escolha pelo menos um assinante" });
    expect(validarEnvio(pedido({ assinantes: [{ ...ana, nome: "Ana" }] }))).toEqual({ erro: "Ana: falta nome e sobrenome" });
    expect(validarEnvio(pedido({ assinantes: [{ ...ana, email: "ana@" }] }))).toMatchObject({ erro: expect.stringContaining("e-mail") });
    expect(validarEnvio(pedido({ assinantes: [{ ...ana, canal: "whatsapp", tel: "9999" }] }))).toMatchObject({ erro: expect.stringContaining("celular") });
    expect(validarEnvio(pedido({ assinantes: [{ ...ana, cpf: "111.111.111-11" }] }))).toMatchObject({ erro: expect.stringContaining("CPF") });
    expect(validarEnvio(pedido({ assinantes: [{ ...ana, papel: "socio" }] }))).toEqual({ erro: "Pedido inválido" });
    expect(validarEnvio(pedido({ assinantes: [ana, { ...ana, nome: "Bia Exemplo", email: "ANA@exemplo.com" }] }))).toEqual({ erro: "Dois assinantes com o mesmo e-mail" });
    expect(validarEnvio(pedido({ assinantes: Array(13).fill(ana) }))).toEqual({ erro: "No máximo 12 assinantes" });
  });
  it("limpa o nome do arquivo e garante .pdf", () => {
    const v = validarEnvio(pedido({ nomeArquivo: "<script>Contrato?.pdf" }));
    expect("pedido" in v && v.pedido.nomeArquivo).toBe("scriptContrato.pdf");
    const w = validarEnvio(pedido({ nomeArquivo: "" }));
    expect("pedido" in w && w.pedido.nomeArquivo).toBe("Contrato de locação.pdf");
  });
});

describe("validarEnvioReserva", () => {
  const cliente = { ...ana, papel: "proponente" as const };
  const rui = { ...ana, nome: "Rui Diretor Teste", email: "rui@exemplo.com", papel: "incorporadora" as const };
  it("aceita só a reserva e quem assina: o documento sai do banco, não da tela", () => {
    const v = validarEnvioReserva({ reservaId: "res-1", assinantes: [cliente, { ...rui, admin: true }], arquivo: "nuvem:documentos/abc123def456.pdf", texto: "outro contrato" });
    expect(v).toEqual({ reservaId: "res-1", assinantes: [cliente, rui] });
  });
  it("o cliente e a incorporadora assinam sempre", () => {
    expect(validarEnvioReserva({ reservaId: "res-1", assinantes: [cliente] })).toEqual({ erro: "Falta quem assina como incorporadora" });
    expect(validarEnvioReserva({ reservaId: "res-1", assinantes: [rui] })).toEqual({ erro: "Falta quem assina como proponente" });
    expect(validarEnvioReserva({ reservaId: "res-1", assinantes: [] })).toEqual({ erro: "Escolha pelo menos um assinante" });
    expect(validarEnvioReserva({ reservaId: "../x", assinantes: [cliente, rui] })).toEqual({ erro: "Pedido inválido" });
    expect(validarEnvioReserva(null)).toEqual({ erro: "Pedido inválido" });
  });
  it("o acordo do despejo aceita só o caso e quem assina", () => {
    const v = validarEnvioAcordo({ despejoId: "d-1", assinantes: [{ ...ana, admin: true }], arquivo: "nuvem:documentos/abc123def456.pdf", texto: "outro acordo" });
    expect(v).toEqual({ despejoId: "d-1", assinantes: [ana] });
    expect(validarEnvioAcordo({ despejoId: "../x", assinantes: [ana] })).toEqual({ erro: "Pedido inválido" });
    expect(validarEnvioAcordo({ despejoId: "d-1", assinantes: [] })).toEqual({ erro: "Escolha pelo menos um assinante" });
    expect(validarEnvioAcordo(null)).toEqual({ erro: "Pedido inválido" });
  });
  it("o pedido do card da locação não aceita o contrato de reserva nem o acordo", () => {
    expect(validarEnvio(pedido({ doc: "reserva" }))).toEqual({ erro: "Pedido inválido" });
    expect(validarEnvio(pedido({ doc: "acordo" }))).toEqual({ erro: "Pedido inválido" });
  });
  it("Word e PDF sobem ao ClickSign com o tipo certo", () => {
    const uri = (nome: string) => corpoDocumento(nome, "QUJD").data.attributes.content_base64;
    expect(uri("Contrato.pdf")).toBe("data:application/pdf;base64,QUJD");
    expect(uri("Contrato.docx")).toBe("data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,QUJD");
  });
});

describe("assinante no ClickSign", () => {
  it("WhatsApp: pedido e aviso pelo WhatsApp, celular sem o 55, código pelo WhatsApp", () => {
    const b = corpoAssinante({ ...ana, canal: "whatsapp", tel: "+55 (62) 99999-0000", email: "" }).data.attributes;
    expect(b).toMatchObject({ name: "Ana Exemplo Teste", phone_number: "62999990000", has_documentation: false });
    expect(b).not.toHaveProperty("email");
    expect(b.communicate_events).toEqual({ signature_request: "whatsapp", signature_reminder: "none", document_signed: "whatsapp" });
    expect(corpoAutenticacao("d1", "s1", "whatsapp").data.attributes).toEqual({ action: "provide_evidence", auth: "whatsapp" });
  });
  it("e-mail com CPF: documento formatado", () => {
    const b = corpoAssinante({ ...ana, cpf: "52998224725" }).data.attributes;
    expect(b).toMatchObject({ email: "ana@exemplo.com", has_documentation: true, documentation: CPF });
    expect(b.communicate_events.signature_request).toBe("email");
  });
  it("cada papel assina como o contrato diz", () => {
    const role = (p: Parameters<typeof corpoQualificacao>[2]) => corpoQualificacao("d1", "s1", p).data.attributes.role;
    expect([role("proprietario"), role("inquilino"), role("fiador"), role("testemunha"), role("sarto"), role("procurador")]).toEqual([
      "lessor",
      "lessee",
      "guarantor",
      "witness",
      "sign",
      "sign",
    ]);
    expect(corpoQualificacao("d1", "s1", "inquilino").data.relationships.signer.data).toEqual({ type: "signers", id: "s1" });
  });
  it("o card já traz proprietário, inquilino e fiador, e o que falta aparece", () => {
    const vazio = { nome: "", doc: "", tel: "", email: "" };
    const l = assinantesDoCard({
      proprietario: { nome: "Paulo Exemplo", doc: CPF, tel: "", email: "paulo@exemplo.com" },
      inquilino: { nome: "Ana Exemplo", doc: "", tel: "62999990000", email: "" },
      ficha: { fiador: vazio },
    });
    expect(l.map((a) => [a.papel, a.canal, a.cpf])).toEqual([
      ["proprietario", "email", CPF],
      ["inquilino", "whatsapp", ""],
    ]);
    expect(l.map(faltaNoAssinante)).toEqual([null, null]);
  });
  it("proprietário que mora fora: o procurador assina por ele, e o telefone de outro país não vira celular do ClickSign", () => {
    const procurador = { nome: "Rita Procuradora Teste", doc: CPF, tel: "", email: "", outrosEmails: ["rita@exemplo.com"] };
    const dono = { nome: "Paulo Exemplo", doc: "", tel: "+14075550100", email: "paulo@exemplo.com", temProcurador: true, procurador };
    const l = assinantesDoCard({ proprietario: dono, inquilino: { nome: "Ana Exemplo", doc: "", tel: "62999990000", email: "" } });
    // o e-mail que estiver na lista serve, mesmo sem o principal
    expect(l.map((a) => [a.papel, a.nome, a.email, a.canal])).toEqual([
      ["procurador", "Rita Procuradora Teste", "rita@exemplo.com", "email"],
      ["inquilino", "Ana Exemplo", "", "whatsapp"],
    ]);
    // desmarcado, ou marcado sem o nome do procurador: assina o próprio proprietário
    const vazio = { nome: "", doc: "", tel: "", email: "" };
    expect(assinantesDoCard({ proprietario: { ...dono, temProcurador: false }, inquilino: vazio })[0].papel).toBe("proprietario");
    expect(assinantesDoCard({ proprietario: { ...dono, procurador: vazio }, inquilino: vazio })[0].papel).toBe("proprietario");
    const b = corpoAssinante({ ...ana, tel: "+1 407 555 0100" }).data.attributes;
    expect(b).not.toHaveProperty("phone_number");
    expect(faltaNoAssinante({ ...ana, canal: "whatsapp", tel: "+14075550100" })).toBe("celular com DDD");
  });
});

describe("estado do envelope e webhook", () => {
  it("só fechado conta como assinado", () => {
    expect([statusDoEnvelope("closed"), statusDoEnvelope("canceled"), statusDoEnvelope("running"), statusDoEnvelope(undefined)]).toEqual(["assinado", "cancelado", null, null]);
  });
  it("o webhook só aponta o envelope; quem decide é a consulta", () => {
    expect(eventoDoWebhook({ event: { name: "auto_close" }, document: { key: "abc-123" } })).toEqual({ nome: "auto_close", chaves: ["abc-123"], fim: true });
    expect(eventoDoWebhook({ event: { name: "sign" } })).toEqual({ nome: "sign", chaves: [], fim: false });
    expect(eventoDoWebhook({ event: { name: "close" }, document: { key: "../../x?y" } })?.chaves).toEqual([]);
    expect(eventoDoWebhook({})).toBeNull();
  });
});

describe("checklist do card com o ClickSign", () => {
  const f = (em: string) => ({ por: "ClickSign", em });
  const envio = (p: Partial<Assinatura>): Assinatura => ({
    id: "env-1",
    documentoId: "doc-1",
    contratacaoId: "card-1",
    doc: "contrato",
    arquivo: { chave: "nuvem:documentos/abc123def456.pdf", nome: "c.pdf" },
    assinantes: [],
    status: "enviado",
    enviado: { por: "Equipe", em: "2026-12-01T10:00:00Z" },
    ...p,
  });
  it("envio marca enviado; fechado marca assinado", () => {
    const { check, doClicksign } = comAssinaturas({}, [envio({ status: "assinado", concluido: f("2026-12-02T10:00:00Z") })]);
    expect(check.enviado?.em).toBe("2026-12-01T10:00:00Z");
    expect(check.assinado).toEqual(f("2026-12-02T10:00:00Z"));
    expect(doClicksign).toEqual(["enviado", "assinado"]);
  });
  it("o que alguém marcou à mão vale primeiro, e cancelado não conta como enviado", () => {
    const mao = { por: "Verônica", em: "2026-11-30T10:00:00Z" };
    expect(comAssinaturas({ enviado: mao }, [envio({})]).check.enviado).toEqual(mao);
    expect(comAssinaturas({}, [envio({ status: "cancelado" })]).check).toEqual({});
  });
  it("laudo de vistoria fechado marca todas as assinaturas da vistoria", () => {
    const { check } = comAssinaturas({}, [envio({ doc: "vistoria", status: "assinado", concluido: f("2026-12-03T10:00:00Z") })]);
    expect(ITENS_VISTORIA_ASSINADA).toHaveLength(6);
    for (const i of ITENS_VISTORIA_ASSINADA) expect(check[i]).toBeTruthy();
    expect(check.assinado).toBeUndefined();
  });
});

describe("permissão das assinaturas", () => {
  it("quem cuida do funil lê; ninguém grava pelo navegador, nem sócio", () => {
    expect(posso({ perfil: "locacao", acessos: [] }, "assinaturas", false)).toBe(true);
    expect(posso({ perfil: "locacao", acessos: [] }, "assinaturas", true)).toBe(false);
    expect(posso({ perfil: "socios", acessos: [] }, "assinaturas", true)).toBe(false);
    expect(posso({ perfil: "marketing", acessos: [] }, "assinaturas", false)).toBe(false);
  });
  it("comercial, locação e administrativo leem os modelos para gerar os textos, mas quem muda é o jurídico", () => {
    for (const perfil of ["locacao", "administrativo"] as const) {
      expect(posso({ perfil, acessos: [] }, "modelos", false)).toBe(true);
      expect(posso({ perfil, acessos: [] }, "modelos", true)).toBe(false);
    }
    expect(posso({ perfil: "comercial", acessos: [] }, "modelos", false)).toBe(true);
    expect(posso({ perfil: "comercial", acessos: [] }, "modelos", true)).toBe(false);
    expect(posso({ perfil: "juridico", acessos: [] }, "modelos", true)).toBe(true);
    expect(posso({ perfil: "socios", acessos: [] }, "modelos", true)).toBe(true);
    expect(posso({ perfil: "comercial", acessos: [] }, "minutas", true)).toBe(true);
  });
});

describe("o que falta na lista de quem assina", () => {
  it("diz de quem é cada falta, e lista vazia também falta", () => {
    expect(faltaNosAssinantes([])).toEqual(["quem assina"]);
    expect(faltaNosAssinantes([ana])).toEqual([]);
    expect(faltaNosAssinantes([{ ...ana, email: "ana@" }, { ...ana, nome: "" }, ana])).toEqual(["Ana Exemplo Teste (e-mail válido)", "nome e sobrenome"]);
  });
});
