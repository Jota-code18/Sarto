import { type Assinante, validarEnvioReserva } from "@/lib/assinaturas";
import { lerArquivo, lerRegistros } from "@/lib/banco";
import { impedeAssinatura, minutaDaReserva } from "@/lib/contratoReserva";
import { agora, hojeNoBrasil } from "@/lib/datas";
import { docxDeTexto, preencherDocx } from "@/lib/docx";
import { usaWordDoModelo } from "@/lib/juridico";
import type { Empreendimento, Minuta, Modelo, ReservaLancamento } from "@/lib/tipos";
import { enviosDaReserva, lerUm } from "./envios";

const DOCX = /^nuvem:(modelos\/[a-z0-9]{6,14}\.docx)$/;

/** O Word que vai para assinatura: o texto que a Gabi liberou, no arquivo do modelo quando ele ainda é o mesmo */
async function wordDaMinuta(m: Minuta, modelo: Modelo | undefined): Promise<Uint8Array> {
  const guardado = usaWordDoModelo(m, modelo) ? DOCX.exec(modelo.docx)?.[1] : undefined;
  if (guardado) {
    const bytes = await lerArquivo(guardado);
    return new Uint8Array(await (await preencherDocx(new Blob([bytes as BlobPart]), m.campos)).arrayBuffer());
  }
  return new Uint8Array(await (await docxDeTexto(m.texto)).arrayBuffer());
}

/**
 * Prepara o contrato de reserva para o ClickSign. O navegador só diz qual é a reserva e quem assina: o
 * documento sai da minuta liberada no banco, e tudo o que impede o envio é conferido aqui.
 */
export async function contratoDaReserva(
  corpo: unknown,
): Promise<{ status: number; erro: string } | { reserva: ReservaLancamento; nome: string; nomeArquivo: string; bytes: Uint8Array; assinantes: Assinante[] }> {
  const v = validarEnvioReserva(corpo);
  if ("erro" in v) return { status: 400, erro: v.erro };
  const reserva = await lerUm<ReservaLancamento>("reservas", v.reservaId);
  const empreendimento = reserva && (await lerUm<Empreendimento>("empreendimentos", reserva.empreendimento));
  if (!reserva || !empreendimento) return { status: 404, erro: "Reserva não encontrada" };
  const [minutas, envios] = await Promise.all([lerRegistros(`&colecao=eq.minutas&dados->>reservaId=eq.${encodeURIComponent(reserva.id)}`), enviosDaReserva(reserva.id)]);
  const minuta = minutaDaReserva(
    reserva,
    minutas.map((r) => r.dados as Minuta),
  );
  const modelo = (minuta && (await lerUm<Modelo>("modelos", minuta.modeloId))) || undefined;
  const impede = impedeAssinatura({ reserva, empreendimento, minuta, modelo, envios, agora: agora(), hoje: hojeNoBrasil() });
  if (impede || !minuta) return { status: 409, erro: impede ?? "O contrato vai para assinatura depois que a Gabi liberar." };
  const nome = `Contrato de reserva, unidade ${reserva.unidade}, ${empreendimento.nome}`.replace(/[^\p{L}\p{N} .,_-]/gu, "").slice(0, 110);
  try {
    return { reserva, nome, nomeArquivo: `${nome}.docx`, bytes: await wordDaMinuta(minuta, modelo), assinantes: v.assinantes };
  } catch {
    return { status: 422, erro: "Não consegui montar o Word do contrato. Confira o modelo em Minutas e modelos." };
  }
}
