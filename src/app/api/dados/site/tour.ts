import { lerJsonDoSite } from "@/lib/leituraSite";

/** O arquivo do tour muda pouco e serve à tabela e às plantas: fica guardado 10 minutos */
const GUARDA = 10 * 60_000;
const guardados = new Map<string, { ate: number; tour: unknown }>();

export async function lerTour(fonte: string): Promise<unknown> {
  const g = guardados.get(fonte);
  if (g && g.ate > Date.now()) return g.tour;
  const tour = await lerJsonDoSite(fonte, 3_000_000);
  if (guardados.size > 50) guardados.clear();
  guardados.set(fonte, { ate: Date.now() + GUARDA, tour });
  return tour;
}
