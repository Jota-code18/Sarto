"use client";
import { SlidersHorizontal } from "lucide-react";
import { useId, useState } from "react";
import { CampoNumero, Dinheiro } from "@/componentes/formulario";
import { Botao, Busca, Escolha } from "@/componentes/ui";
import { alcanceDosFiltros, type FiltroEspelho, filtrosAMais, opcoes, SITUACOES, type SituacaoNoEspelho } from "@/lib/espelho";
import { num } from "@/lib/formato";
import type { Empreendimento } from "@/lib/tipos";

const area = (v: number) => num(v, Number.isInteger(v) ? 0 : 2);
const nomeDoAndar = (n: number) => (n ? `${n}º` : "Térreo");
const TITULO = "mb-1 block text-[12px] font-medium";

/** Os filtros mais usados à vista; andar, varanda, situação e qual valor conta ficam em "Mais filtros" */
export function FiltrosDoEspelho({
  e,
  filtro,
  onMuda,
  q,
  onBusca,
  onLimpar,
}: {
  e: Empreendimento;
  filtro: FiltroEspelho;
  onMuda: (f: FiltroEspelho) => void;
  q: string;
  onBusca: (q: string) => void;
  /** só quando há filtro em uso */
  onLimpar?: () => void;
}) {
  const id = useId();
  const [mais, setMais] = useState(false);
  const muda = (p: Partial<FiltroEspelho>) => onMuda({ ...filtro, ...p });
  const tem = alcanceDosFiltros(e);
  const blocos = e.tabela?.blocos ?? [];
  const colunas = blocos[filtro.bloco]?.colunas ?? [];
  const usados = filtrosAMais(filtro);
  const andar = (campo: "andarDe" | "andarAte", rotulo: string) => (
    <Escolha
      rotulo={rotulo}
      valor={filtro[campo] === null ? "" : String(filtro[campo])}
      onMuda={(v) => muda({ [campo]: v === "" ? null : Number(v) })}
      opcoes={[{ id: "", nome: "Qualquer" }, ...tem.andares.map((n) => ({ id: String(n), nome: nomeDoAndar(n) }))]}
    />
  );

  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Busca valor={q} onMuda={onBusca} placeholder="Buscar unidade, tipologia ou vista" />
        <div className="flex gap-2 max-sm:w-full">
          <Escolha
            rotulo="Tipologia"
            valor={filtro.tipologia}
            onMuda={(tipologia) => muda({ tipologia })}
            opcoes={[{ id: "", nome: "Tipologias" }, ...opcoes(e, "tipologia").map((t) => ({ id: t, nome: t }))]}
          />
          <Escolha
            rotulo="Vista"
            valor={filtro.vista}
            onMuda={(vista) => muda({ vista })}
            opcoes={[{ id: "", nome: "Vistas" }, ...opcoes(e, "vista").map((t) => ({ id: t, nome: t }))]}
          />
        </div>
        {tem.areaMax > tem.areaMin && (
          <fieldset className="flex min-h-11 items-center gap-2 text-[14px]">
            <legend className="sr-only">Metragem</legend>
            <span aria-hidden>Metragem</span>
            <CampoNumero id={`${id}-area-de`} rotulo="Metragem de" className="w-18" placeholder={area(tem.areaMin)} valor={filtro.areaDe} onMuda={(areaDe) => muda({ areaDe })} />
            <span aria-hidden>a</span>
            <CampoNumero
              id={`${id}-area-ate`}
              rotulo="Metragem até"
              className="w-18"
              placeholder={area(tem.areaMax)}
              valor={filtro.areaAte}
              onMuda={(areaAte) => muda({ areaAte })}
            />
            <span aria-hidden>m²</span>
          </fieldset>
        )}
        <label className="flex min-h-11 items-center gap-2 text-[14px]" htmlFor={`${id}-valor-ate`}>
          {filtro.coluna ? colunas[filtro.coluna] : "Valor"} até
          <Dinheiro id={`${id}-valor-ate`} valor={filtro.valorAte} onMuda={(valorAte) => muda({ valorAte })} className="w-36" />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-[14px]">
          <input type="checkbox" className="size-4" checked={filtro.situacao === "livre"} onChange={(x) => muda({ situacao: x.target.checked ? "livre" : "" })} />
          Só livres
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Botao icone={SlidersHorizontal} aria-expanded={mais} aria-controls={`${id}-mais`} onClick={() => setMais(!mais)}>
            {usados ? `Mais filtros (${usados})` : "Mais filtros"}
          </Botao>
          {onLimpar && (
            <Botao tom="texto" onClick={onLimpar}>
              Limpar
            </Botao>
          )}
        </div>
      </div>

      <div id={`${id}-mais`} hidden={!mais} className="rounded-lg border border-linha p-4">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          {tem.andares.length > 1 && (
            <fieldset className="max-sm:w-full">
              <legend className={TITULO}>Andar</legend>
              <div className="flex items-center gap-2 text-[14px]">
                {andar("andarDe", "Andar de")}
                <span aria-hidden>a</span>
                {andar("andarAte", "Andar até")}
              </div>
            </fieldset>
          )}
          {tem.varanda && (
            <div className="max-sm:w-full">
              <span className={TITULO} aria-hidden>
                Varanda
              </span>
              <Escolha
                className="max-sm:w-full"
                rotulo="Varanda"
                valor={filtro.varanda}
                onMuda={(varanda) => muda({ varanda })}
                opcoes={[
                  { id: "", nome: "Com ou sem" },
                  { id: "com", nome: "Com varanda" },
                  { id: "sem", nome: "Sem varanda" },
                ]}
              />
            </div>
          )}
          <div className="max-sm:w-full">
            <span className={TITULO} aria-hidden>
              Situação
            </span>
            <Escolha<SituacaoNoEspelho | "">
              className="max-sm:w-full"
              rotulo="Situação"
              valor={filtro.situacao}
              onMuda={(situacao) => muda({ situacao })}
              opcoes={[{ id: "", nome: "Todas" }, ...(["livre", "reservada", "vendida", "indisponivel"] as const).map((s) => ({ id: s, nome: SITUACOES[s] }))]}
            />
          </div>
          {blocos.length > 1 && (
            <div className="max-sm:w-full">
              <span className={TITULO} aria-hidden>
                Vaga no preço
              </span>
              <Escolha
                className="max-sm:w-full"
                rotulo="Vaga no preço"
                valor={String(filtro.bloco)}
                onMuda={(b) => muda({ bloco: Number(b), coluna: blocos[Number(b)]?.colunas[filtro.coluna] ? filtro.coluna : 0 })}
                opcoes={blocos.map((b, i) => ({ id: String(i), nome: b.nome }))}
              />
            </div>
          )}
          {colunas.length > 1 && (
            <div className="max-sm:w-full">
              <span className={TITULO} aria-hidden>
                Filtrar o valor por
              </span>
              <Escolha
                className="max-sm:w-full"
                rotulo="Filtrar o valor por"
                valor={String(filtro.coluna)}
                onMuda={(c) => muda({ coluna: Number(c), valorDe: 0, valorAte: 0 })}
                opcoes={colunas.map((c, i) => ({ id: String(i), nome: c || `Coluna ${i + 1}` }))}
              />
            </div>
          )}
          <div className="max-sm:w-full">
            <label className={TITULO} htmlFor={`${id}-valor-de`}>
              Valor a partir de
            </label>
            <Dinheiro id={`${id}-valor-de`} valor={filtro.valorDe} onMuda={(valorDe) => muda({ valorDe })} className="sm:w-36" />
          </div>
        </div>
      </div>
    </div>
  );
}
