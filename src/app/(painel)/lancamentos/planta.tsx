"use client";
import { ZoomIn, ZoomOut } from "lucide-react";
import { useState } from "react";
import { Botao, cx } from "@/componentes/ui";
import type { PlantaNoSite } from "@/lib/siteLancamento";

/** Quanto a planta cresce: a unidade ocupa boa parte do quadro e ainda aparece inteira, com o que está em volta */
const PERTO = 2.5;
const MOVE = "transition-transform duration-200 motion-reduce:transition-none";

/**
 * A planta do andar, do site da incorporadora, com o lugar da unidade ou da vaga marcado. Ao aproximar, a marca
 * vai para o meio do quadro, mesmo quando fica na beira da planta; o que sobra é o fundo branco.
 */
export function PlantaMarcada({ id, planta, x, y, rotulo }: { id: string; planta: PlantaNoSite; x: number; y: number; rotulo: string }) {
  const [perto, setPerto] = useState(false);
  const [estado, setEstado] = useState<"abre" | "pronta" | "falhou">("abre");
  if (estado === "falhou") return <p className="text-[13px] text-cinza">A planta não abriu agora. Feche e abra de novo para tentar.</p>;
  return (
    <figure>
      <div className="relative overflow-hidden rounded-[var(--radius-campo)] border border-linha bg-white" style={{ aspectRatio: `${planta.largura} / ${planta.altura}` }}>
        <div
          className={cx("absolute inset-0 origin-top-left", MOVE)}
          style={{ transform: perto ? `translate(${50 - x * PERTO}%, ${50 - y * PERTO}%) scale(${PERTO})` : "translate(0%, 0%) scale(1)" }}
        >
          <img
            src={`/api/dados/site/planta?id=${encodeURIComponent(id)}&planta=${planta.i}`}
            alt={`Planta: ${planta.nome}, com ${rotulo} em destaque`}
            className={cx("size-full", estado === "abre" && "opacity-0")}
            onLoad={() => setEstado("pronta")}
            onError={() => setEstado("falhou")}
          />
          {estado === "pronta" && (
            <span
              aria-hidden
              className={cx("absolute size-7 rounded-full border-[3px] border-erro shadow-[0_0_0_2px_white]", MOVE)}
              // a marca não cresce com a planta, para não cobrir a unidade
              style={{ left: `${x}%`, top: `${y}%`, transform: `translate(-50%, -50%) scale(${perto ? 1 / PERTO : 1})` }}
            />
          )}
        </div>
        {estado === "abre" && (
          <p className="absolute inset-0 grid place-items-center text-[13px] text-cinza" role="status">
            Abrindo a planta…
          </p>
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
