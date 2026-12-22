import { expect, type Page, test } from "@playwright/test";
import { competencia, diaNoMes, hoje, maisDias, maisMeses } from "../src/lib/datas";
import type { Contrato, Dados } from "../src/lib/tipos";
import { comExemplos } from "./apoio";

/** Linhas publicadas em documentação de boleto: não são contas de ninguém */
const BANCO = "23793.38128 60007.827136 95000.063305 9 75520000370000";
const CONSUMO = "846700000017 435900240209 024050002435 842210108119";

const comp = competencia(hoje());
const contrato = (d: Dados, id: string, p: Partial<Contrato>) =>
  d.contratos.push({
    ...d.contratos[0],
    id,
    codigo: id,
    imovel: `Imóvel ${id}`,
    inicio: maisMeses(hoje(), -8),
    fim: maisMeses(hoje(), 22),
    status: "ativo",
    encargosNoBoleto: false,
    condominio: 0,
    iptuMensal: 0,
    ...p,
  });

/** Só os contratos do teste: a tabela fica curta e os números, previsíveis */
const soCom = (page: Page, montar: (d: Dados) => void, perfil = "socios") =>
  comExemplos(page, perfil, (d) => {
    const modelo = d.contratos[0];
    d.contratos = [modelo];
    montar(d);
    d.contratos = d.contratos.slice(1);
    d.contasInquilino = d.contasInquilino.filter((c) => !c.contratoId.startsWith("ctr_"));
    d.contasPagar = [];
    d.cobrancas = d.cobrancas.filter((c) => !c.contratoId.startsWith("ctr_"));
    d.repasses = [];
  });
const celula = (page: Page, conta: string, imovel: string) => page.getByRole("button", { name: new RegExp(`^${conta} de .*, Imóvel ${imovel}:`) });
/** Um PDF mínimo com uma linha de texto */
const pdf = (texto: string) => {
  const corpo = `BT /F1 12 Tf 20 100 Td (${texto}) Tj ET`;
  return Buffer.from(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 900 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${corpo.length}>>stream\n${corpo}\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R/Size 6>>\n%%EOF`,
  );
};

test("registra a conta de luz pela linha digitável, com o código do imóvel", async ({ page }) => {
  await soCom(page, (d) => contrato(d, "A", {}));
  await page.goto("/locacao/encargos");
  await expect(celula(page, "Condomínio", "A")).toHaveText("Não tem");
  await celula(page, "Energia", "A").click();
  const g = page.getByRole("dialog");

  await g.getByLabel("Unidade consumidora na Equatorial").fill("10012345678");
  // número trocado não passa
  await g.getByLabel("Linha digitável ou código de barras").fill(CONSUMO.replace("1435", "1436").replace("017", "018"));
  await expect(g.getByText("Tem número trocado ou faltando")).toBeVisible();
  await expect(g.getByRole("button", { name: "Salvar conta" })).toBeDisabled();
  await g.getByLabel("Linha digitável ou código de barras").fill(CONSUMO);
  await expect(g.getByLabel("Valor", { exact: true })).toHaveValue(/143,59/);
  await expect(g.getByText("preencha a data")).toBeVisible();
  await g.getByLabel("Vencimento", { exact: true }).fill(maisDias(hoje(), 3));
  await expect(g.getByRole("link", { name: "2ª via: Equatorial" })).toHaveAttribute("href", /^https:\/\/goias\.equatorialenergia\.com\.br/);
  await g.getByRole("button", { name: "Salvar conta" }).click();

  await expect(celula(page, "Energia", "A")).toContainText("A vencer");
  await expect(celula(page, "Energia", "A")).toContainText(/R\$\s143,59/);
  // recarregou: continua lá, com o código no contrato
  await page.reload();
  await celula(page, "Energia", "A").click();
  await expect(g.getByLabel("Unidade consumidora na Equatorial")).toHaveValue("10012345678");
  await expect(g.getByLabel("Linha digitável ou código de barras")).toHaveValue(/84670000001-7/);
});

test("condomínio de verdade no boleto, no contas a pagar e no repasse", async ({ page }) => {
  await soCom(page, (d) => {
    contrato(d, "B", { encargos: "no_boleto", condominio: 400, iptuMensal: 50, aluguel: 2000 });
    d.cobrancas.push({ id: "cob_B", contratoId: "B", comp, vencimento: diaNoMes(comp, 28), aluguel: 2000, encargos: 450, extra: 0, extraMotivo: "", avisos: [] });
  });
  await page.goto("/locacao/encargos");
  await page.getByRole("tab", { name: /^A Sarto paga/ }).click();
  await page.getByRole("button", { name: "Registrar Condomínio, Imóvel B" }).click();
  const g = page.getByRole("dialog");
  await g.getByLabel("Nome da administradora").fill("Administradora Exemplo");
  await g.getByLabel("Valor", { exact: true }).fill("530");
  await g.getByLabel("Vencimento", { exact: true }).fill(maisDias(hoje(), 5));
  await g.getByLabel("Parte do proprietário").fill("80");
  await expect(g.getByRole("checkbox", { name: /Atualizar a cobrança.*R\$\s450,00 para R\$\s500,00/ })).toBeChecked();
  await expect(g.getByRole("checkbox", { name: /Lançar em contas a pagar: R\$\s530,00/ })).toBeChecked();
  await g.getByRole("button", { name: "Salvar conta" }).click();
  await expect(page.getByText("em contas a pagar", { exact: true })).toBeVisible();

  // a cobrança leva o valor real e a baixa já desconta a parte do proprietário
  await page.goto("/locacao/cobrancas");
  await expect(page.getByRole("cell", { name: /R\$\s2\.500,00/ }).first()).toBeVisible();
  await page.getByRole("button", { name: "Dar baixa" }).click();
  await expect(g.getByLabel("Valor", { exact: true })).toHaveValue(/80/);
  await expect(g.getByLabel("Motivo")).toHaveValue(/parte do proprietário/);

  // em Encargos, enquanto o financeiro não paga, a data de pagamento não se digita
  await page.goto("/locacao/encargos");
  await celula(page, "Condomínio", "B").click();
  await expect(g.getByText("está em contas a pagar")).toBeVisible();
  await expect(g.getByLabel("Pago em")).toHaveCount(0);

  // paga no financeiro, fica paga em Encargos
  await page.goto("/financeiro");
  const linha = page.getByRole("row").filter({ hasText: "Administradora Exemplo" });
  await expect(linha).toBeVisible();
  if (await linha.getByRole("button", { name: "Aprovar" }).count()) await linha.getByRole("button", { name: "Aprovar" }).click();
  await linha.getByRole("button", { name: "Marcar paga" }).click();
  await g.getByRole("button", { name: "Confirmar pagamento" }).click();
  await page.goto("/locacao/encargos");
  await expect(celula(page, "Condomínio", "B")).toContainText("Paga");
});

test("conta em atraso diz qual garantia acionar e sai do atraso quando é paga", async ({ page }) => {
  await soCom(page, (d) => {
    contrato(d, "C", { garantiaTipo: "seguro_fianca", garantiaEmpresa: "Seguradora Exemplo" });
    contrato(d, "D", { garantiaTipo: "caucao" });
    const mes = competencia(maisDias(hoje(), -40));
    d.contasInquilino.push({ id: `C-${mes}`, contratoId: "C", comp: mes, itens: {}, detalhes: { agua: { valor: 90, vencimento: maisDias(hoje(), -40) } } });
  });
  await page.goto("/locacao/encargos");
  await page.getByRole("tab", { name: /^Em atraso/ }).click();
  await expect(page.getByText("Hora de acionar a seguradora (Seguradora Exemplo): 40 dias de atraso.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Cobrar comprovantes de Imóvel C no WhatsApp" })).toHaveAttribute("href", /wa\.me|whatsapp/);
  // filtro por garantia
  await page.getByLabel("Garantia").selectOption("caucao");
  await expect(page.getByText("Nenhuma conta com esta garantia.")).toBeVisible();
  await page.getByLabel("Garantia").selectOption("");
  await page.getByRole("button", { name: /^Abrir Água/ }).click();
  await page.getByRole("dialog").getByLabel("Pago em").fill(hoje());
  await page.getByRole("dialog").getByRole("button", { name: "Salvar conta" }).click();
  await expect(page.getByText("Nenhuma conta em atraso.")).toBeVisible();
});

test("o PDF anexado preenche valor e vencimento", async ({ page }) => {
  await soCom(page, (d) => contrato(d, "E", { condominio: 300 }));
  await page.goto("/locacao/encargos");
  await celula(page, "Condomínio", "E").click();
  const g = page.getByRole("dialog");
  await g.getByLabel("Anexar Conta ou boleto").setInputFiles({ name: "boleto.pdf", mimeType: "application/pdf", buffer: pdf(`Beneficiario Exemplo ${BANCO}`) });
  // o leitor de PDF só baixa na primeira leitura
  await expect(g.getByText("Preenchido pelo PDF. Confira com a conta antes de salvar.")).toBeVisible({ timeout: 20000 });
  await expect(g.getByLabel("Valor", { exact: true })).toHaveValue(/3\.700,00/);
  await expect(g.getByLabel("Linha digitável ou código de barras")).toHaveValue(BANCO);
  await g.getByRole("button", { name: "Salvar conta" }).click();
  await expect(celula(page, "Condomínio", "E")).toContainText(/R\$\s3\.700,00/);
});

test("a tela fechou antes de salvar: o que foi digitado volta", async ({ page }) => {
  await soCom(page, (d) => contrato(d, "F", {}));
  await page.goto("/locacao/encargos");
  await celula(page, "Água", "F").click();
  const g = page.getByRole("dialog");
  await g.getByLabel("Valor", { exact: true }).fill("77,5");
  await page.reload();
  await celula(page, "Água", "F").click();
  await g.getByRole("button", { name: "Recuperar" }).click();
  await expect(g.getByLabel("Valor", { exact: true })).toHaveValue(/77,5/);
  await g.getByRole("button", { name: "Salvar conta" }).click();
  await celula(page, "Água", "F").click();
  await expect(g.getByRole("button", { name: "Recuperar" })).toHaveCount(0);
});

test("dentro do contrato: abre a conta por cima e o código não se perde ao salvar o contrato", async ({ page }) => {
  await soCom(page, (d) => contrato(d, "G", {}), "locacao");
  await page.goto("/locacao?c=G&aba=contas");
  const fora = page.getByRole("dialog", { name: /Imóvel G/ });
  // no celular a aba aberta pelo link aparece, sem precisar rolar a lista
  await expect(fora.getByRole("tab", { name: "Contas do imóvel" })).toBeInViewport({ ratio: 0.9 });
  await celula(page, "Água", "G").first().click();
  const dentro = page.getByRole("dialog", { name: /^Água de/ });
  await dentro.getByLabel("Nº da conta na Saneago").fill("555-1");
  await dentro.getByLabel("Valor", { exact: true }).fill("60");
  await dentro.getByRole("button", { name: "Salvar conta" }).click();
  await expect(dentro).toHaveCount(0);
  await expect(celula(page, "Água", "G").first()).toContainText(/R\$\s60,00/);
  await fora.getByRole("tab", { name: "Dados do contrato" }).click();
  await expect(fora.getByLabel("Nº da conta na Saneago")).toHaveValue("555-1");
});

test("extrato do proprietário: as linhas fecham com o líquido e o consumo do inquilino não aparece", async ({ page }) => {
  await soCom(page, (d) => {
    contrato(d, "H", { encargos: "inclusos", condominio: 400, iptuMensal: 50, aluguel: 2000 });
    d.repasses.push({
      id: "rep_H",
      contratoId: "H",
      comp,
      bruto: 2000,
      tipoTaxa: "adm",
      taxaPct: 10,
      taxa: 200,
      encargos: 580,
      descontos: 0,
      descontoMotivo: "",
      liquido: 1220,
      previsto: hoje(),
      status: "calculado",
    });
    d.contasInquilino.push({
      id: `H-${comp}`,
      contratoId: "H",
      comp,
      itens: {},
      detalhes: { condominio: { valor: 530, vencimento: hoje(), pagoEm: hoje() }, agua: { valor: 77, vencimento: hoje(), pagoEm: hoje() } },
    });
  });
  await page.goto("/imprimir?tipo=extrato&id=rep_H");
  await expect(page.getByRole("row", { name: /Condomínio e IPTU \(inclusos no aluguel\).*580,00/ })).toBeVisible();
  await expect(page.getByText(/1\.220,00/).first()).toBeVisible();
  await expect(page.getByRole("row", { name: /^Condomínio Paga em .*530,00/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /^Água Paga em/ })).not.toContainText("77,00");
});
