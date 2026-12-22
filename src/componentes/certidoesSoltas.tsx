"use client";
import { FolderInput } from "lucide-react";
import type { Partes } from "@/lib/documentos";
import { certidoesSoltas, dossieDe, dossieQueRecebe, levarAoDossie } from "@/lib/dossieLocacao";
import { novoId } from "@/lib/formato";
import { acao, useSarto } from "@/lib/store";
import { usePosso } from "./ficha";
import { Botao, Nota } from "./ui";

/** Certidões que ainda estão entre os documentos: um botão leva todas para o dossiê, e dá para desfazer */
export function CertidoesSoltas({ partes }: { partes: Partes }) {
  const documentos = useSarto((s) => s.dados.documentos);
  const dossies = useSarto((s) => s.dados.dossies);
  const { salvar, varios, remover, avisar, registrar } = acao();
  const grava = usePosso("dossies", true);
  const soltas = certidoesSoltas(documentos, partes);
  if (!grava || !soltas.length) return null;

  const levar = () => {
    const base = dossieQueRecebe(dossies, partes, novoId);
    if (!base) return;
    const antes = dossieDe(dossies, base.origemId ?? "");
    const { dossie, sairam } = levarAoDossie(soltas, base, novoId);
    salvar("dossies", dossie);
    for (const d of sairam) remover("documentos", d.id);
    registrar("Certidões", `levou ${sairam.length} ${sairam.length === 1 ? "certidão" : "certidões"} dos documentos para o dossiê de ${partes.imovel}`);
    avisar(`${sairam.length === 1 ? "1 certidão está" : `${sairam.length} certidões estão`} no dossiê`, "ok", () => {
      varios("documentos", sairam);
      if (antes) salvar("dossies", antes);
      else remover("dossies", dossie.id);
    });
  };
  return (
    <Nota>
      {soltas.length === 1 ? "1 certidão está" : `${soltas.length} certidões estão`} entre os documentos. O lugar delas é o dossiê, onde ficam a data, o resultado e a conferência.
      <Botao className="mt-2" pequeno icone={FolderInput} onClick={levar}>
        Levar para o dossiê
      </Botao>
    </Nota>
  );
}
