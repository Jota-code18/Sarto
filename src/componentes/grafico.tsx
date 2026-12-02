"use client";
import { FileSpreadsheet, FileText, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { br } from "@/lib/datas";
import { baixarArquivo, brl, num, semAcento } from "@/lib/formato";
import type { Celula, ColunaGrafico, Fatia, Grafico } from "@/lib/graficosLocacao";
import { valorFatia } from "@/lib/graficosLocacao";
import { escreverXlsx } from "@/lib/planilha";
import { Botao, Cartao, Tabela } from "./ui";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const COR: Record<Fatia["tom"], string> = { ok: "bg-ok", atencao: "bg-alerta", fora: "bg-erro", neutro: "bg-carvao" };

const formatar = (c: ColunaGrafico, v: Celula | undefined) =>
  c.tipo === "dinheiro" ? brl(Number(v) || 0) : c.tipo === "data" ? br(v ? String(v) : "") : c.tipo === "numero" ? num(Number(v) || 0) : String(v ?? "");

const nomeArquivo = (t: string) =>
  semAcento(t)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Excel com o cabeçalho da tabela; dinheiro e número seguem como número, para somar */
async function baixarExcel(titulo: string, colunas: ColunaGrafico[], linhas: Record<string, Celula>[]) {
  const corpo = linhas.map((l) => colunas.map((c) => (c.tipo === "data" ? (l[c.k] ? br(String(l[c.k])) : "") : (l[c.k] ?? ""))));
  baixarArquivo(`${nomeArquivo(titulo)}.xlsx`, await escreverXlsx([colunas.map((c) => c.nome), ...corpo], titulo), XLSX);
}

/** Imprime só o trecho, para salvar em PDF pelo navegador */
function imprimirTrecho(el: HTMLElement | null) {
  if (!el) return;
  el.classList.add("trecho-impresso");
  document.body.classList.add("imprime-trecho");
  const fim = () => {
    el.classList.remove("trecho-impresso");
    document.body.classList.remove("imprime-trecho");
    window.removeEventListener("afterprint", fim);
  };
  window.addEventListener("afterprint", fim);
  window.print();
}

/** Chave estável para linhas que não têm id: o conteúdo, numerado quando se repete */
function chaves(linhas: Record<string, Celula>[]) {
  const vistos = new Map<string, number>();
  return linhas.map((l) => {
    const b = Object.values(l).join("|");
    const n = (vistos.get(b) ?? 0) + 1;
    vistos.set(b, n);
    return n > 1 ? `${b}#${n}` : b;
  });
}

/** Tabela com exportar em Excel e PDF; o título vai no arquivo e no papel */
export function TabelaExportavel({
  titulo,
  subtitulo,
  colunas,
  linhas,
  onFechar,
}: {
  titulo: string;
  subtitulo?: string;
  colunas: ColunaGrafico[];
  linhas: Record<string, Celula>[];
  onFechar?: () => void;
}) {
  const trecho = useRef<HTMLDivElement>(null);
  const ks = chaves(linhas);
  return (
    <div ref={trecho}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{titulo}</p>
          {subtitulo && <p className="text-[13px] text-cinza">{subtitulo}</p>}
        </div>
        <div className="nao-imprime flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-auto">
          <Botao pequeno disabled={!linhas.length} onClick={() => baixarExcel(titulo, colunas, linhas)}>
            <FileSpreadsheet size={15} aria-hidden /> Baixar Excel
          </Botao>
          <Botao pequeno disabled={!linhas.length} onClick={() => imprimirTrecho(trecho.current)}>
            <FileText size={15} aria-hidden /> Salvar PDF
          </Botao>
          {onFechar && (
            <Botao pequeno tom="texto" onClick={onFechar} aria-label="Fechar tabela">
              <X size={15} aria-hidden />
            </Botao>
          )}
        </div>
      </div>
      {linhas.length === 0 ? (
        <p className="text-[13px] text-cinza">Nenhum contrato nesta barra.</p>
      ) : (
        <Tabela>
          <thead>
            <tr>
              {colunas.map((c) => (
                <th key={c.k} className={c.tipo && c.tipo !== "data" ? "n" : undefined}>
                  {c.nome}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={ks[i]}>
                {colunas.map((c) => (
                  <td key={c.k} className={c.tipo && c.tipo !== "data" ? "n" : undefined}>
                    {formatar(c, l[c.k])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </div>
  );
}

/**
 * Barras que se clicam: a barra escolhida abre embaixo a tabela com os contratos que a formam.
 * O cartão ocupa a largura toda enquanto a tabela está aberta.
 */
export function GraficoClicavel({ g, contexto, className }: { g: Grafico; contexto: string; className?: string }) {
  const [sel, setSel] = useState<string | null>(null);
  const id = useId();
  const valores = g.fatias.map((f) => valorFatia(g, f));
  const max = Math.max(...valores, 0);
  const aberta = g.fatias.find((f) => f.id === sel);
  const rotulo = (f: Fatia, v: number) => (g.medida === "dinheiro" ? `${brl(v, false)} · ${f.linhas.length}` : num(v));
  return (
    <Cartao titulo={g.titulo} className={`${aberta ? "lg:col-span-2" : ""} ${className ?? ""}`}>
      {max <= 0 && !g.fatias.some((f) => f.linhas.length) ? (
        <p className="text-[13px] text-cinza">Nada para mostrar neste mês.</p>
      ) : (
        <ul className="-mx-2 space-y-0.5">
          {g.fatias.map((f, i) => {
            const v = valores[i];
            return (
              <li key={f.id}>
                <button
                  type="button"
                  aria-pressed={sel === f.id}
                  aria-controls={`${id}-tabela`}
                  onClick={() => setSel(sel === f.id ? null : f.id)}
                  className="block min-h-11 w-full rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-linho/70 aria-pressed:bg-linho"
                >
                  <span className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="truncate">{f.nome}</span>
                    <span className="whitespace-nowrap font-medium tabular-nums">{rotulo(f, v)}</span>
                  </span>
                  <span className="block h-2 overflow-hidden rounded-full bg-linha">
                    <span className={`block h-full rounded-full ${COR[f.tom]}`} style={{ width: `${max > 0 ? Math.max(v > 0 ? 1.5 : 0, (v / max) * 100) : 0}%` }} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div id={`${id}-tabela`} aria-live="polite">
        {aberta && (
          <div className="mt-4 border-t border-linha pt-4">
            <TabelaExportavel
              titulo={`${g.titulo}: ${aberta.nome}`}
              subtitulo={`${contexto} · ${aberta.linhas.length} ${aberta.linhas.length === 1 ? "linha" : "linhas"}${g.medida === "dinheiro" ? ` · ${brl(valorFatia(g, aberta))}` : ""}`}
              colunas={g.colunas}
              linhas={aberta.linhas}
              onFechar={() => setSel(null)}
            />
          </div>
        )}
      </div>
    </Cartao>
  );
}
