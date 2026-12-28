import { expect, type Page, test } from "@playwright/test";

const A = "0f8fad5b-d9cb-469f-a165-70867728950e";
const B = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const item = (id: string, nome: string, obs = "", extra: Record<string, string> = {}) => ({
  id,
  nome,
  obs,
  tipo: "outro",
  donoTipo: "sarto",
  dono: "",
  login: "",
  ...extra,
  criadoPor: "Pessoa de teste",
  criadoEm: "2026-12-01T10:00:00Z",
  atualizadoPor: "Pessoa de teste",
  atualizadoEm: "2026-12-01T10:00:00Z",
});

/** A rota /api/senhas simulada: a tela só fala com ela, e aqui se vê o que ela pede */
async function simular(page: Page, podeApagar: boolean) {
  const pedidos: { metodo: string; url: string; corpo: unknown }[] = [];
  let lista = [
    item(A, "Wi-fi do escritório", "rede Sarto 5G", { tipo: "wifi" }),
    item(B, "Conta do Google", "pede código no celular da recepção", { tipo: "google", donoTipo: "setor", dono: "Financeiro", login: "financeiro@exemplo.com" }),
  ];
  await page.route("**/api/senhas**", async (r) => {
    const req = r.request();
    const url = new URL(req.url());
    pedidos.push({ metodo: req.method(), url: url.search, corpo: req.postData() ? JSON.parse(req.postData() as string) : null });
    if (req.method() === "GET" && url.searchParams.get("id")) return r.fulfill({ json: { senha: url.searchParams.get("id") === A ? "senha-de-teste-wifi" : "outra" } });
    if (req.method() === "GET") return r.fulfill({ json: { senhas: lista, podeApagar, pessoas: ["Pessoa A", "Pessoa B"] } });
    if (req.method() === "DELETE") {
      lista = lista.filter((s) => s.id !== url.searchParams.get("id"));
      return r.fulfill({ json: { ok: true } });
    }
    return r.fulfill({ json: { ok: true, id: A } });
  });
  return pedidos;
}

test.describe("banco de senhas", () => {
  test("lista sem senha, mostra na hora e cadastra só o que a rota aceita", async ({ page }) => {
    const pedidos = await simular(page, false);
    await page.goto("/senhas");
    await expect(page.getByRole("heading", { name: "Banco de senhas", level: 1 })).toBeVisible();
    await expect(page.getByText("pede código no celular da recepção")).toBeVisible();
    await expect(page.getByText("senha-de-teste-wifi")).toHaveCount(0);
    await page.getByRole("button", { name: "Mostrar a senha de Wi-fi do escritório" }).click();
    await expect(page.getByText("senha-de-teste-wifi")).toBeVisible();
    // no celular de 360 px, a lista cheia e a senha aberta não criam rolagem lateral
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(pedidos.some((p) => p.url === `?id=${A}`)).toBe(true);
    await page.getByRole("button", { name: "Ocultar a senha de Wi-fi do escritório" }).click();
    await expect(page.getByText("senha-de-teste-wifi")).toHaveCount(0);
    // tipo, de quem e login aparecem na lista
    await expect(page.getByText("Conta Google · de Financeiro")).toBeVisible();
    await expect(page.getByText("financeiro@exemplo.com")).toBeVisible();
    // a busca acha pela observação, sem acento
    await page.getByRole("searchbox").fill("recepcao");
    await expect(page.getByText("Wi-fi do escritório")).toHaveCount(0);
    await expect(page.getByText("Conta do Google")).toBeVisible();
    await page.getByRole("searchbox").fill("");
    // os filtros cortam por tipo e por dono
    await page.getByLabel("Filtrar por tipo").selectOption("wifi");
    await expect(page.getByText("Conta do Google")).toHaveCount(0);
    await page.getByLabel("Filtrar por tipo").selectOption("");
    await page.getByLabel("Filtrar por dono").selectOption("setor:Financeiro");
    await expect(page.getByText("Wi-fi do escritório")).toHaveCount(0);
    await expect(page.getByText("Conta do Google")).toBeVisible();
    await page.getByLabel("Filtrar por dono").selectOption("");
    // sem permissão de apagar, o botão não aparece
    await page.getByRole("button", { name: "Editar Conta do Google" }).click();
    await expect(page.getByRole("dialog").getByRole("button", { name: "Apagar" })).toHaveCount(0);
    await page.getByRole("dialog").getByRole("button", { name: "Fechar" }).click();
    // cadastro
    await page.getByRole("button", { name: "Nova senha" }).click();
    const g = page.getByRole("dialog");
    await g.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Falta: a que se refere, tipo, senha.", { exact: true })).toBeVisible();
    await g.getByLabel("A que se refere").fill("Alarme da porta dos fundos");
    await g.getByLabel("Senha", { exact: true }).fill("1234#");
    await expect(g.getByLabel("Senha", { exact: true })).toHaveAttribute("type", "password");
    // sem o tipo, e sem o nome quando é de uma pessoa, não salva
    await g.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Falta: tipo.", { exact: true })).toBeVisible();
    await g.getByLabel("Tipo").selectOption("alarme");
    await g.getByLabel("De quem é").selectOption("pessoa");
    await g.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Falta: pessoa.", { exact: true })).toBeVisible();
    await expect(g.getByLabel("Pessoa")).toBeFocused();
    expect(pedidos.some((p) => p.metodo === "POST")).toBe(false);
    await g.getByLabel("Pessoa").fill("Pessoa A");
    await g.getByLabel("Login").fill("usuário 3");
    await g.getByLabel("Observações").fill("teclado ao lado do portão");
    await g.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(pedidos.find((p) => p.metodo === "POST")?.corpo).toEqual({
      nome: "Alarme da porta dos fundos",
      tipo: "alarme",
      donoTipo: "pessoa",
      dono: "Pessoa A",
      login: "usuário 3",
      senha: "1234#",
      obs: "teclado ao lado do portão",
    });
  });
  test("quem tem permissão apaga segurando o botão: clique rápido não apaga", async ({ page }) => {
    const pedidos = await simular(page, true);
    await page.goto("/senhas");
    await page.getByRole("button", { name: "Editar Wi-fi do escritório" }).click();
    const apagar = page.getByRole("dialog").getByRole("button", { name: "Apagar a senha de Wi-fi do escritório" });
    await expect(apagar).toHaveAccessibleDescription(/Segure por um segundo para confirmar/);
    // clique rápido: nada sai, e o painel ensina a segurar
    await apagar.click();
    await expect(page.getByText("Segure o botão até a barra encher para confirmar.")).toBeVisible();
    // soltou antes do tempo: volta tudo
    const caixa = await apagar.boundingBox();
    if (!caixa) throw new Error("botão sem caixa");
    await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(400);
    await page.mouse.up();
    await page.waitForTimeout(800);
    expect(pedidos.some((p) => p.metodo === "DELETE")).toBe(false);
    await expect(page.getByRole("dialog")).toBeVisible();
    // segurou um segundo: apaga
    await page.mouse.down();
    await page.waitForTimeout(1200);
    await page.mouse.up();
    await expect(page.getByText("Wi-fi do escritório")).toHaveCount(0);
    expect(pedidos.find((p) => p.metodo === "DELETE")?.url).toBe(`?id=${A}`);
  });
  test("pelo teclado, segurar Enter ou Espaço confirma; apertar e soltar não", async ({ page }) => {
    const pedidos = await simular(page, true);
    await page.goto("/senhas");
    await page.getByRole("button", { name: "Editar Wi-fi do escritório" }).click();
    const apagar = page.getByRole("dialog").getByRole("button", { name: "Apagar a senha de Wi-fi do escritório" });
    await apagar.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press(" ");
    await page.waitForTimeout(1200);
    expect(pedidos.some((p) => p.metodo === "DELETE")).toBe(false);
    await page.keyboard.down(" ");
    await page.waitForTimeout(400);
    await page.keyboard.up(" ");
    await page.waitForTimeout(800);
    expect(pedidos.some((p) => p.metodo === "DELETE")).toBe(false);
    await page.keyboard.down("Enter");
    await page.waitForTimeout(1200);
    await page.keyboard.up("Enter");
    await expect(page.getByText("Wi-fi do escritório")).toHaveCount(0);
    expect(pedidos.filter((p) => p.metodo === "DELETE")).toHaveLength(1);
  });
  test("leitor de tela, que ativa com um clique só, confirma ativando duas vezes", async ({ page }) => {
    const pedidos = await simular(page, true);
    await page.goto("/senhas");
    await page.getByRole("button", { name: "Editar Wi-fi do escritório" }).click();
    const apagar = page.getByRole("dialog").getByRole("button", { name: "Apagar a senha de Wi-fi do escritório" });
    // o clique do leitor de tela chega sem mouse nem tecla (detail 0)
    await apagar.evaluate((b) => (b as HTMLButtonElement).click());
    await expect(page.getByText("Ative de novo para confirmar.")).toBeVisible();
    expect(pedidos.some((p) => p.metodo === "DELETE")).toBe(false);
    await apagar.evaluate((b) => (b as HTMLButtonElement).click());
    await expect(page.getByText("Wi-fi do escritório")).toHaveCount(0);
  });
});
