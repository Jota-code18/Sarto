import { faltaAssinante, impedeAcordo, minutaDoCaso } from "@/lib/acordo";
import { type Assinante, validarEnvioAcordo } from "@/lib/assinaturas";
import { lerRegistros } from "@/lib/banco";
import { hojeNoBrasil } from "@/lib/datas";
import type { Cobranca, ContaInquilino, Contrato, Despejo, Minuta, Modelo } from "@/lib/tipos";
import { enviosDoDespejo, lerDaOrigem, lerUm } from "./envios";
import { nomeLimpo, wordDaMinuta } from "./minuta";

const doContrato = async <T>(colecao: string, id: string) =>
  (await lerRegistros(`&colecao=eq.${colecao}&dados->>contratoId=eq.${encodeURIComponent(id)}`)).map((r) => r.dados as T);

/**
 * Prepara o acordo de um caso de despejo para o ClickSign. O navegador só diz qual é o caso e quem assina: a dívida
 * é recalculada aqui, o documento sai do texto liberado no banco, e tudo o que impede o envio é conferido de novo.
 */
export async function acordoDoCaso(
  corpo: unknown,
): Promise<{ status: number; erro: string } | { caso: Despejo; nome: string; nomeArquivo: string; bytes: Uint8Array; assinantes: Assinante[] }> {
  const v = validarEnvioAcordo(corpo);
  if ("erro" in v) return { status: 400, erro: v.erro };
  const d = await lerUm<Despejo>("despejos", v.despejoId);
  const k = d && (await lerUm<Contrato>("contratos", d.contratoId));
  if (!d || !k) return { status: 404, erro: "Caso não encontrado" };
  const falta = faltaAssinante(k, v.assinantes);
  if (falta) return { status: 400, erro: falta };
  const [cobrancas, contas, minutas, envios] = await Promise.all([
    doContrato<Cobranca>("cobrancas", k.id),
    doContrato<ContaInquilino>("contasInquilino", k.id),
    lerDaOrigem<Minuta>("minutas", "despejoId", d.id),
    enviosDoDespejo(d.id),
  ]);
  const minuta = minutaDoCaso(d, "acordo", minutas);
  const modelo = (minuta && (await lerUm<Modelo>("modelos", minuta.modeloId))) || undefined;
  const impede = impedeAcordo({ d, k, cobrancas, contas, minuta, modelo, envios, hoje: hojeNoBrasil() });
  if (impede || !minuta) return { status: 409, erro: impede ?? "O acordo vai para assinatura depois que a Gabi liberar." };
  const nome = nomeLimpo(`Acordo de pagamento, ${k.imovel}`);
  try {
    return { caso: d, nome, nomeArquivo: `${nome}.docx`, bytes: await wordDaMinuta(minuta, modelo), assinantes: v.assinantes };
  } catch {
    return { status: 422, erro: "Não consegui montar o Word do acordo. Confira o modelo em Minutas e modelos." };
  }
}
