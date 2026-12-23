"use client";
import { Download } from "lucide-react";
import { Botao, Tabela, Vazio } from "@/componentes/ui";
import { brCompLongo } from "@/lib/datas";
import { type LinhaFatura, mapaPorCategoria } from "@/lib/fatura";
import { baixarArquivo, brl, csv } from "@/lib/formato";

const valor = (v: number) => (v ? brl(v) : "—");

/** O mês por categoria: quanto o locatário paga, quanto vai para o proprietário e quanto fica com a Sarto */
export function Mapa({ comp, faturas }: { comp: string; faturas: LinhaFatura[][] }) {
  const m = mapaPorCategoria(faturas);
  if (!m.linhas.length) return <Vazio>O mapa junta as faturas do mês por categoria. Gere as cobranças de {brCompLongo(comp)} para ver.</Vazio>;
  const planilha = () =>
    baixarArquivo(
      `mapa-de-cobrancas-${comp}.csv`,
      csv([["Categoria", "Locatário paga", "Locador recebe", "Sarto fica com"], ...[...m.linhas, m.total].map((l) => [l.categoria, l.locatario, l.locador, l.intermediador])]),
      "text/csv;charset=utf-8",
    );
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-[13px] text-cinza">
          {faturas.length} {faturas.length === 1 ? "fatura" : "faturas"} de {brCompLongo(comp)}, pagas e em aberto, sem as canceladas. Em cada linha, o que o locatário paga é a
          soma do que os outros dois recebem.
        </p>
        <Botao pequeno icone={Download} onClick={planilha}>
          Baixar planilha
        </Botao>
      </div>
      <Tabela>
        <thead>
          <tr>
            <th>Categoria</th>
            <th className="n">Locatário paga</th>
            <th className="n">Locador recebe</th>
            <th className="n">Sarto fica com</th>
          </tr>
        </thead>
        <tbody>
          {m.linhas.map((l) => (
            <tr key={l.categoria}>
              <td className="font-medium">{l.categoria}</td>
              <td className="n">{valor(l.locatario)}</td>
              <td className="n">{valor(l.locador)}</td>
              <td className="n">{valor(l.intermediador)}</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td>Total</td>
            <td className="n">{brl(m.total.locatario)}</td>
            <td className="n">{brl(m.total.locador)}</td>
            <td className="n">{brl(m.total.intermediador)}</td>
          </tr>
        </tbody>
      </Tabela>
    </>
  );
}
