"use client";
import { useEffect, useState } from "react";
import { acao, enviar } from "@/lib/store";
import type { Boleto } from "@/lib/tipos";

/** O que está ligado no servidor (Sicoob, e-mail): pergunta uma vez por aba do navegador */
const guardadas = new Map<string, Promise<unknown>>();
export function useLigacao<T>(rota: "/api/boletos" | "/api/emails"): T | null {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    let vivo = true;
    const p =
      guardadas.get(rota) ??
      fetch(rota, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    guardadas.set(rota, p);
    void p.then((x) => {
      // sem resposta agora: a próxima tela pergunta de novo
      if (!x) guardadas.delete(rota);
      if (vivo) setV(x as T | null);
    });
    return () => {
      vivo = false;
    };
  }, [rota]);
  return v;
}
export type LigacaoBoleto = { ligado: boolean; ambiente: "producao" | "teste" };
export type LigacaoEmail = { ligado: boolean; confirma: boolean };

async function postar<T>(rota: string, corpo: unknown): Promise<T & { erro?: string }> {
  // o servidor lê a fatura do banco: o que mudou aqui precisa ter subido antes
  await enviar();
  try {
    const r = await fetch(rota, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const j = (await r.json().catch(() => ({}))) as T & { erro?: string };
    return r.ok ? j : { ...j, erro: j.erro ?? "Não consegui agora. Tente de novo." };
  } catch {
    return { erro: "Sem conexão. Tente de novo quando a internet voltar." } as T & { erro: string };
  } finally {
    // o que o servidor gravou volta para a tela
    await acao().conectar();
  }
}

/** Emitir (id da fatura), conferir ou dar baixa (id do boleto) */
export const pedirBoleto = (acaoBoleto: "emitir" | "conferir" | "baixar", id: string, motivo = "") =>
  postar<{ boleto?: Boleto }>("/api/boletos", { acao: acaoBoleto, id, motivo, quem: acao().feito().por });

type Resultado = { id: string; r: "enviado" | "ja_mandado" | "falhou" | "recusado"; motivo?: string };
/** Manda o aviso das faturas ou o extrato dos repasses e conta o que saiu */
export async function mandarEmails(tipo: "aviso" | "repasse", ids: string[]) {
  const { avisar } = acao();
  const j = await postar<{ resultados?: Resultado[] }>("/api/emails", { tipo, ids, quem: acao().feito().por });
  if (!j.resultados) return avisar(j.erro ?? "Não consegui mandar agora", "erro");
  const n = (r: Resultado["r"]) => j.resultados?.filter((x) => x.r === r).length ?? 0;
  const partes = [
    n("enviado") && `${n("enviado")} ${n("enviado") === 1 ? "e-mail enviado" : "e-mails enviados"}`,
    n("ja_mandado") && `${n("ja_mandado")} já ${n("ja_mandado") === 1 ? "tinha saído" : "tinham saído"} hoje`,
    n("falhou") + n("recusado") &&
      `${n("falhou") + n("recusado")} não ${n("falhou") + n("recusado") === 1 ? "saiu" : "saíram"}: ${j.resultados.find((x) => x.motivo)?.motivo ?? "tente de novo"}`,
    ids.length > j.resultados.length && `${ids.length - j.resultados.length} não ${ids.length - j.resultados.length === 1 ? "saiu" : "saíram"}: tente de novo`,
  ].filter(Boolean);
  avisar(`${partes.join(". ")}.`, n("enviado") + n("ja_mandado") ? undefined : "erro");
}
