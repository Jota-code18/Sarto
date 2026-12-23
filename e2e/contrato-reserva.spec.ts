import { expect, type Page, test } from "@playwright/test";
import { novaMinutaDaReserva } from "../src/lib/contratoReserva";
import { preencher } from "../src/lib/juridico";
import type { Dados, Modelo } from "../src/lib/tipos";
import { comExemplos } from "./apoio";

// tudo aqui é inventado: empreendimento, pessoas, valores e o texto do contrato
const MODELO: Modelo = {
  id: "mod_reserva",
  nome: "Reserva de teste",
  grupo: "Lançamento",
  corpo:
    "CONTRATO DE TESTE\n{{proponente_qualificacao}} reserva a {{unidade_descricao}}, por {{preco}} ({{preco_extenso}}). Reserva de {{reserva_valor}}, saldo da entrada em {{entrada_parcelas}}. Saldo do preço: {{condicoes_pagamento}}.",
  validado: { por: "Gabi", em: "2026-12-01T12:00:00.000Z" },
};
const dia = () => new Date().toISOString();
const pessoa = (nome: string, email: string) => ({ nome, email, tel: "", cpf: "" });

/** O modelo validado, o cadastro com quem assina e a reserva da unidade 102 confirmada e completa */
function comContrato(d: Dados) {
  d.modelos.push(MODELO);
  const e = d.empreendimentos[1];
  e.contrato = { modeloId: MODELO.id, valorReserva: 5000, incorporadora: pessoa("Rui Diretor Teste", "rui@exemplo.com"), sarto: pessoa("Lia Sarto Teste", "lia@exemplo.com") };
  const r = d.reservas[1];
  Object.assign(r, {
    cliente: "Ana Exemplo Teste",
    email: "ana@exemplo.com",
    telefone: "62999990000",
    rg: "1234567 SSP/GO",
    nacionalidade: "brasileira",
    estadoCivil: "solteira",
    profissao: "professora",
    endereco: "Rua Um, nº 1, Centro, Anápolis/GO, CEP 75000-000",
    conta: "Pix ana@exemplo.com",
    confirmada: { em: dia(), por: "Igor" },
  });
  return { e, r };
}
function liberada(d: Dados) {
  const { e, r } = comContrato(d);
  const m = novaMinutaDaReserva(r, e, MODELO, { id: "min_reserva", agora: dia(), hoje: dia().slice(0, 10), prazo: dia() });
  d.minutas.push({ ...m, status: "liberada", texto: preencher(MODELO.corpo, m.campos), revisao: { por: "Gabi", em: dia() } });
  return { e, r };
}
const clicksign = (page: Page, aoEnviar: (corpo: Record<string, unknown>) => void = () => {}) =>
  page.route("**/api/clicksign", (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: { ligado: true, webhook: true } });
    aoEnviar(r.request().postDataJSON());
    return r.fulfill({ json: { ok: true, envelope: "env-1", semAviso: false } });
  });
/** Troca de perfil em Minutas e reabre a minuta da reserva */
async function comoPerfil(page: Page, perfil: string) {
  await page.goto("/minutas");
  if ((page.viewportSize()?.width ?? 0) < 1024) await page.getByRole("button", { name: "Menu" }).first().click();
  await page
    .getByLabel("Usando como")
    .filter({ visible: true })
    .selectOption({ value: `p:${perfil}` });
  await page.goto("/minutas");
  await page.getByRole("button", { name: /^Contrato de reserva: unidade 102/ }).click();
}
const daAna = (page: Page) => page.getByRole("dialog").filter({ hasText: "Reserva de Ana Exemplo Teste" });
const contrato = (page: Page) => daAna(page).getByRole("region", { name: "Contrato de reserva" });

test("o contrato nasce da reserva, a Gabi libera e ele vai para assinatura", async ({ page }) => {
  await comExemplos(page, "comercial", (d) => void comContrato(d));
  let enviado: Record<string, unknown> = {};
  await clicksign(page, (c) => {
    enviado = c;
  });
  await page.goto("/lancamentos?r=res_1");
  await expect(contrato(page).getByText("Sem contrato")).toBeVisible();
  await contrato(page).getByRole("button", { name: "Gerar contrato" }).click();

  // já abre em Minutas, preenchido com a ficha
  await expect(page).toHaveURL(/\/minutas\?m=/);
  const m = page.getByRole("dialog").filter({ hasText: "Contrato de reserva: unidade 102, Edifício Modelo Sul" });
  await expect(m.getByText(/Ana Exemplo Teste, brasileira, solteira, professora/).first()).toBeVisible();
  await expect(m.locator("mark")).toHaveCount(0);
  await m.getByRole("button", { name: "Enviar para a Gabi" }).click();
  await expect(m.getByRole("button", { name: "Revisei e libero" })).toBeDisabled();
  await page.goto("/lancamentos?r=res_1");
  await expect(contrato(page).getByText(/^A Gabi revisa até /)).toBeVisible();
  await expect(contrato(page).getByRole("button", { name: "Mandar para assinatura" })).toHaveCount(0);

  await contrato(page).getByRole("link", { name: "Abrir o contrato" }).click();
  await expect(m).toBeVisible();
  await comoPerfil(page, "juridico");
  await m.getByRole("button", { name: "Revisei e libero" }).click();
  await expect(m.getByText(/^Revisada e liberada por /)).toBeVisible();

  await comoPerfil(page, "comercial");
  await m.getByRole("link", { name: "Ver a reserva" }).click();
  await contrato(page).getByRole("button", { name: "Mandar para assinatura" }).click();
  await contrato(page).getByRole("button", { name: "Enviar para 3 assinantes" }).click();
  await expect(page.getByText("Enviado. Cada assinante recebe o pedido pelo canal escolhido.")).toBeVisible();
  // a tela só diz qual é a reserva e quem assina
  expect(enviado).toMatchObject({ acao: "enviar", reservaId: "res_1" });
  expect(enviado).not.toHaveProperty("texto");
  expect((enviado.assinantes as { papel: string }[]).map((a) => a.papel)).toEqual(["proponente", "incorporadora", "sarto"]);
});

test("ficha que muda depois da liberação trava o envio até o contrato ser atualizado", async ({ page }) => {
  await comExemplos(page, "comercial", (d) => void liberada(d));
  await clicksign(page);
  await page.goto("/lancamentos?r=res_1");
  await expect(contrato(page).getByRole("button", { name: "Mandar para assinatura" })).toBeVisible();
  await daAna(page).getByLabel("Endereço completo").fill("Rua Dois, nº 2, Centro, Anápolis/GO, CEP 75000-000");
  await daAna(page).getByRole("button", { name: "Salvar reserva" }).click();
  await page.goto("/lancamentos?r=res_1");
  await expect(contrato(page).getByText(/^A ficha mudou depois do contrato: /)).toBeVisible();
  await expect(contrato(page).getByRole("button", { name: "Mandar para assinatura" })).toHaveCount(0);
  await contrato(page).getByRole("button", { name: "Atualizar o contrato" }).click();
  await expect(contrato(page).getByText("Abra, confira os campos e mande para a Gabi revisar.")).toBeVisible();
  await contrato(page).getByRole("link", { name: "Abrir o contrato" }).click();
  await expect(
    page
      .getByRole("dialog")
      .getByText(/Rua Dois, nº 2/)
      .first(),
  ).toBeVisible();
});

test("sem o modelo, diz o próximo passo; no cadastro escolhe o modelo e quem assina", async ({ page }) => {
  await comExemplos(page, "comercial", (d) => {
    const { e } = comContrato(d);
    e.contrato = undefined;
  });
  await clicksign(page);
  await page.goto("/lancamentos?r=res_1");
  await expect(contrato(page).getByText(/^Falta o modelo do contrato da incorporadora\./)).toBeVisible();
  await daAna(page).getByRole("button", { name: "Fechar" }).click();

  const cartao = page.locator("section[id^=lancamento-]").filter({ has: page.getByRole("heading", { name: /^Edifício Modelo Sul/ }) });
  await cartao.getByRole("button", { name: "Editar cadastro" }).click();
  const g = page.getByRole("dialog").filter({ hasText: "Edifício Modelo Sul" });
  await g.getByLabel("Modelo do contrato").selectOption("Reserva de teste");
  await g.getByLabel("Valor da reserva").fill("5000");
  await g.getByRole("group", { name: "Quem assina pela incorporadora" }).getByLabel("Nome completo").fill("Rui Diretor Teste");
  await g.getByRole("button", { name: "Salvar" }).click();
  await page.goto("/lancamentos?r=res_1");
  await expect(contrato(page).getByText("No cadastro do lançamento falta: quem assina pela Sarto.")).toBeVisible();
  await expect(contrato(page).getByRole("button", { name: "Gerar contrato" })).toBeEnabled();
});

test("contrato feito fora do painel entra como anexo e dispensa gerar outro", async ({ page }) => {
  await comExemplos(page, "comercial", (d) => void comContrato(d));
  await clicksign(page);
  await page.goto("/lancamentos?r=res_1");
  await expect(contrato(page).getByRole("button", { name: "Gerar contrato" })).toBeVisible();
  const pdf = { name: "contrato.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF") };
  await contrato(page).getByLabel("Anexar Contrato assinado").setInputFiles(pdf);
  await expect(contrato(page).getByText("Anexado", { exact: true })).toBeVisible();
  await expect(contrato(page).getByRole("button", { name: "contrato.pdf" })).toBeVisible();
  await expect(contrato(page).getByRole("button", { name: "Gerar contrato" })).toHaveCount(0);
  await daAna(page).getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByText("Esta reserva tem o contrato anexado.")).toBeVisible();
  const largura = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(largura).toBeLessThanOrEqual(0);

  // tirou o anexo: volta o caminho pelo painel
  await contrato(page).getByRole("button", { name: "Tirar o anexo de Contrato assinado" }).click();
  await expect(contrato(page).getByText("Sem contrato")).toBeVisible();
  await expect(contrato(page).getByRole("button", { name: "Gerar contrato" })).toBeVisible();
});

test("contrato assinado fica na reserva, que não pode mais ser excluída", async ({ page }) => {
  await comExemplos(page, "comercial", (d) => {
    const { r } = liberada(d);
    d.assinaturas.push({
      id: "env_1",
      documentoId: "doc_1",
      contratacaoId: "",
      reservaId: r.id,
      doc: "reserva",
      arquivo: { chave: "", nome: "Contrato de reserva, unidade 102.docx" },
      assinantes: [{ nome: "Ana Exemplo Teste", papel: "proponente", canal: "email" }],
      status: "assinado",
      enviado: { por: "Igor", em: dia() },
      concluido: { por: "ClickSign", em: dia() },
      assinado: { chave: "nuvem:reservas/abc123def.pdf", nome: "Contrato de reserva, unidade 102.pdf", por: "ClickSign", em: dia() },
    });
  });
  await clicksign(page);
  await page.goto("/lancamentos?r=res_1");
  await expect(contrato(page).getByText("Assinado", { exact: true })).toBeVisible();
  await expect(contrato(page).getByRole("button", { name: "Abrir o contrato assinado" })).toBeVisible();
  await expect(contrato(page).getByRole("button", { name: "Mandar para assinatura" })).toHaveCount(0);
  await daAna(page).getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByText("Esta reserva tem contrato no ClickSign. Encerre a reserva em vez de excluir.")).toBeVisible();
  const largura = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(largura).toBeLessThanOrEqual(0);
});
