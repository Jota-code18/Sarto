"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** logo depois do cadastro, o registro ainda está subindo para o banco: tenta de novo em poucos segundos */
const DE_NOVO = 5_000;

export interface Leitura<T> {
  dados: T | null;
  erro: string;
  lendo: boolean;
  ler: () => void;
}

/**
 * Lê no servidor algo do site da incorporadora: ao abrir, a cada `intervalo` com a tela à vista e ao voltar para
 * ela, se a última leitura tem mais que `folga`. Vai só o id do lançamento; `fonte` serve para ler de novo quando o
 * endereço do cadastro muda. Sem endereço, não lê.
 */
export function useLeitura<T>(rota: string, idDoCadastro: string, fonte: string | undefined, intervalo: number, folga = 0): Leitura<T> {
  const id = fonte ? idDoCadastro : "";
  const [estado, setEstado] = useState<{ dados: T | null; erro: string; lendo: boolean }>({ dados: null, erro: "", lendo: false });
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ultima = useRef(0);
  const ler = useCallback(
    async (tentativa = 0) => {
      if (!id) return;
      ultima.current = Date.now();
      setEstado((s) => ({ ...s, lendo: true }));
      try {
        const r = await fetch(`${rota}?id=${encodeURIComponent(id)}`, { cache: "no-store" });
        if (r.status === 404 && tentativa < 3) {
          espera.current = setTimeout(() => ler(tentativa + 1), DE_NOVO);
          return;
        }
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.erro || "Não consegui ler o site.");
        setEstado({ dados: j as T, erro: "", lendo: false });
      } catch (x) {
        setEstado((s) => ({ dados: s.dados, erro: (x as Error).message, lendo: false }));
      }
    },
    [rota, id],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: o endereço novo pede leitura nova
  useEffect(() => {
    setEstado({ dados: null, erro: "", lendo: false });
    if (!id) return;
    ler();
    const t = setInterval(() => !document.hidden && ler(), intervalo);
    const voltou = () => !document.hidden && Date.now() - ultima.current >= folga && ler();
    document.addEventListener("visibilitychange", voltou);
    return () => {
      clearInterval(t);
      if (espera.current) clearTimeout(espera.current);
      document.removeEventListener("visibilitychange", voltou);
    };
  }, [id, fonte, ler, intervalo, folga]);
  return { ...estado, ler: () => void ler() };
}
