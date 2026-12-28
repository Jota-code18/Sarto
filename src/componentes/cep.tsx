"use client";
import { MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { soDigitos } from "@/lib/formato";
import { Botao } from "./ui";

export interface EnderecoDoCep {
  endereco?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
}

/**
 * Preenche o endereço pelo CEP. `sozinho`: busca assim que os 8 números entram, para o cadastro novo; no contrato
 * que já existe só no botão, para não trocar um endereço conferido.
 */
export function BuscarCep({ cep, onAchou, sozinho }: { cep: string; onAchou: (e: EnderecoDoCep) => void; sozinho?: boolean }) {
  const d = soDigitos(cep);
  const [estado, setEstado] = useState<"" | "buscando" | "achou" | "nao" | "fora">("");
  const ultimo = useRef(d);
  const buscar = async (n: string) => {
    ultimo.current = n;
    setEstado("buscando");
    try {
      const j = (await (await fetch(`https://viacep.com.br/ws/${n}/json/`)).json()) as { erro?: unknown; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
      // a pessoa mudou o CEP enquanto a resposta vinha
      if (ultimo.current !== n) return;
      if (j.erro) return setEstado("nao");
      onAchou({
        ...(j.logradouro ? { endereco: `${j.logradouro}, ` } : {}),
        ...(j.bairro ? { bairro: j.bairro } : {}),
        ...(j.localidade ? { cidade: j.localidade } : {}),
        ...(j.uf ? { uf: j.uf } : {}),
      });
      setEstado("achou");
    } catch {
      if (ultimo.current === n) setEstado("fora");
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: só o CEP dispara a busca
  useEffect(() => {
    if (sozinho && d.length === 8 && d !== ultimo.current) void buscar(d);
    else if (d.length !== 8) {
      ultimo.current = d;
      setEstado("");
    }
  }, [d, sozinho]);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Botao pequeno icone={MapPin} falta={d.length !== 8 && "Digite o CEP com 8 números para buscar o endereço."} carregando={estado === "buscando"} onClick={() => buscar(d)}>
        Preencher o endereço pelo CEP
      </Botao>
      <span className="text-[13px] text-cinza" role="status">
        {estado === "achou" && "Endereço preenchido. Complete com o número e a unidade."}
        {estado === "nao" && "CEP não encontrado. Confira os números ou preencha na mão."}
        {estado === "fora" && "O serviço de CEP não respondeu. Preencha na mão."}
      </span>
    </div>
  );
}
