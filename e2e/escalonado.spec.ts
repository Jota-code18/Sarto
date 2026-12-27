import { expect, type Locator, type Page, test } from "@playwright/test";
import { br, hoje, maisMeses } from "../src/lib/datas";
import type { Contrato, Dados } from "../src/lib/tipos";
import { comExemplos } from "./apoio";

const inicio = maisMeses(hoje(), -14);
const contrato = (d: Dados, p: Partial<Contrato>) => {
  d.contratos = [
    { ...d.contratos[0], id: "esc", codigo: "ESC", imovel: "Casa escalonada", inicio, fim: maisMeses(inicio, 36), status: "ativo", modalidade: undefined, aluguel: 2000, ...p },
  ];
};
const semRolagemLateral = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
const escolher = (g: Locator) => g.getByRole("radio", { name: "Escalonado (mais de um valor)" }).check();

test("contrato: mais de um valor de aluguel ao lado do campo Aluguel", async ({ page }) => {
  await comExemplos(page, "socios", (d) => contrato(d, {}));
  await page.goto("/locacao");
  await page.getByRole("button", { name: "Casa escalonada" }).click();
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Dados do contrato" }).click();
  await expect(g.getByRole("radio", { name: "Um valor só" })).toBeChecked();
  await escolher(g);

  // sem o valor, a cobrança não sairia: não deixa salvar
  const salvar = g.getByRole("button", { name: "Salvar contrato" });
  await expect(g.getByText("Falta: valor do aluguel a partir do nº 13.")).toBeVisible();
  await salvar.click();
  await expect(page.getByText(/^Falta: /).last()).toBeVisible();
  await expect(g).toBeVisible();
  await g.getByLabel("2º valor do aluguel", { exact: true }).fill("2300");
  await expect(g.getByText(`Vale de ${br(maisMeses(inicio, 12))} em diante`)).toBeVisible();
  await g.getByRole("button", { name: "Outro valor" }).click();
  await expect(g.getByLabel("3º valor do aluguel", { exact: true })).toBeFocused();
  await g.getByLabel("3º valor do aluguel", { exact: true }).fill("2600");
  await expect(g.getByLabel("3º valor: do aluguel nº")).toHaveValue("25");
  await expect(g.getByRole("listitem").filter({ hasText: /^Aluguéis nº 1 a 12/ })).toContainText("2.000,00");
  await expect(g.getByRole("listitem").filter({ hasText: /^Aluguéis nº 13 a 24/ })).toContainText("2.300,00");
  await expect(g.getByRole("listitem").filter({ hasText: /^Aluguéis nº 25 a 36/ })).toContainText("2.600,00");

  // nº repetido e nº depois do fim
  await g.getByLabel("3º valor: do aluguel nº").fill("13");
  await expect(g.getByText("Falta: um valor só a partir do aluguel nº 13.")).toBeVisible();
  await salvar.click();
  await expect(g).toBeVisible();
  await g.getByLabel("3º valor: do aluguel nº").fill("40");
  await expect(g.getByText("O contrato tem 36 aluguéis: este valor não chega a valer.")).toBeVisible();
  await g.getByLabel("3º valor: do aluguel nº").fill("25");

  // trocar para um valor só e voltar não perde o que foi digitado
  await g.getByRole("radio", { name: "Um valor só" }).check();
  await expect(g.getByLabel("2º valor do aluguel", { exact: true })).toHaveCount(0);
  await escolher(g);
  await expect(g.getByLabel("2º valor do aluguel", { exact: true })).toHaveValue(/2\.300,00/);
  await semRolagemLateral(page);
  await salvar.click();

  // a lista mostra o valor que vale hoje (o contrato está no 15º mês), e a visão geral, a próxima mudança
  const linha = page.getByRole("row").filter({ hasText: "Casa escalonada" });
  await expect(linha).toContainText("2.300,00");
  await expect(linha).toContainText("escalonado");
  await page.getByRole("button", { name: "Casa escalonada" }).click();
  await expect(g.getByText(/2\.300,00 \(escalonado: R\$\s2\.600,00 a partir de/)).toContainText(br(maisMeses(inicio, 24)));
});

test("funil: o card leva os valores do aluguel e o prazo da administração para o contrato", async ({ page }) => {
  await comExemplos(page, "socios", (d) => {
    const c = d.contratacoes[0];
    d.contratacoes = [{ ...c, id: "ctl_esc", operacao: "nova", imovel: "Casa do funil", aluguel: 1800, ficha: { inicio: hoje(), meses: 30, pagamento: "vencido" } }];
  });
  await page.goto("/locacao/contratacao?c=ctl_esc");
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Dados", exact: true }).click();
  await escolher(g);
  await g.getByLabel("2º valor do aluguel", { exact: true }).fill("2100");
  await expect(g.getByRole("listitem").filter({ hasText: /^Aluguéis nº 13 a 30/ })).toContainText("2.100,00");
  await g.getByLabel("Prazo da administração").selectOption({ label: "Indeterminado" });
  // aditivo não abre contrato: não pergunta nada disso
  await g.getByRole("combobox", { name: /^Tipo de operação/ }).selectOption({ label: "Aditivo" });
  await expect(g.getByRole("radio", { name: "Um valor só" })).toHaveCount(0);
  await expect(g.getByLabel("Prazo da administração")).toHaveCount(0);
  await g.getByRole("combobox", { name: /^Tipo de operação/ }).selectOption({ label: "Nova locação" });
  await expect(g.getByLabel("2º valor do aluguel", { exact: true })).toHaveValue(/2\.100,00/);
  await semRolagemLateral(page);
});

test("administração com prazo indeterminado: some a vigência e a visão geral diz que não tem fim", async ({ page }) => {
  await comExemplos(page, "socios", (d) => contrato(d, { adm: { inicio: "2026-03-01", meses: 12, renovaAuto: false } }));
  await page.goto("/locacao");
  await page.getByRole("button", { name: "Casa escalonada" }).click();
  const g = page.getByRole("dialog");
  await expect(g.getByText("vence em 01/03/2027")).toBeVisible();
  await g.getByRole("tab", { name: "Dados do contrato" }).click();
  await expect(g.getByLabel("Vigência (meses)")).toHaveValue("12");
  await g.getByLabel("Prazo", { exact: true }).selectOption({ label: "Indeterminado" });
  await expect(g.getByLabel("Vigência (meses)")).toHaveCount(0);
  await expect(g.getByLabel("Renova sozinho no fim")).toHaveCount(0);
  await expect(g.getByLabel("Aviso para encerrar (dias)")).toBeVisible();
  await g.getByRole("button", { name: "Salvar contrato" }).click();
  await page.getByRole("button", { name: "Casa escalonada" }).click();
  await expect(g.getByText("prazo indeterminado, desde 01/03/2026")).toBeVisible();
});
