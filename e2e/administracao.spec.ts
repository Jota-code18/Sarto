import { expect, type Page, test } from "@playwright/test";
import { ETAPAS_CONTRATO } from "../src/lib/contratacao";
import type { Contrato, Dados } from "../src/lib/tipos";
import { comExemplos, dadosGuardados } from "./apoio";

// pessoas e imóveis inventados
const semRolagem = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
/** os contratos deste imóvel, como ficaram guardados: um só, quando nada foi duplicado */
const contratos = async (page: Page, imovel: string) => (await dadosGuardados(page))?.contratos.filter((k) => k.imovel === imovel);
const pessoa = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
/** Um imóvel que a Sarto administra e ainda não alugou, já salvo */
const vago = (d: Dados, x: Partial<Contrato> = {}): Contrato => ({
  ...d.contratos[0],
  id: "ct_vago",
  codigo: "L900",
  imovel: "Casa vaga",
  modalidade: "sem_inquilino",
  proprietario: { ...pessoa("Dona Teste"), contas: [] },
  coproprietarios: undefined,
  inquilino: pessoa(""),
  aluguel: 1800,
  inicio: "",
  fim: "",
  ultimoReajuste: "",
  garantia: "",
  garantiaTipo: undefined,
  garantiaVence: "",
  seguroVence: "",
  adm: { inicio: "2026-12-01", renovaAuto: true, prazo: "determinado", meses: 12 },
  docsSelecao: { feita: { por: "Equipe", em: "2026-12-01T10:00:00.000Z" } },
  status: "ativo",
  checklist: {},
  ...x,
});

test("imóvel com contrato de administração e sem inquilino fica na aba dele, com tudo menos o inquilino", async ({ page }) => {
  await comExemplos(page, "locacao");
  await page.goto("/locacao");
  const abas = page.getByRole("tablist").first();
  await expect(abas.getByRole("tab")).toHaveText([/^Locação/, /^Administração/, /^Intermediações/]);
  await abas.getByRole("tab", { name: /^Administração/ }).click();
  await expect(page.getByText(/^Nenhum imóvel sem inquilino/)).toBeVisible();
  await semRolagem(page);

  await page.getByRole("button", { name: "Novo imóvel" }).click();
  const g = page.getByRole("dialog");
  const etapas = g.getByRole("navigation", { name: "Etapas do contrato" });
  await expect(etapas.getByRole("button", { name: /^(Inquilino|Mensagens)/ })).toHaveCount(0);
  await expect(g.getByLabel("A Sarto", { exact: true })).toHaveValue("sem_inquilino");
  // trocar o campo traz a etapa do inquilino, e voltar atrás tira
  await g.getByLabel("A Sarto", { exact: true }).selectOption("administracao");
  await expect(etapas.getByRole("button", { name: /^Inquilino/ })).toBeVisible();
  await g.getByLabel("A Sarto", { exact: true }).selectOption("sem_inquilino");
  await expect(etapas.getByRole("button", { name: /^Inquilino/ })).toHaveCount(0);
  await g
    .getByLabel(/^Imóvel/)
    .first()
    .fill("Casa sem inquilino");
  await g.getByRole("button", { name: "Continuar para valores" }).click();
  await expect(g.getByLabel(/^Aluguel pretendido/)).toBeVisible();
  await expect(g.getByLabel(/^(Dia do vencimento|Início|Multa por atraso)/)).toHaveCount(0);
  await semRolagem(page);
  // sem valor combinado, dá para seguir e salvar
  await g.getByRole("button", { name: "Continuar para proprietário" }).click();
  await g.getByLabel(/^Nome/).first().fill("Dona Teste");
  await expect(g.getByRole("group", { name: "Contrato de administração" }).getByLabel("Assinado em")).toBeVisible();
  await g.getByRole("button", { name: "Continuar para documentos" }).click();
  await expect(g.getByRole("checkbox", { name: "Contrato de administração assinado" })).toBeChecked();
  await expect(g.getByRole("group", { name: /^(Inquilino|Garantia|Contrato$)/ })).toHaveCount(0);
  await g.getByRole("button", { name: "Continuar para certidões" }).click();
  await expect(g.getByText("Dona Teste").first()).toBeVisible();
  await g.getByRole("button", { name: "Continuar para conferir" }).click();
  await expect(g.getByText("administra, ainda sem inquilino")).toBeVisible();
  await expect(g.getByText("a combinar")).toBeVisible();
  await semRolagem(page);
  await g.getByRole("button", { name: "Salvar contrato" }).click();
  await expect(g.getByRole("button", { name: "Mudar a seleção" })).toBeVisible();
  await expect(g.getByText(/Vistoria de entrada|Entrega das chaves/)).toHaveCount(0);
  await expect(g.getByRole("tab", { name: /^(Faturas|Saída)$/ })).toHaveCount(0);
  await expect(g.getByRole("tab", { name: "Contas do imóvel" })).toBeVisible();

  await expect.poll(() => contratos(page, "Casa sem inquilino")).toMatchObject([{ modalidade: "sem_inquilino", inicio: "", fim: "" }]);
  await page.goto("/locacao");
  await expect(page.getByRole("button", { name: "Casa sem inquilino" })).toHaveCount(0);
  await abas.getByRole("tab", { name: /^Administração/ }).click();
  await expect(page.getByRole("row").filter({ hasText: "Casa sem inquilino" })).toContainText("Dona Teste");
  await semRolagem(page);
});

test("alugou: o mesmo cadastro passa para Locação, e só depois de salvo", async ({ page }) => {
  await comExemplos(page, "locacao", (d) => {
    d.contratos.push(vago(d));
  });
  await page.goto("/locacao?c=ct_vago");
  const g = page.getByRole("dialog");
  await expect(g.getByText(/^A Sarto administra e ainda não há inquilino/)).toBeVisible();
  await expect(g.getByText(/Renovar contrato|Próximo reajuste/)).toHaveCount(0);
  await semRolagem(page);
  await g.getByRole("button", { name: "Alugou: passar para Locação" }).click();
  await expect(g.getByText(/^Falta salvar para o imóvel ir para Locação/)).toBeVisible();
  await expect(g.getByLabel(/^Início/)).not.toHaveValue("");

  // desistir volta ao que estava
  await g.getByRole("button", { name: "Desistir" }).click();
  await expect(g.getByRole("button", { name: "Alugou: passar para Locação" })).toBeVisible();
  await g.getByRole("button", { name: "Alugou: passar para Locação" }).click();

  // sem inquilino não salva, e o imóvel segue em Administração
  await g.getByRole("button", { name: "Salvar contrato" }).click();
  await expect(g.getByRole("group", { name: "Inquilino", exact: true })).toBeVisible();
  expect(await contratos(page, "Casa vaga")).toMatchObject([{ modalidade: "sem_inquilino" }]);

  await g.getByRole("group", { name: "Inquilino", exact: true }).getByLabel(/^Nome/).first().fill("Lia Teste");
  await semRolagem(page);
  await g.getByRole("button", { name: "Salvar contrato" }).click();
  await expect(page.getByText(/^Contrato salvo: o imóvel está em Locação/)).toBeVisible();
  await expect(g.getByRole("heading", { name: "Quais documentos este contrato precisa?" })).toBeVisible();
  await expect
    .poll(() => contratos(page, "Casa vaga"))
    .toMatchObject([{ id: "ct_vago", modalidade: "administracao", dimob: true, aluguel: 1800, inquilino: { nome: "Lia Teste" } }]);

  await page.goto("/locacao");
  await expect(page.getByRole("row").filter({ hasText: "Casa vaga" })).toContainText("Lia Teste");
});

test("contrato que já tem inquilino não volta para Administração", async ({ page }) => {
  await comExemplos(page, "locacao");
  await page.goto("/locacao");
  await page.locator("tr.clica").first().getByRole("button").first().click();
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Dados do contrato" }).click();
  await expect(g.getByLabel("A Sarto", { exact: true }).locator("option")).toHaveText(["Escolha", "Administra (cobra e repassa)", "Só intermediou a locação"]);
});

test("funil: a locação de um imóvel em Administração assume o cadastro dele, sem duplicar", async ({ page }) => {
  const f = { por: "Igor", em: "2026-12-20T10:00:00.000Z" };
  await comExemplos(page, "locacao", (d) => {
    d.contratos.push(vago(d, { codigos: { agua: "123-4" } }));
    d.contratacoes = [
      {
        id: "ctl_vago",
        imovel: "Casa vaga",
        bairro: "Centro",
        codigo: "",
        proprietario: pessoa("Dona Teste"),
        inquilino: pessoa("Lia Teste"),
        aluguel: 2100,
        garantia: "Caução",
        coluna: "vistoria_assinatura",
        entrouEm: f.em,
        checklist: Object.fromEntries(ETAPAS_CONTRATO.flatMap((e) => e.itens.map((i) => [i.id, f]))),
        drive: "https://drive.google.com/drive/folders/teste",
        driveEm: f,
        pareceres: [{ ...f, por: "Gabi", aceita: true, obs: "" }],
        obs: "",
        criadoEm: "2026-12-20",
      },
    ];
    d.dossies.push({
      id: "ds_vago",
      titulo: "Locação: Lia Teste",
      origem: "locacao",
      origemId: "ctl_vago",
      partes: [],
      certidoes: [{ id: "ce_vago", parteId: "", tipo: "cndt", status: "dispensada" }],
      parecer: "",
      risco: "liberado",
      criadoEm: "2026-12-20",
    });
  });
  await page.goto("/locacao/contratacao?c=ctl_vago&aba=checklist");
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Checklist e documentos" }).click();
  await g.getByRole("button", { name: /^Ativar contrato/ }).click();
  await expect(page.getByText(/O imóvel saiu de Administração e está em Locação/)).toBeVisible();
  await expect
    .poll(() => contratos(page, "Casa vaga"))
    .toMatchObject([{ id: "ct_vago", codigo: "L900", modalidade: "administracao", aluguel: 2100, codigos: { agua: "123-4" }, inquilino: { nome: "Lia Teste" } }]);
});
