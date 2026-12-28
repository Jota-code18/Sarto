import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * O proxy só olha a validade escrita no token de sessão: um token inventado passa por ele. Por isso
 * cada rota de API confere quem pede (quemPede, que pergunta ao Supabase) ou o próprio segredo.
 */
const SEGREDOS = /quemPede\(|CRON_SECRET|CANALPRO_ROBO_TOKEN|hmacConfere\(|assinaturaConfere\(|donoDoToken\(|quemEPelaIa\(/;

function rotas(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? rotas(p) : n === "route.ts" ? [p] : [];
  });
}

describe("rotas de API", () => {
  it("toda rota confere a sessão ou um segredo próprio", () => {
    const sem = rotas("src/app/api").filter((f) => !SEGREDOS.test(readFileSync(f, "utf8")));
    expect(sem).toEqual([]);
  });
  it("cada GET e POST de rota com sessão confere quem pede", () => {
    const furos: string[] = [];
    for (const f of rotas("src/app/api")) {
      const t = readFileSync(f, "utf8");
      if (!t.includes("quemPede(")) continue;
      for (const m of t.matchAll(/export async function (GET|POST|PATCH|PUT|DELETE)\b[\s\S]*?\n}/g))
        if (!m[0].includes("quemPede(") && !SEGREDOS.test(m[0])) furos.push(`${f} ${m[1]}`);
    }
    expect(furos).toEqual([]);
  });
});
