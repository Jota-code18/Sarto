import { expect, type Locator, type Page, test } from "@playwright/test";
import { ETAPAS_CONTRATO } from "../src/lib/contratacao";
import { comExemplos } from "./apoio";

// pessoas, documentos e endereços inventados
const semRolagem = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
const QUALIFICACAO = "Qualificação para o contrato";
/** A qualificação fica dobrada: abre, preenche e confere que não falta nada */
async function qualificar(onde: Locator, profissao: string) {
  const q = onde.locator("details", { hasText: QUALIFICACAO }).first();
  await q.locator("summary").click();
  await q.getByLabel("RG e órgão emissor").fill("123 SSP/GO");
  await q.getByLabel("Nacionalidade").fill("brasileira");
  await q.getByLabel("Estado civil").fill("casado(a)");
  await expect(q.locator("summary")).toContainText("Falta profissão e endereço");
  await q.getByLabel("Profissão").fill(profissao);
  await q.getByLabel(/^Endereço completo/).fill("Rua Um, 10, Centro, Anápolis/GO");
  await expect(q.locator("summary")).toContainText("Completa");
}

test("contrato novo: matrícula, finalidade, qualificação, dois inquilinos e dois fiadores", async ({ page }) => {
  await comExemplos(page, "locacao");
  await page.goto("/locacao");
  await page.getByRole("button", { name: "Novo contrato" }).first().click();
  const g = page.getByRole("dialog");
  await g
    .getByLabel(/^Imóvel/)
    .first()
    .fill("Casa das partes");
  await g.getByLabel("Finalidade").selectOption("residencial");
  await g.getByLabel("Matrícula do imóvel").fill("98.765");
  await g.getByLabel("Cartório de registro").fill("Registro de Imóveis de Teste");
  await semRolagem(page);
  await g.getByRole("button", { name: "Continuar para inquilino" }).click();

  await g.getByLabel(/^Nome/).first().fill("Lia Teste");
  await qualificar(g.getByRole("group", { name: "Inquilino", exact: true }), "professora");
  const outros = g.getByRole("region", { name: "Outros inquilinos" });
  await outros.getByRole("button", { name: "Outro inquilino" }).click();
  // aberto e sem nome, avisa, mas deixa seguir e voltar
  await expect(g.getByText(/^Falta aqui, para salvar: .*nome do outro inquilino/)).toBeVisible();
  await g.getByRole("button", { name: "Continuar para valores" }).click();
  await expect(g.getByRole("heading", { name: "Valores" })).toBeVisible();
  await g.getByRole("navigation", { name: "Etapas do contrato" }).getByRole("button", { name: "Inquilino" }).click();
  await outros.getByLabel(/^Nome do outro inquilino/).fill("Bia Junto");
  await g.getByRole("group", { name: "Garantia e seguro" }).getByLabel("Tipo").selectOption("fiador");
  await g
    .getByLabel(/^Fiador/)
    .first()
    .fill("Ivo Fiador");
  const fiadores = g.getByRole("region", { name: "Outros fiadores" });
  await fiadores.getByRole("button", { name: "Outro fiador" }).click();
  await fiadores.getByLabel(/^Nome do outro fiador/).fill("Eva Fiadora");
  await semRolagem(page);
  await g.getByRole("button", { name: "Continuar para valores" }).click();
  await g
    .getByLabel(/^Aluguel/)
    .first()
    .fill("2000");
  await g.getByRole("button", { name: "Continuar para mensagens" }).click();
  await g.getByRole("button", { name: "Continuar para repasse" }).click();
  await g.getByLabel(/^Nome/).first().fill("Dono da casa");
  await g.getByRole("button", { name: "Continuar para documentos" }).click();
  // cada um entrega os seus
  await expect(g.getByRole("group", { name: /^Outros inquilinos/ }).getByRole("checkbox", { name: "Documento com foto de Bia Junto" })).toBeChecked();
  await expect(g.getByRole("group", { name: /^Outros fiadores/ }).getByRole("checkbox", { name: "Documento com foto de Eva Fiadora" })).toBeChecked();
  await g.getByRole("button", { name: "Continuar para certidões" }).click();
  await g.getByRole("button", { name: "Continuar para conferir" }).click();
  await expect(g.getByText("98.765, Registro de Imóveis de Teste")).toBeVisible();
  await expect(g.getByText("Fiador: Ivo Fiador, Eva Fiadora")).toBeVisible();
  await expect(g.getByText(/^Bia Junto: falta nacionalidade, estado civil, profissão, RG e endereço; Ivo Fiador: falta/)).toBeVisible();
  await semRolagem(page);
  await g.getByRole("button", { name: "Salvar contrato" }).click();
  await expect(g.getByRole("button", { name: "Mudar a seleção" })).toBeVisible();

  // acha pela matrícula e por quem aluga junto, e o que foi digitado está lá
  await page.goto("/locacao?busca=98.765");
  await expect(page.getByRole("button", { name: /Casa das partes/ }).first()).toBeVisible();
  await page.goto("/locacao?busca=Bia Junto");
  await page
    .getByRole("button", { name: /Casa das partes/ })
    .first()
    .click();
  await expect(g.getByText("Ivo Fiador, Eva Fiadora")).toBeVisible();
  await g.getByRole("tab", { name: "Dados do contrato" }).click();
  await expect(g.getByRole("group", { name: "Inquilino", exact: true }).locator("summary").first()).toContainText("Completa");
  await expect(fiadores.getByLabel(/^Nome do outro fiador/)).toHaveValue("Eva Fiadora");
  await semRolagem(page);
});

test("funil: as partes, a matrícula e a finalidade seguem para o contrato", async ({ page }) => {
  const f = { por: "Igor", em: "2026-12-20T10:00:00.000Z" };
  const pessoa = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
  await comExemplos(page, "locacao", (d) => {
    d.contratacoes = [
      {
        id: "ctl_pt",
        imovel: "Casa do funil",
        bairro: "Centro",
        codigo: "",
        proprietario: pessoa("Dono do Funil"),
        inquilino: pessoa("Lia Teste"),
        aluguel: 2000,
        garantia: "",
        coluna: "vistoria_assinatura",
        entrouEm: f.em,
        checklist: Object.fromEntries(ETAPAS_CONTRATO.flatMap((e) => e.itens.map((i) => [i.id, f]))),
        drive: "https://drive.google.com/drive/folders/teste",
        driveEm: f,
        pareceres: [{ ...f, por: "Gabi", aceita: true, obs: "" }],
        ficha: { garantiaTipo: "fiador", fiador: pessoa("Ivo Fiador") },
        obs: "",
        criadoEm: "2026-12-20",
      },
    ];
    d.dossies.push({
      id: "ds_pt",
      titulo: "Locação: Lia Teste",
      origem: "locacao",
      origemId: "ctl_pt",
      partes: [],
      certidoes: [{ id: "ce_pt", parteId: "", tipo: "cndt", status: "dispensada" }],
      parecer: "",
      risco: "liberado",
      criadoEm: "2026-12-20",
    });
  });
  await page.goto("/locacao/contratacao?c=ctl_pt");
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Dados", exact: true }).click();
  await g.getByLabel("Matrícula do imóvel").fill("98.765");
  await g.getByLabel("Cartório de registro").fill("Registro de Imóveis de Teste");
  await g.getByLabel("Finalidade").selectOption("comercial");
  await qualificar(g.getByRole("group", { name: "Proprietário", exact: true }), "médica");
  const outros = g.getByRole("region", { name: "Outros inquilinos" });
  await outros.getByRole("button", { name: "Outro inquilino" }).click();
  await outros.getByLabel(/^Nome do outro inquilino/).fill("Bia Junto");
  const fiadores = g.getByRole("region", { name: "Outros fiadores" });
  await fiadores.getByRole("button", { name: "Outro fiador" }).click();
  await fiadores.getByLabel(/^Nome do outro fiador/).fill("Eva Fiadora");
  await semRolagem(page);
  await g.getByRole("button", { name: "Salvar", exact: true }).click();

  await page.goto("/locacao/contratacao?c=ctl_pt&aba=dados");
  await expect(outros.getByLabel(/^Nome do outro inquilino/)).toHaveValue("Bia Junto");
  await expect(fiadores.getByLabel(/^Nome do outro fiador/)).toHaveValue("Eva Fiadora");
  await expect(g.getByLabel("Matrícula do imóvel")).toHaveValue("98.765");
  await expect(g.getByRole("group", { name: "Proprietário", exact: true }).locator("summary").first()).toContainText("Completa");
  await semRolagem(page);

  await g.getByRole("tab", { name: "Checklist e documentos" }).click();
  await g.getByRole("button", { name: /^Ativar contrato/ }).click();
  await expect(page.getByText(/^Contrato ativo em Contratos/)).toBeVisible();
  await page.goto("/locacao?busca=98.765");
  await page
    .getByRole("button", { name: /Casa do funil/ })
    .first()
    .click();
  await expect(g.getByText("98.765, Registro de Imóveis de Teste")).toBeVisible();
  await expect(g.getByText("Ivo Fiador, Eva Fiadora")).toBeVisible();
  await g.getByRole("tab", { name: "Dados do contrato" }).click();
  await expect(g.getByLabel("Finalidade")).toHaveValue("comercial");
  await expect(outros.getByLabel(/^Nome do outro inquilino/)).toHaveValue("Bia Junto");
  await expect(g.getByRole("group", { name: "Proprietário", exact: true }).locator("summary").first()).toContainText("Completa");
});
