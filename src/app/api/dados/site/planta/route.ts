import { enderecoDaFonte } from "@/lib/espelho";
import { lerDoSite } from "@/lib/leituraSite";
import { enderecoDaPlanta } from "@/lib/siteLancamento";
import { MIME, tipoReal } from "@/lib/tipoArquivo";
import { cadastroDoPedido, recusa } from "../../lancamento";
import { quemPede } from "../../../quem";
import { lerTour } from "../tour";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** a resposta de uma função da Vercel vai até 4,5 MB */
const MAX = 4_000_000;

/** A imagem de uma planta do tour. A tela manda só o id do lançamento e a posição da planta; o endereço sai do tour */
export async function GET(req: Request) {
  const e = await cadastroDoPedido(req, await quemPede());
  if (e instanceof Response) return e;
  const fonte = enderecoDaFonte(e.fonteTour);
  const planta = new URL(req.url).searchParams.get("planta") ?? "";
  if (!fonte || !/^\d{1,2}$/.test(planta)) return recusa(400, "Planta inválida");
  try {
    const endereco = enderecoDaPlanta(await lerTour(fonte), fonte, Number(planta));
    if (!endereco) return recusa(404, "Planta não encontrada no site");
    const bytes = await lerDoSite(endereco, MAX, "image/*");
    const tipo = tipoReal(bytes);
    if (tipo !== "webp" && tipo !== "jpeg" && tipo !== "png") return recusa(502, "O site não devolveu uma imagem");
    return new Response(bytes as unknown as BodyInit, {
      headers: {
        "Content-Type": MIME[tipo],
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
      },
    });
  } catch {
    return recusa(502, "O site da incorporadora não respondeu. Tento de novo em alguns minutos.");
  }
}
