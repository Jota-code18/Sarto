import { defineConfig, devices } from "@playwright/test";

const PORTA = 3456;
// o teste e o navegador contam o mesmo dia: o CI roda em UTC e, depois das 21h no Brasil, já estaria no dia seguinte
process.env.TZ = "America/Sao_Paulo";
/** o servidor fica em UTC, como na Vercel */
const SERVIDOR = { TZ: "UTC" };

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 4,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "line",
  use: { baseURL: `http://localhost:${PORTA}`, trace: "retain-on-failure", locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
  projects: [
    { name: "computador", use: { ...devices["Desktop Chrome"] } },
    { name: "celular", use: { ...devices["Pixel 7"], viewport: { width: 360, height: 740 } } },
  ],
  // a Apify é simulada: nenhum teste gasta crédito
  webServer: [
    { command: "node e2e/apify-simulada.mjs", port: 3991, reuseExistingServer: !process.env.CI },
    {
      command: `npm run start -- -p ${PORTA}`,
      port: PORTA,
      reuseExistingServer: !process.env.CI,
      env: {
        ...SERVIDOR,
        APIFY_BASE: "http://localhost:3991",
        APIFY_TOKEN: "simulado",
        PAINEL_SENHA: "",
        JETIMOB_BASE: "http://localhost:3991",
        WEBSERVICE_JETIMOB_KEY: "chave-jetimob-simulada", // gitleaks:allow
      },
    },
    {
      command: `npm run start -- -p ${PORTA + 1}`,
      port: PORTA + 1,
      reuseExistingServer: !process.env.CI,
      env: {
        ...SERVIDOR,
        APIFY_BASE: "http://localhost:3991",
        APIFY_TOKEN: "simulado",
        PAINEL_SENHA: "senha-de-teste",
        CRON_SECRET: "segredo-de-teste",
        // modo aberto: os três portais, toda semana
        APIFY_TETO_MES: "199",
        CANALPRO_ROBO_TOKEN: "robo-de-teste-com-mais-de-24-letras", // gitleaks:allow
      },
    },
    // o mesmo painel com o banco da Sarto (Supabase simulado)
    {
      command: `npm run start -- -p ${PORTA + 2}`,
      port: PORTA + 2,
      reuseExistingServer: !process.env.CI,
      env: {
        ...SERVIDOR,
        APIFY_BASE: "http://localhost:3991",
        APIFY_TOKEN: "simulado",
        PAINEL_SENHA: "senha-de-teste",
        SUPABASE_URL: "http://localhost:3991",
        SUPABASE_SECRET_KEY: "chave-do-banco-simulada",
      },
    },
    // login por pessoa: banco separado (/contas), começa sem ninguém cadastrado
    {
      command: `npm run start -- -p ${PORTA + 3}`,
      port: PORTA + 3,
      reuseExistingServer: !process.env.CI,
      env: {
        ...SERVIDOR,
        APIFY_BASE: "http://localhost:3991",
        APIFY_TOKEN: "simulado",
        PAINEL_SENHA: "",
        SUPABASE_URL: "http://localhost:3991/contas",
        SUPABASE_SECRET_KEY: "chave-do-banco-simulada",
      },
    },
  ],
});
