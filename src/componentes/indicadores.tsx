"use client";
import { Check } from "lucide-react";
import type { Contrato } from "@/lib/tipos";
import { type Grafico, porContrato } from "@/lib/graficosLocacao";
import type { Estado, GrupoRelatorio, Relatorio } from "@/lib/relatorioLocacao";
import { GraficoClicavel } from "./grafico";
import { Cartao, Selo, type Tom } from "./ui";

const TOM: Record<Estado, Tom> = { ok: "ok", atencao: "alerta", fora: "erro", sem_dado: "neutro" };
const ROTULO: Record<Estado, string> = { ok: "No lugar", atencao: "Atenção", fora: "Fora do lugar", sem_dado: "Sem dado" };

/** Contratos com ponto fora do lugar e os que estão em ordem, no recorte recebido */
export function PontosDoMes({ r, contratos }: { r: Relatorio; contratos: Contrato[] }) {
  const pc = porContrato(r, contratos);
  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <Cartao titulo={`Fora do lugar · ${pc.fora.length} ${pc.fora.length === 1 ? "contrato" : "contratos"}`}>
        {pc.fora.length === 0 ? (
          <p className="text-[13px] text-cinza">Nada fora do lugar neste mês.</p>
        ) : (
          <ul className="divide-y divide-linha text-[13px]">
            {pc.fora.map((c) => (
              <li key={c.id}>
                <details>
                  <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate font-medium">{c.imovel}</span>
                    <span className="flex shrink-0 gap-1">
                      {c.fora > 0 && <Selo tom="erro">{c.fora} agir</Selo>}
                      {c.atencao > 0 && <Selo tom="alerta">{c.atencao} olhar</Selo>}
                    </span>
                  </summary>
                  <ul className="mb-2 list-disc space-y-0.5 pl-5 text-cinza">
                    {c.itens.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
      <Cartao titulo={`Em ordem · ${pc.certos.length} ${pc.certos.length === 1 ? "contrato" : "contratos"}`}>
        {pc.certos.length === 0 ? (
          <p className="text-[13px] text-cinza">Todo contrato ativo tem algum ponto para olhar neste mês.</p>
        ) : (
          <details className="text-[13px]">
            <summary className="flex min-h-11 cursor-pointer items-center">Ver os contratos sem nenhum ponto</summary>
            <p className="pb-2 text-cinza">{pc.certos.join(" · ")}</p>
          </details>
        )}
        {r.certo.length > 0 && (
          <ul className="mt-2 space-y-1 border-t border-linha pt-3 text-[13px]">
            {r.certo.map((c) => (
              <li key={c.texto} className="flex items-start gap-2">
                <Check size={14} strokeWidth={2.4} className="mt-0.5 shrink-0 text-ok" aria-hidden />
                <span>{c.texto}</span>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}

/** Um bloco por grupo: gráficos clicáveis e indicadores com a meta */
export function GruposDoMes({ r, graficos, grupos, contexto }: { r: Relatorio; graficos: Grafico[]; grupos: GrupoRelatorio[]; contexto: string }) {
  return grupos.map((gr) => {
    const lista = r.indicadores.filter((i) => i.grupo === gr);
    const dele = graficos.filter((x) => x.grupo === gr);
    return (
      <section key={gr} className="mt-9">
        <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide">{gr}</h2>
        {dele.length > 0 && (
          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            {dele.map((x) => (
              <GraficoClicavel key={x.id} g={x} contexto={contexto} />
            ))}
          </div>
        )}
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {lista.map((i) => (
            <li key={i.id} className="flex flex-col rounded-2xl border border-linha bg-giz p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium leading-snug">{i.nome}</p>
                <Selo tom={TOM[i.estado]}>{ROTULO[i.estado]}</Selo>
              </div>
              <p className="mt-2 text-[17px] font-semibold tabular-nums leading-snug">{i.valor}</p>
              <p className="mt-auto pt-3 text-[12px] text-cinza">
                Meta: {i.meta}
                <span className="block">{i.conta}</span>
              </p>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}
