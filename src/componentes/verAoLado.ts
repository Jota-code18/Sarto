"use client";
import { createContext, useContext } from "react";

export interface Visto {
  chave: string;
  nome: string;
  ler: () => Promise<Blob | undefined>;
  /** noutra aba, ou baixado quando o navegador não desenha o tipo */
  abrir: () => void;
}

/** Mostra o arquivo ao lado da lista. Devolve false quando não há espaço: aí ele abre noutra aba, como antes. */
export const VerAoLado = createContext<((v: Visto) => boolean) | null>(null);
export const useVerAoLado = () => useContext(VerAoLado);
