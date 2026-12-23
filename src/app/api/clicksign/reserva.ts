import { type Assinante, validarEnvioReserva } from "@/lib/assinaturas";
import { impedeAssinatura, minutaDaReserva } from "@/lib/contratoReserva";
import { agora, hojeNoBrasil } from "@/lib/datas";
import type { Empreendimento, Minuta, Modelo, ReservaLancamento } from "@/lib/tipos";
import { enviosDaReserva, lerDaOrigem, lerUm } from "./envios";
import { nomeLimpo, wordDaMinuta } from "./minuta";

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
  const [minutas, envios] = await Promise.all([lerDaOrigem<Minuta>("minutas", "reservaId", reserva.id), enviosDaReserva(reserva.id)]);
  const minuta = minutaDaReserva(reserva, minutas);
  const modelo = (minuta && (await lerUm<Modelo>("modelos", minuta.modeloId))) || undefined;
  const impede = impedeAssinatura({ reserva, empreendimento, minuta, modelo, envios, agora: agora(), hoje: hojeNoBrasil() });
  if (impede || !minuta) return { status: 409, erro: impede ?? "O contrato vai para assinatura depois que a Gabi liberar." };
  const nome = nomeLimpo(`Contrato de reserva, unidade ${reserva.unidade}, ${empreendimento.nome}`);
  try {
    return { reserva, nome, nomeArquivo: `${nome}.docx`, bytes: await wordDaMinuta(minuta, modelo), assinantes: v.assinantes };
  } catch {
    return { status: 422, erro: "Não consegui montar o Word do contrato. Confira o modelo em Minutas e modelos." };
  }
}
