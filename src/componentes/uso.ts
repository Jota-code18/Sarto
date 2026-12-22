"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { ImovelSite } from "@/lib/tipos";
import { pegar } from "@/lib/arquivos";
import { agora } from "@/lib/datas";

/**
 * Parâmetro da URL com que a tela abriu. Vem do roteador: num link de dentro do painel, a tela monta antes de
 * window.location mudar, e ler de lá dava o endereço da tela anterior.
 */
export function useParam(nome: string) {
  const p = useSearchParams();
  const [v] = useState(() => p.get(nome));
  return v;
}

/** A hora de agora, renovada a cada minuto: um prazo que vence com a tela aberta muda sozinho */
export function useAgora() {
  const [v, setV] = useState(agora);
  useEffect(() => {
    const t = setInterval(() => setV(agora()), 60_000);
    return () => clearInterval(t);
  }, []);
  return v;
}

let cache: { atualizadoEm: string; imoveis: ImovelSite[] } | null = null;
export function useCarteira() {
  const [c, setC] = useState(cache);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    if (cache) return;
    let vivo = true;
    fetch("/data/carteira.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => {
        cache = j;
        if (vivo) setC(j);
      })
      .catch(() => vivo && setErro(true));
    return () => {
      vivo = false;
    };
  }, []);
  return { carteira: c?.imoveis ?? [], atualizadoEm: c?.atualizadoEm, carregando: !c && !erro, erro };
}

export function useFotos(chaves: string[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const k = chaves.join("|");
  useEffect(() => {
    let vivo = true;
    const feitas: string[] = [];
    Promise.all(
      (k ? k.split("|") : []).map(async (c) => {
        const b = await pegar(c);
        if (!b) return null;
        const u = URL.createObjectURL(b);
        feitas.push(u);
        return [c, u] as const;
      }),
    ).then((p) => vivo && setUrls(Object.fromEntries(p.filter((x): x is readonly [string, string] => !!x))));
    return () => {
      vivo = false;
      for (const u of feitas) URL.revokeObjectURL(u);
    };
  }, [k]);
  return urls;
}
