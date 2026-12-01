import { afterEach, describe, expect, it, vi } from "vitest";
import { bancoLigado } from "./banco";

afterEach(() => vi.unstubAllEnvs());

describe("banco da Sarto", () => {
  it("liga em produção sem senha no painel, por decisão da Sarto (issue #59)", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PAINEL_SENHA", "");
    vi.stubEnv("SUPABASE_URL", "https://exemplo.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "chave-de-teste");
    expect(bancoLigado()).toBe(true);
  });
  it("sem as variáveis do banco, fica desligado", () => {
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", "chave-de-teste");
    expect(bancoLigado()).toBe(false);
  });
});
