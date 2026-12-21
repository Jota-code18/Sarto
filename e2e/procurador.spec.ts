import { expect, test } from "@playwright/test";
import { comExemplos } from "./apoio";

/**
 * Proprietário que mora fora: o procurador assina por ele. Mais de um e-mail e mais de uma chave
 * Pix, e a mobília escolhida entre sem mobília, semimobiliado e 100% mobiliado.
 */
test("procurador do proprietário, contatos a mais e mobília no funil de contrato", async ({ page }) => {
  const f = { por: "Verônica", em: new Date().toISOString() };
  const pes = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
  await comExemplos(page, "locacao", (d) => {
    d.contratacoes.push({
      id: "ctl_procurador",
      imovel: "Casa do procurador",
      bairro: "Centro",
      codigo: "",
      proprietario: { ...pes("Dono Que Mora Fora"), email: "dono@exemplo.com" },
      inquilino: { ...pes("Inquilino de teste"), email: "inquilino@exemplo.com" },
      aluguel: 2000,
      garantia: "Caução",
      coluna: "assinatura",
      entrouEm: new Date().toISOString(),
      checklist: { proposta: f, minuta: f, conferido: f, minuta_aprovada: f },
      drive: "",
      pareceres: [],
      obs: "",
      criadoEm: "2026-12-21",
    });
  });
  await page.route("**/api/clicksign", (r) => (r.request().method() === "GET" ? r.fulfill({ json: { ligado: true, webhook: true } }) : r.abort()));
  await page.goto("/locacao/contratacao");
  await page
    .getByRole("button", { name: /Casa do procurador/ })
    .first()
    .click();
  const g = page.getByRole("dialog");
  const dono = g.getByRole("group", { name: "Proprietário", exact: true });

  // a seção do procurador só abre quando marcada
  await expect(g.getByRole("group", { name: "Procurador do proprietário" })).toHaveCount(0);
  await dono.getByRole("checkbox", { name: "Assina por procurador" }).check();
  const proc = g.getByRole("group", { name: "Procurador do proprietário" });
  await proc.getByLabel("Nome do procurador").fill("Rita Procuradora Teste");
  await proc.getByLabel("E-mail", { exact: true }).fill("rita@exemplo.com");
  // telefone de outro país fica com o + e o código do país
  await dono.getByLabel("Telefone", { exact: true }).fill("+1 407 555 0100");
  await expect(dono.getByLabel("Telefone", { exact: true })).toHaveValue("+14075550100");

  // outro e-mail e outra chave Pix: o campo novo já vem com o foco
  await dono.getByRole("button", { name: "Outro e-mail" }).click();
  await expect(dono.getByRole("textbox", { name: "Outro e-mail 1", exact: true })).toBeFocused();
  await page.keyboard.type("dono2@exemplo.com");
  await dono.getByLabel("Chave Pix do repasse").fill("chave-1");
  await dono.getByRole("button", { name: "Outra chave Pix" }).click();
  await dono.getByRole("textbox", { name: "Outra chave Pix 1", exact: true }).fill("chave-2");
  await dono.getByRole("button", { name: "Tirar outra chave pix 1" }).click();
  await expect(dono.getByRole("textbox", { name: "Outra chave Pix 1", exact: true })).toHaveCount(0);

  // mobília: com móveis, pede a relação
  await expect(g.getByRole("textbox", { name: "Relação de móveis", exact: true })).toHaveCount(0);
  await g.getByLabel("Mobília", { exact: true }).selectOption({ label: "100% mobiliado" });
  await expect(g.getByRole("textbox", { name: "Relação de móveis", exact: true })).toBeVisible();
  await g.getByLabel("Mobília", { exact: true }).selectOption({ label: "Sem mobília" });
  await expect(g.getByRole("textbox", { name: "Relação de móveis", exact: true })).toHaveCount(0);

  // a procuração entra nos documentos do proprietário
  await expect(g.getByText("Procuração para o procurador (pública ou com firma reconhecida)")).toBeVisible();

  // no ClickSign, quem assina pelo proprietário é o procurador
  await g.getByRole("button", { name: "Enviar o contrato pelo ClickSign" }).click();
  const envio = g.getByRole("region", { name: "Enviar contrato de locação pelo ClickSign" });
  const primeiro = envio.getByRole("group", { name: "Assinante 1" });
  await expect(primeiro.getByRole("combobox").first()).toHaveValue("procurador");
  await expect(primeiro.getByRole("textbox").first()).toHaveValue("Rita Procuradora Teste");
});
