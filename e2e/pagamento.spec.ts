import { expect, type Page, test } from "@playwright/test";
import { ETAPAS_CONTRATO } from "../src/lib/contratacao";
import { competencia, diaNoMes, hoje } from "../src/lib/datas";
import type { Contrato } from "../src/lib/tipos";
import { comExemplos } from "./apoio";

// CPF de exemplo, com dígito certo e sem dono
const CPF = "529.982.247-25";
const semRolagem = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test("contrato: a conta no banco entra ao lado do Pix antigo e passa a receber o repasse", async ({ page }) => {
  await comExemplos(page, "socios", (d) => {
    const base = { ...d.contratos[0], id: "pg1", codigo: "PG1", imovel: "Casa da conta", status: "ativo", coproprietarios: undefined } as Contrato;
    d.contratos = [{ ...base, proprietario: { nome: "Dono da Conta", doc: CPF, tel: "", email: "", pix: "dono@exemplo.com" } }];
    d.repasses = [
      {
        id: "rep_pg1",
        contratoId: "pg1",
        comp: competencia(hoje()),
        bruto: 2000,
        taxa: 200,
        taxaPct: 10,
        descontos: 0,
        descontoMotivo: "",
        liquido: 1800,
        previsto: diaNoMes(competencia(hoje()), 28),
        status: "aprovado",
        aprovado: { em: new Date().toISOString(), por: "Sócio" },
      },
    ];
  });
  await page.goto("/locacao?c=pg1");
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Dados do contrato" }).click();
  await g.getByLabel("Inscrição municipal").fill("000.111.0222.000");

  const contas = g.getByRole("region", { name: "Dados para pagamento" });
  // o Pix que já estava no contrato continua valendo, com o tipo reconhecido
  await expect(contas.getByLabel(/^Tipo de chave Pix/)).toHaveValue("email");
  await expect(contas.getByLabel(/^Chave Pix/)).toHaveValue("dono@exemplo.com");

  await contas.getByRole("button", { name: "Outra conta" }).click();
  const nova = contas.getByRole("listitem", { name: "Conta 2" });
  await expect(nova.getByLabel("Tipo de conta")).toBeFocused();
  await expect(nova.getByLabel("Operação")).toHaveCount(0);
  await nova.getByLabel(/^Banco/).selectOption("104");
  await nova.getByLabel(/^Agência/).fill("1234-5");
  await nova.getByLabel(/^Número da conta/).fill("98.765-4");
  await expect(nova.getByLabel("Dígito da agência")).toHaveValue("5");
  await nova.getByLabel(/^Chave Pix/).fill(CPF);
  await nova.getByLabel("Observação").fill("Conta conjunta");
  await expect(nova.getByLabel(/^Tipo de chave Pix/)).toHaveValue("cpf");
  await expect(nova.getByLabel("Dígito da conta")).toHaveValue("4");
  // a Caixa pede a operação, e o contrato não salva com a conta pela metade
  await expect(nova.getByText("Falta: operação.")).toBeVisible();
  await expect(nova.getByRole("button", { name: "Usar a conta 2 no repasse" })).toHaveCount(0);
  await nova.getByLabel(/^Operação/).fill("001");
  await expect(nova.getByText(/^Falta:/)).toHaveCount(0);
  await semRolagem(page);

  // a chave trocada por engano aparece na hora
  await nova.getByLabel(/^Chave Pix/).fill("529.982.247-26");
  await expect(nova.getByText("A chave não é CPF. Confira a chave ou mude o tipo.")).toBeVisible();
  await nova.getByLabel(/^Chave Pix/).fill("");
  await nova.getByLabel(/^Tipo de chave Pix/).selectOption("");

  await nova.getByRole("button", { name: "Usar a conta 2 no repasse" }).click();
  await expect(contas.getByRole("listitem", { name: "Conta 1" })).toContainText("Recebe o repasse");
  await expect(contas.getByRole("listitem", { name: "Conta 1" }).getByLabel(/^Banco/)).toHaveValue("104");
  await g.getByRole("button", { name: "Salvar contrato" }).click();

  await page.goto("/locacao?c=pg1");
  await expect(g.getByText(/104 - Caixa Econômica Federal, agência 1234-5, conta corrente 98765-4, operação 001; Pix dono@exemplo\.com/)).toBeVisible();
  await g.getByRole("tab", { name: "Dados do contrato" }).click();
  await expect(g.getByLabel("Inscrição municipal")).toHaveValue("000.111.0222.000");

  // sem Pix na conta que recebe, o repasse copia os dados da transferência
  await page.goto("/locacao/cobrancas?aba=repasses");
  await expect(page.getByRole("row").filter({ hasText: "Dono da Conta" }).getByRole("button", { name: "Copiar conta" })).toBeVisible();
  await semRolagem(page);
});

test("funil: inscrição municipal e dados para pagamento ficam no card e seguem para o contrato", async ({ page }) => {
  const f = { por: "Igor", em: "2026-12-20T10:00:00.000Z" };
  await comExemplos(page, "locacao", (d) => {
    d.contratacoes = [
      {
        id: "ctl_pg",
        imovel: "Casa do funil",
        bairro: "Centro",
        codigo: "",
        proprietario: { nome: "Dono do Funil", doc: "", tel: "", email: "" },
        inquilino: { nome: "Inquilino do Funil", doc: "", tel: "", email: "" },
        aluguel: 2000,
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
      id: "ds_pg",
      titulo: "Locação: Inquilino do Funil",
      origem: "locacao",
      origemId: "ctl_pg",
      partes: [],
      certidoes: [{ id: "ce_pg", parteId: "", tipo: "cndt", status: "dispensada" }],
      parecer: "",
      risco: "liberado",
      criadoEm: "2026-12-20",
    });
  });
  await page.goto("/locacao/contratacao?c=ctl_pg");
  const g = page.getByRole("dialog");
  await g.getByRole("tab", { name: "Dados", exact: true }).click();
  await g.getByLabel("Inscrição municipal").fill("000.333.0444.000");
  const contas = g.getByRole("region", { name: "Dados para pagamento" });
  await contas.getByRole("button", { name: "Conta ou chave Pix" }).click();
  await contas.getByLabel(/^Tipo de chave Pix/).selectOption("telefone");
  await contas.getByLabel(/^Chave Pix/).fill("62999990000");
  await expect(contas.getByLabel(/^Chave Pix/)).toHaveValue("(62) 99999-0000");
  await expect(contas.getByText("Recebe o repasse")).toBeVisible();
  await semRolagem(page);
  await g.getByRole("button", { name: "Salvar", exact: true }).click();

  await page.goto("/locacao/contratacao?c=ctl_pg&aba=dados");
  await expect(contas.getByLabel(/^Chave Pix/)).toHaveValue("(62) 99999-0000");
  await g.getByRole("tab", { name: "Checklist e documentos" }).click();
  await g.getByRole("button", { name: /^Ativar contrato/ }).click();
  await expect(page.getByText(/^Contrato ativo em Contratos/)).toBeVisible();
  await page.goto("/locacao?busca=Casa do funil");
  await page
    .getByRole("button", { name: /Casa do funil/ })
    .first()
    .click();
  await g.getByRole("tab", { name: "Dados do contrato" }).click();
  await expect(g.getByLabel("Inscrição municipal")).toHaveValue("000.333.0444.000");
  await expect(contas.getByLabel(/^Chave Pix/)).toHaveValue("(62) 99999-0000");
});
