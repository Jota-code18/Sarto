import { expect, test } from "@playwright/test";
import { comExemplos } from "./apoio";

/** O contrato de locação só sobe para assinatura depois que o proprietário aprova a minuta */
test("envio ao ClickSign espera a minuta aprovada pelo proprietário", async ({ page }) => {
  const f = { por: "Verônica", em: new Date().toISOString() };
  const pes = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
  await comExemplos(page, "locacao", (d) => {
    d.contratacoes.push({
      id: "ctl_minuta",
      imovel: "Casa da minuta",
      bairro: "Centro",
      codigo: "",
      proprietario: pes("Dono de teste"),
      inquilino: pes("Inquilino de teste"),
      aluguel: 2000,
      garantia: "Caução",
      coluna: "assinatura",
      entrouEm: new Date().toISOString(),
      checklist: { proposta: f, minuta: f, conferido: f },
      drive: "",
      pareceres: [],
      obs: "",
      criadoEm: "2026-12-19",
    });
  });
  await page.route("**/api/clicksign", (r) => (r.request().method() === "GET" ? r.fulfill({ json: { ligado: true, webhook: true } }) : r.abort()));
  await page.goto("/locacao/contratacao");
  await page
    .getByRole("button", { name: /Casa da minuta/ })
    .first()
    .click();
  const g = page.getByRole("dialog");

  await expect(g.getByText(/O contrato vai para assinatura depois que o proprietário aprovar a minuta/)).toBeVisible();
  await expect(g.getByRole("button", { name: "Enviar o contrato pelo ClickSign" })).toHaveCount(0);

  // o proprietário aprovou: o envio aparece
  await g.getByRole("checkbox", { name: "Minuta aprovada pelo proprietário" }).check();
  await expect(g.getByRole("button", { name: "Enviar o contrato pelo ClickSign" })).toBeVisible();
  await expect(g.getByText(/depois que o proprietário aprovar a minuta/)).toHaveCount(0);
});
