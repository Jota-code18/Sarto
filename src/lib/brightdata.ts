/**
 * Web Unlocker da Bright Data, em teste como alternativa à Apify. Só no servidor: a chave fica na Vercel.
 * Exceção registrada no AGENTS.md: só páginas públicas de busca, sem login, com teto de páginas no mês.
 */
const BASE = process.env.BRIGHTDATA_BASE ?? "https://api.brightdata.com";

export const unlockerLigado = () => !!process.env.BRIGHTDATA_TOKEN;
/** Teto de páginas no mês; o padrão fica dentro das 5 mil grátis */
export const paginasDoMes = () => {
  const n = Math.trunc(Number(process.env.BRIGHTDATA_PAGINAS_MES));
  return n > 0 ? n : 4500;
};

/** Baixa uma página pelo Web Unlocker; a Bright Data só cobra a que dá certo */
export async function baixarPagina(url: string): Promise<string> {
  const r = await fetch(`${BASE}/request`, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(90000),
    headers: { Authorization: `Bearer ${process.env.BRIGHTDATA_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ zone: process.env.BRIGHTDATA_ZONA || "web_unlocker1", url, format: "raw" }),
  });
  if (!r.ok) throw new Error(`Bright Data respondeu ${r.status}`);
  return r.text();
}
