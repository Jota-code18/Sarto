import { lerArquivo } from "@/lib/banco";
import { docxDeTexto, preencherDocx } from "@/lib/docx";
import { usaWordDoModelo } from "@/lib/juridico";
import type { Minuta, Modelo } from "@/lib/tipos";

const DOCX = /^nuvem:(modelos\/[a-z0-9]{6,14}\.docx)$/;

/** O Word que vai para assinatura: o texto que a Gabi liberou, no arquivo do modelo quando ele ainda é o mesmo */
export async function wordDaMinuta(m: Minuta, modelo: Modelo | undefined): Promise<Uint8Array> {
  const guardado = usaWordDoModelo(m, modelo) ? DOCX.exec(modelo.docx)?.[1] : undefined;
  if (guardado) {
    const bytes = await lerArquivo(guardado);
    return new Uint8Array(await (await preencherDocx(new Blob([bytes as BlobPart]), m.campos)).arrayBuffer());
  }
  return new Uint8Array(await (await docxDeTexto(m.texto)).arrayBuffer());
}
/** Só o que cabe num nome de arquivo e de envelope */
export const nomeLimpo = (t: string) => t.replace(/[^\p{L}\p{N} .,_-]/gu, "").slice(0, 110);
