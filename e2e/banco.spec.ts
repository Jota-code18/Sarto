import { type Browser, expect, type Page, test } from "@playwright/test";

/** O painel com o banco da Sarto ligado (Supabase simulado em e2e/apify-simulada.mjs) */
const BANCO = "http://localhost:3458";

async function entrar(page: Page) {
  await page.goto(`${BANCO}/entrar`);
  await page.getByLabel("Senha do painel").fill("senha-de-teste");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(`${BANCO}/`);
}
async function outraPessoa(browser: Browser) {
  const p = await (await browser.newContext()).newPage();
  await entrar(p);
  return p;
}
const lerBanco = async (page: Page) => JSON.stringify(await (await page.request.get(`${BANCO}/api/dados`)).json());

test.describe("banco da Sarto", () => {
  // o banco simulado é um só: uma rodada basta
  test.beforeEach(() => test.skip(test.info().project.name !== "computador", "uma rodada basta"));

  test("o que a varredura traz vai para o banco, e outra pessoa vê a mesma lista", async ({ page, browser }) => {
    test.setTimeout(90_000);
    await entrar(page);
    // o coletor simulado é de todos os testes e outro pode zerá-lo: tenta de novo até a leitura chegar ao banco
    await expect(async () => {
      await page.goto(`${BANCO}/varredura`);
      const caixa = page.getByRole("region", { name: "Varrer os portais" });
      await caixa.getByLabel("Tamanho por portal").selectOption({ label: "Os 500 mais novos" });
      const varrer = caixa.getByRole("button", { name: "Varrer agora" });
      if (await varrer.isEnabled({ timeout: 5_000 }).catch(() => false)) await varrer.click();
      await expect.poll(() => lerBanco(page), { timeout: 15_000 }).toContain("Sobrado de teste no Anavile");
    }).toPass({ timeout: 75_000 });

    const p2 = await outraPessoa(browser);
    await p2.goto(`${BANCO}/varredura`);
    await expect(p2.getByRole("button", { name: "Sobrado de teste no Anavile" })).toBeVisible({ timeout: 20_000 });
  });

  test("mudança que não subiu antes de a aba fechar sobe na próxima abertura", async ({ page }) => {
    await entrar(page);
    await page.goto(`${BANCO}/locacao/funil`);
    // a internet cai bem na hora de gravar
    await page.route("**/api/dados", (r) => (r.request().method() === "POST" ? r.abort() : r.fallback()));
    await page.getByRole("button", { name: "Novo imóvel" }).click();
    await page
      .getByRole("dialog")
      .getByRole("textbox", { name: /^Imóvel/ })
      .fill("Casa da aba que fechou");
    await page.getByRole("dialog").getByRole("button", { name: "Salvar", exact: true }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem("sarto-fila") ?? "")).toContain("Casa da aba que fechou");
    expect(await lerBanco(page)).not.toContain("Casa da aba que fechou");

    await page.unroute("**/api/dados");
    await page.reload();
    await expect.poll(() => lerBanco(page)).toContain("Casa da aba que fechou");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("sarto-fila"))).toBeNull();
  });

  test("o que uma pessoa cadastra, a outra vê; lead fica no aparelho", async ({ page, browser }) => {
    await entrar(page);
    await page.goto(`${BANCO}/locacao/funil`);
    await page.getByRole("button", { name: "Novo imóvel" }).click();
    await page
      .getByRole("dialog")
      .getByRole("textbox", { name: /^Imóvel/ })
      .fill("Casa no banco de teste");
    await page.getByRole("dialog").getByRole("button", { name: "Salvar", exact: true }).click();
    await page.goto(`${BANCO}/leads`);
    await page
      .getByRole("button", { name: /Novo lead/ })
      .first()
      .click();
    const g = page.getByRole("dialog");
    await g.getByLabel(/^Nome/).fill("Lead só do aparelho");
    await g.getByLabel(/^WhatsApp/).fill("62999990000");
    await g.getByLabel(/^De onde veio/).selectOption({ index: 1 });
    await g.getByRole("button", { name: "Salvar lead" }).click();
    await page.goto(`${BANCO}/config`);
    await page.getByLabel(/^Multa por atraso/).fill("7");
    await page.getByRole("button", { name: "Salvar regras" }).click();
    await expect.poll(() => lerBanco(page)).toContain("mudou as regras");
    const noBanco = await lerBanco(page);
    expect(noBanco).toContain("Casa no banco de teste");
    expect(noBanco).not.toContain("Lead só do aparelho");

    const p2 = await outraPessoa(browser);
    await p2.goto(`${BANCO}/locacao/funil`);
    await expect(p2.getByText("Casa no banco de teste")).toBeVisible();
    await p2.goto(`${BANCO}/config`);
    await expect(p2.getByRole("heading", { name: "Dados no banco da Sarto" })).toBeVisible();
    await expect(p2.getByLabel(/^Multa por atraso/)).toHaveValue("7");
    await expect(p2.getByText("mudou as regras").first()).toBeVisible();
    await p2.goto(`${BANCO}/leads`);
    await expect(p2.getByText("Lead só do aparelho")).toHaveCount(0);

    // a partir daqui a outra pessoa lê só o que mudou: o que é novo aparece, o que foi apagado some
    await page.goto(`${BANCO}/locacao/funil`);
    await page.getByRole("button", { name: "Novo imóvel" }).click();
    await page
      .getByRole("dialog")
      .getByRole("textbox", { name: /^Imóvel/ })
      .fill("Segunda casa no banco");
    await page.getByRole("dialog").getByRole("button", { name: "Salvar", exact: true }).click();
    await expect.poll(() => lerBanco(page)).toContain("Segunda casa no banco");
    await p2.goto(`${BANCO}/locacao/funil`);
    await expect(p2.getByText("Segunda casa no banco")).toBeVisible();

    // apagar num lugar apaga no outro
    await page.goto(`${BANCO}/locacao/funil`);
    await page.getByRole("button", { name: /Casa no banco de teste/ }).click();
    await page.getByRole("button", { name: "Excluir" }).click();
    await page.getByRole("button", { name: "Tirar da captação" }).click();
    await expect.poll(() => lerBanco(page)).not.toContain("Casa no banco de teste");
    const [leitura] = await Promise.all([p2.waitForResponse((r) => r.url().includes("/api/dados") && r.request().method() === "GET"), p2.reload()]);
    expect(leitura.url()).toContain("/api/dados?desde=");
    const parcial = await leitura.json();
    expect(parcial.parcial).toBe(true);
    await expect(p2.getByText("Casa no banco de teste")).toHaveCount(0);
    await expect(p2.getByText("Segunda casa no banco")).toBeVisible();
  });

  test("a rota confere quem pede e o que chega", async ({ page, request }) => {
    expect((await request.get(`${BANCO}/api/dados`)).status()).toBe(401);
    await entrar(page);
    const r = page.request;
    const daqui = { headers: { origin: BANCO } };
    const lead = { ops: [{ colecao: "leads", op: "salvar", id: "l1", dados: { id: "l1" } }] };
    expect((await r.post(`${BANCO}/api/dados`, { ...daqui, data: lead })).status()).toBe(400);
    const ok = { ops: [{ colecao: "funil", op: "salvar", id: "f9", dados: { id: "f9" } }] };
    expect((await r.post(`${BANCO}/api/dados`, { headers: { origin: "https://outro.com" }, data: ok })).status()).toBe(403);
    expect((await r.post(`${BANCO}/api/dados`, { ...daqui, data: ok })).status()).toBe(200);
    // a resposta não leva a chave nem o endereço do banco
    expect(await lerBanco(page)).not.toMatch(/chave-do-banco|3991/);
  });

  test("arquivo vai para o bucket conferido pelo conteúdo e volta como download", async ({ page }) => {
    await entrar(page);
    const r = page.request;
    const pdf = Buffer.from("%PDF-1.4\n% certidão de teste\n");
    const envio = await r.post(`${BANCO}/api/arquivos`, {
      headers: { origin: BANCO },
      multipart: { pasta: "cert", arquivo: { name: "c.pdf", mimeType: "application/pdf", buffer: pdf } },
    });
    expect(envio.status()).toBe(200);
    const { chave } = await envio.json();
    expect(chave).toMatch(/^nuvem:dossies\/[a-z0-9]{14}\.pdf$/);
    const volta = await r.get(`${BANCO}/api/arquivos?k=${encodeURIComponent(chave)}`);
    expect(volta.headers()["content-type"]).toBe("application/pdf");
    expect(volta.headers()["content-disposition"]).toMatch(/^attachment/);
    expect(volta.headers()["x-content-type-options"]).toBe("nosniff");
    expect(Buffer.from(await volta.body()).equals(pdf)).toBe(true);
    // página com script disfarçada de PDF não entra; caminho inventado não sai
    const falso = await r.post(`${BANCO}/api/arquivos`, {
      headers: { origin: BANCO },
      multipart: { pasta: "cert", arquivo: { name: "c.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html><script>alert(1)</script>") } },
    });
    expect(falso.status()).toBe(415);
    expect((await r.get(`${BANCO}/api/arquivos?k=${encodeURIComponent("nuvem:../../segredo.pdf")}`)).status()).toBe(400);
    expect((await r.delete(`${BANCO}/api/arquivos?k=${encodeURIComponent(chave)}`, { headers: { origin: BANCO } })).status()).toBe(200);
    expect((await r.get(`${BANCO}/api/arquivos?k=${encodeURIComponent(chave)}`)).status()).toBe(404);
  });

  test("PDF de 14 MB anexado na tela vai direto ao bucket e volta inteiro", async ({ page }) => {
    await entrar(page);
    await page.goto(`${BANCO}/financeiro`);
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    const g = page.getByRole("dialog");
    const pdf = Buffer.alloc(14 * 1024 * 1024, "contrato escaneado ");
    pdf.write("%PDF-1.4\n");
    const conferencia = page.waitForResponse((x) => x.url().endsWith("/api/arquivos/direto") && x.request().method() === "PATCH");
    await g.getByLabel("Anexar Boleto ou nota fiscal").setInputFiles({ name: "grande.pdf", mimeType: "application/pdf", buffer: pdf });
    await expect(g.getByRole("button", { name: "grande.pdf" })).toBeVisible({ timeout: 20_000 });
    const { chave } = await (await conferencia).json();
    expect(chave).toMatch(/^nuvem:contasPagar\/[a-z0-9]{14}\.pdf$/);
    const volta = await page.request.get(`${BANCO}/api/arquivos?k=${encodeURIComponent(chave)}`);
    expect(volta.headers()["content-type"]).toBe("application/pdf");
    expect(Buffer.from(await volta.body()).equals(pdf)).toBe(true);
    // acima do limite: avisa e não anexa
    await g
      .getByLabel("Anexar Boleto ou nota fiscal")
      .setInputFiles({ name: "enorme.pdf", mimeType: "application/pdf", buffer: Buffer.concat([pdf, Buffer.alloc(2 * 1024 * 1024)]) });
    await expect(page.getByText(/Arquivo acima de 15 MB/)).toBeVisible();
    await expect(g.getByRole("button", { name: "enorme.pdf" })).toHaveCount(0);
  });
});
