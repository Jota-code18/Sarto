"use client";
import { ZoomIn, ZoomOut } from "lucide-react";
import { useState } from "react";
import { Botao, cx } from "@/componentes/ui";
import type { PlantaNoSite } from "@/lib/siteLancamento";

const PERTO = 3;

/**
 * A planta do andar, do site da incorporadora, com o lugar da unidade ou da vaga marcado. A aproximação cresce em
 * volta da marca, então ela não sai do lugar nem cria rolagem.
 */
export function PlantaMarcada({ id, planta, x, y, rotulo }: { id: string; planta: PlantaNoSite; x: number; y: number; rotulo: string }) {
  const [perto, setPerto] = useState(false);
  const [estado, setEstado] = useState<"abre" | "pronta" | "falhou">("abre");
  if (estado === "falhou") return <p className="text-[13px] text-cinza">A planta não abriu agora. Feche e abra de novo para tentar.</p>;
  return (
    <figure>
      <div className="relative overflow-hidden rounded-[var(--radius-campo)] border border-linha bg-white" style={{ aspectRatio: `${planta.largura} / ${planta.altura}` }}>
        <img
          src={`/api/dados/site/planta?id=${encodeURIComponent(id)}&planta=${planta.i}`}
          alt={`Planta: ${planta.nome}, com ${rotulo} em destaque`}
          className={cx("size-full transition-transform duration-200 motion-reduce:transition-none", estado === "abre" && "opacity-0")}
          style={{ transform: perto ? `scale(${PERTO})` : undefined, transformOrigin: `${x}% ${y}%` }}
          onLoad={() => setEstado("pronta")}
          onError={() => setEstado("falhou")}
        />
        {estado === "abre" ? (
          <p className="absolute inset-0 grid place-items-center text-[13px] text-cinza" role="status">
            Abrindo a planta…
          </p>
        ) : (
          <span
            aria-hidden
            className="absolute size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-erro shadow-[0_0_0_2px_white]"
            style={{ left: `${x}%`, top: `${y}%` }}
          />
        )}
      </div>
      <figcaption className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[12px] text-cinza">
        <span>{planta.nome}. Planta do site da incorporadora.</span>
        <Botao pequeno tom="texto" icone={perto ? ZoomOut : ZoomIn} aria-pressed={perto} onClick={() => setPerto(!perto)}>
          {perto ? "Ver o andar todo" : "Aproximar"}
        </Botao>
      </figcaption>
    </figure>
  );
}
