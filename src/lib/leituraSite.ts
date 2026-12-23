/**
 * Leitura do site de uma incorporadora, só pelo servidor. O endereço já vem conferido (`enderecoDaFonte`) e sai do
 * cadastro gravado no banco, nunca do pedido. `redirect: "error"`: o endereço conferido é o que se lê, sem desvio.
 */
const PRAZO = 10_000;

export async function lerDoSite(endereco: string, max: number, aceita = "application/json"): Promise<Uint8Array> {
  const r = await fetch(endereco, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(PRAZO), headers: { accept: aceita } });
  if (!r.ok || Number(r.headers.get("content-length") ?? 0) > max) throw new Error("resposta recusada");
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > max) throw new Error("resposta grande demais");
  return bytes;
}

export const lerJsonDoSite = async (endereco: string, max = 1_000_000): Promise<unknown> => JSON.parse(new TextDecoder().decode(await lerDoSite(endereco, max)));
