import { expect, type Page, test } from "@playwright/test";

/** Login por pessoa (issue #61). O banco simulado deste teste é só dele (/contas) e começa vazio. */
const PAINEL = "http://localhost:3459";
const SIMULADOR = "http://localhost:3991/contas";
const INICIAL = "senha inicial de teste";
const SOCIA = { nome: "Sócia de teste", email: "socia@example.com", nova: "lua cheia no cerrado" };
const LOCACAO = { nome: "Locação de teste", email: "locacao@example.com", nova: "chuva de outubro forte" };

async function entrar(page: Page, email: string, senha: string) {
  await page.goto(`${PAINEL}/entrar`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
}
async function primeiroAcesso(page: Page, nova: string) {
  await expect(page.getByRole("heading", { name: "Crie a sua senha" })).toBeVisible();
  await page.getByLabel(/^Senha inicial/).fill(INICIAL);
  await page.getByLabel(/^Senha nova/).fill(nova);
  await page.getByLabel("Repita a senha nova").fill(nova);
  await page.getByRole("button", { name: "Trocar senha" }).click();
  await expect(page.getByRole("heading", { name: "Crie a sua senha" })).toHaveCount(0);
}
// a mensagem de erro do formulário (o Next tem outro role=alert, vazio, para anunciar a troca de página)
const erro = (page: Page) => page.locator("p[role=alert]");
const sessoesAbertas = async (page: Page, email: string) => (await (await page.request.get(`${SIMULADOR}/sessoes?email=${email}`)).json()).abertas;

test.describe("login por pessoa", () => {
  // um fluxo longo (cerca de 30 s aqui, mais no CI); repetir não adianta: as contas já existiriam
  test.describe.configure({ timeout: 120_000, retries: 0 });
  // as contas criadas aqui ligam o login deste painel: uma rodada só
  test.beforeEach(() => test.skip(test.info().project.name !== "computador", "o banco simulado é um só"));

  test("cria as contas, entra, troca a senha e respeita o perfil", async ({ page, browser }) => {
    await test.step("sem ninguém cadastrado, o painel abre e cria todas as contas de uma vez", async () => {
      await page.goto(`${PAINEL}/usuarios`);
      await expect(page.getByRole("heading", { name: "Criar as contas da equipe" })).toBeVisible();
      await page.getByLabel("Nome").nth(0).fill(SOCIA.nome);
      await page.getByLabel("E-mail").nth(0).fill(SOCIA.email);
      await page.getByRole("button", { name: "Mais uma pessoa" }).click();
      await page.getByLabel("Nome").nth(1).fill(LOCACAO.nome);
      await page.getByLabel("E-mail").nth(1).fill(LOCACAO.email);
      await page.getByLabel("Perfil").nth(1).selectOption({ label: "Locação e ADM" });
      await page.getByLabel("Senha inicial de todos").fill("curta");
      await page.getByRole("button", { name: "Criar 2 contas" }).click();
      await expect(erro(page)).toContainText("10");
      await page.getByLabel("Senha inicial de todos").fill(INICIAL);
      await page.getByRole("button", { name: "Criar 2 contas" }).click();
      await expect(page.getByRole("heading", { name: "Contas criadas" })).toBeVisible();
    });

    await test.step("com contas, ninguém entra sem login", async () => {
      // o proxy guarda por até 10 s que não havia ninguém cadastrado
      await expect.poll(async () => (await page.request.get(`${PAINEL}/api/coleta`, { maxRedirects: 0 })).status(), { timeout: 20_000 }).toBe(401);
      expect((await page.request.get(`${PAINEL}/api/conta/usuarios`)).status()).toBe(401);
      await page.goto(`${PAINEL}/leads`);
      await expect(page).toHaveURL(`${PAINEL}/entrar`);
    });

    await test.step("senha errada não diz se o e-mail existe", async () => {
      await entrar(page, SOCIA.email, "senha errada de propósito");
      await expect(erro(page)).toHaveText("E-mail ou senha incorretos.");
      await entrar(page, "ninguem@example.com", INICIAL);
      await expect(erro(page)).toHaveText("E-mail ou senha incorretos.");
    });

    await test.step("no primeiro acesso, nada abre antes de trocar a senha inicial", async () => {
      await entrar(page, SOCIA.email, INICIAL);
      await expect(page.getByRole("heading", { name: "Crie a sua senha" })).toBeVisible();
      expect((await page.request.get(`${PAINEL}/api/conta/usuarios`)).status()).toBe(403);
      await primeiroAcesso(page, SOCIA.nova);
      await expect(page.getByText(SOCIA.nome, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      expect((await page.request.get(`${PAINEL}/api/conta/usuarios`)).status()).toBe(200);
    });

    await test.step("trocar a senha nas configurações derruba as outras sessões", async () => {
      const outro = await (await browser.newContext()).newPage();
      await entrar(outro, SOCIA.email, SOCIA.nova);
      await expect(outro).toHaveURL(`${PAINEL}/`);
      expect(await sessoesAbertas(page, SOCIA.email)).toBe(2);

      await page.goto(`${PAINEL}/config`);
      const minha = page.locator("section").filter({ has: page.getByRole("heading", { name: "Minha senha" }) });
      await minha.getByLabel("Senha atual").fill("não é a atual");
      await minha.getByLabel(/^Senha nova/).fill("outra senha qualquer");
      await minha.getByLabel("Repita a senha nova").fill("outra senha qualquer");
      await minha.getByRole("button", { name: "Trocar senha" }).click();
      await expect(minha.getByRole("alert")).toHaveText("A senha atual não confere.");
      await minha.getByLabel("Senha atual").fill(SOCIA.nova);
      await minha.getByRole("button", { name: "Trocar senha" }).click();
      await expect(minha.getByRole("alert")).toHaveCount(0);
      await expect.poll(() => sessoesAbertas(page, SOCIA.email)).toBe(1);
      await outro.context().close();
    });

    await test.step("sair encerra a sessão deste aparelho", async () => {
      await page.goto(`${PAINEL}/`);
      await page.getByRole("button", { name: "Sair deste aparelho" }).click();
      await expect(page).toHaveURL(`${PAINEL}/entrar`);
      await page.goto(`${PAINEL}/leads`);
      await expect(page).toHaveURL(`${PAINEL}/entrar`);
      expect(await sessoesAbertas(page, SOCIA.email)).toBe(0);
    });

    await test.step("perfil vem do servidor: locação não vê o financeiro", async () => {
      await entrar(page, LOCACAO.email, INICIAL);
      await primeiroAcesso(page, LOCACAO.nova);
      await page.goto(`${PAINEL}/financeiro`);
      await expect(page.getByText(`Esta seção não faz parte do perfil de ${LOCACAO.nome}.`)).toBeVisible();
      expect((await page.request.get(`${PAINEL}/api/conta/usuarios`)).status()).toBe(403);
      // "Usando como" sumiu: com login, ninguém escolhe o próprio perfil
      await expect(page.getByLabel("Usando como")).toHaveCount(0);
    });

    await test.step("primeiro acesso de quem não é sócio, noutro navegador, não trava a gravação", async () => {
      const ctx = await browser.newContext();
      const novo = await ctx.newPage();
      const gravacoes: number[] = [];
      novo.on("response", (r) => {
        if (r.url().endsWith("/api/dados") && r.request().method() === "POST") gravacoes.push(r.status());
      });
      await entrar(novo, LOCACAO.email, LOCACAO.nova);
      await expect(novo).toHaveURL(`${PAINEL}/`);
      // antes, os modelos do jurídico subiam juntos e o banco recusava o pacote inteiro
      await novo.waitForTimeout(3000);
      expect(gravacoes.filter((s) => s !== 200)).toEqual([]);
      await expect(novo.getByText(/Sem conexão|Sem internet|não foram gravadas/)).toHaveCount(0);
      await ctx.close();
    });

    await test.step("esqueci minha senha responde igual com ou sem conta", async () => {
      for (const email of [LOCACAO.email, "ninguem@example.com"]) {
        await page.goto(`${PAINEL}/esqueci`);
        await page.getByLabel("E-mail").fill(email);
        await page.getByRole("button", { name: "Mandar o link" }).click();
        await expect(page.getByRole("status")).toContainText("Se este e-mail tiver conta no painel");
      }
    });

    await test.step("liga o Claude ao painel, que lê sem navegador, e desliga", async () => {
      const ctx = await browser.newContext();
      const p = await ctx.newPage();
      await p.route("https://claude.ai/**", (r) => r.fulfill({ body: "de volta ao Claude" }));
      const usarMcp = (token: string) =>
        p.request.post(`${PAINEL}/api/mcp`, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json, text/event-stream" },
          data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "secoes", arguments: {} } },
        });

      // sem sessão, passa pela entrada e volta para a autorização, mesmo errando a senha
      await p.goto(`${PAINEL}/autorizar?authorization_id=pedido-do-claude`);
      await expect(p).toHaveURL(`${PAINEL}/entrar?autorizar=pedido-do-claude`);
      for (const senha of ["senha errada de propósito", LOCACAO.nova]) {
        await p.getByLabel("E-mail").fill(LOCACAO.email);
        await p.getByLabel("Senha", { exact: true }).fill(senha);
        await p.getByRole("button", { name: "Entrar" }).click();
        if (senha !== LOCACAO.nova) await expect(erro(p)).toHaveText("E-mail ou senha incorretos.");
      }
      await expect(p.getByRole("heading", { name: "Conectar Claude?" })).toBeVisible();
      await p.getByRole("button", { name: "Conectar", exact: true }).click();
      await expect(p).toHaveURL("https://claude.ai/api/mcp/auth_callback?code=codigo-simulado");

      const { token } = await (await p.request.get(`${SIMULADOR}/token-da-ia?email=${LOCACAO.email}`)).json();
      const r = await usarMcp(token);
      expect(r.status()).toBe(200);
      expect(await r.text()).toContain("contratos_locacao");
      const descoberta = await p.request.get(`${PAINEL}/.well-known/oauth-protected-resource/api/mcp`);
      expect(await descoberta.json()).toMatchObject({ resource: `${PAINEL}/api/mcp`, authorization_servers: [`${SIMULADOR}/auth/v1`] });

      // o token da IA não serve de sessão do painel
      const intruso = await browser.newContext();
      await intruso.addCookies([{ name: "sarto_sessao", value: token, url: PAINEL }]);
      expect((await intruso.request.get(`${PAINEL}/api/dados`)).status()).toBe(401);
      await intruso.close();

      // aplicativo desconhecido com o nome "Claude" não passa
      await p.goto(`${PAINEL}/autorizar?authorization_id=pedido-golpe-1`);
      await expect(p.getByRole("heading", { name: "Não deu para conectar" })).toBeVisible();

      await p.goto(`${PAINEL}/config`);
      const cartao = p.locator("section").filter({ has: p.getByRole("heading", { name: "Usar com o Claude" }) });
      await expect(cartao.getByText(`${PAINEL}/api/mcp`)).toBeVisible();
      await cartao.getByRole("button", { name: "Desligar" }).click();
      await expect(cartao.getByText("Nenhuma IA conectada à sua conta.")).toBeVisible();
      expect((await usarMcp(token)).status()).toBe(401);
      await ctx.close();
    });
  });
});
