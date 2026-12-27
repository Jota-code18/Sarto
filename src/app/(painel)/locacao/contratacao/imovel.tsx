"use client";
import { useState } from "react";
import { camposMobilia, Formulario, type GrupoDef } from "@/componentes/formulario";
import { faltaNoImovel } from "@/lib/contratacao";
import { brl } from "@/lib/formato";
import { mobiliaDe, NOMES_MOBILIA } from "@/lib/locacao";
import type { ContratacaoLocacao } from "@/lib/tipos";

/** Os mesmos campos da aba Dados: o que se escreve aqui aparece lá, e o contrário */
const CAMPOS: GrupoDef[] = [
  {
    grupo: "",
    campos: [
      { k: "aluguel", nome: "Aluguel", tipo: "dinheiro", col: 2 },
      { k: "ficha.condominio", nome: "Condomínio", tipo: "dinheiro", col: 2 },
      { k: "ficha.iptuMensal", nome: "IPTU por mês", tipo: "dinheiro", col: 2 },
      ...camposMobilia("ficha."),
    ],
  },
];

/** Valores, mobília e regras do proprietário, escritos embaixo do item que eles completam */
export function CombinadoDoImovel({ card, relacaoAnexada, onMuda }: { card: ContratacaoLocacao; relacaoAnexada: boolean; onMuda: (c: ContratacaoLocacao) => void }) {
  const falta = faltaNoImovel(card, relacaoAnexada);
  // completo, abre dobrado para a lista ficar curta; não fecha enquanto a pessoa ainda escreve
  const [aberto, setAberto] = useState(falta.length > 0);
  const mobilia = mobiliaDe(card.ficha ?? {});
  return (
    <details open={aberto} onToggle={(e) => setAberto(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer items-center text-[12px] text-cinza underline underline-offset-4">
        {falta.length ? `Falta escrever: ${falta.join(", ")}` : ["Escrito", brl(card.aluguel), mobilia && NOMES_MOBILIA[mobilia].toLowerCase()].filter(Boolean).join(", ")}
      </summary>
      <fieldset className="rounded-[var(--radius-campo)] border border-linha p-3">
        <legend className="sr-only">Valores, mobília e regras do proprietário</legend>
        <Formulario grupos={CAMPOS} valor={card} onMuda={onMuda} />
      </fieldset>
    </details>
  );
}
