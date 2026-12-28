"use client";
import { Download } from "lucide-react";
import { useMemo, useState } from "react";
import { useBusca } from "@/componentes/busca";
import { Botao, Busca, Cabecalho, Escolha, estiloBotao, Numero, Numeros, Vazio, Tabela } from "@/componentes/ui";
import { hoje } from "@/lib/datas";
import { entraNaDimob, linhasDimob, planilhaDimob } from "@/lib/dimob";
import { arred, baixarArquivo, brl, csv, mascaraDoc, semAcento } from "@/lib/formato";
import { useSarto } from "@/lib/store";
import { bate } from "@/lib/busca";
import { semInquilino } from "@/lib/locacao";

export default function Obrigacoes() {
  const { dados } = useSarto();
  const anos = [...new Set([...dados.repasses.map((r) => r.comp.slice(0, 4)), hoje().slice(0, 4)])].sort().reverse();
  const [ano, setAno] = useState(anos[0]);

  const linhas = useMemo(() => linhasDimob(dados.contratos, dados.cobrancas, dados.repasses, ano), [dados, ano]);
  const fora = dados.contratos.filter((k) => k.status !== "encerrado" && !semInquilino(k) && !entraNaDimob(k));
  const donos = useMemo(() => {
    const m = new Map<string, { nome: string; doc: string; bruto: number; taxa: number; imposto: number; n: number }>();
    for (const l of linhas) {
      const c = semAcento(l.dono.nome);
      const x = m.get(c) ?? { nome: l.dono.nome, doc: l.dono.doc, bruto: 0, taxa: 0, imposto: 0, n: 0 };
      m.set(c, { ...x, bruto: arred(x.bruto + l.total.aluguel), taxa: arred(x.taxa + l.total.comissao), imposto: arred(x.imposto + l.total.imposto), n: x.n + 1 });
    }
    return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome));
  }, [linhas]);
  // imóvel de dois donos tem duas linhas, mas a pendência é do contrato
  const faltas = linhas.filter((l, i) => l.pendencias.length && linhas.findIndex((x) => x.contrato.id === l.contrato.id) === i);
  const [q, setQ] = useBusca("/locacao/obrigacoes");
  const donosVistos = donos.filter((d) => bate(q, d.nome, d.doc));

  const dimob = () => baixarArquivo(`dimob-${ano}.csv`, csv(planilhaDimob(linhas)), "text/csv;charset=utf-8");

  return (
    <>
      <Cabecalho
        area="LOCAÇÃO OBRIGAÇÕES"
        titulo="Informe e DIMOB"
        texto="Sai do que os inquilinos pagaram no ano, mês a mês: aluguel do proprietário, comissão da Sarto e IR retido. Entra cada contrato marcado com Incluir na DIMOB. A planilha vai para o contador, que transmite."
      >
        <Escolha rotulo="Ano" valor={ano} onMuda={setAno} opcoes={anos.map((a) => ({ id: a, nome: a }))} />
        <Botao tom="cheio" onClick={dimob} disabled={!linhas.length} icone={Download}>
          Baixar base da DIMOB
        </Botao>
      </Cabecalho>
      <Numeros>
        <Numero
          valor={brl(
            donos.reduce((a, d) => a + d.bruto, 0),
            false,
          )}
          nome="Aluguéis recebidos"
        />
        <Numero
          valor={brl(
            donos.reduce((a, d) => a + d.taxa, 0),
            false,
          )}
          nome="Taxas da Sarto"
        />
        <Numero valor={donos.length} nome="Proprietários" />
        <Numero valor={faltas.length} nome="Contratos com dado pendente" />
      </Numeros>
      {faltas.length > 0 && (
        <section className="mb-6" aria-labelledby="dimob-faltas">
          <h2 id="dimob-faltas" className="mb-2 text-[15px] font-semibold">
            Antes de enviar, complete {faltas.length === 1 ? "1 contrato" : `${faltas.length} contratos`}
          </h2>
          <ul className="divide-y divide-linha rounded-[var(--radius-cartao)] border border-linha bg-giz">
            {faltas.map((l) => (
              <li key={l.contrato.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-[13px]">
                <a className="font-medium underline-offset-4 hover:underline" href={`/locacao?c=${encodeURIComponent(l.contrato.id)}`}>
                  {l.contrato.codigo} {l.contrato.imovel}
                </a>
                <span className="text-cinza">{l.pendencias.join(" · ")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {fora.length > 0 && (
        <p className="mb-5 text-[13px] text-cinza">
          {fora.length === 1 ? "1 contrato ativo está" : `${fora.length} contratos ativos estão`} fora da DIMOB (intermediação ou desmarcado no contrato).
        </p>
      )}
      {donos.length > 0 && (
        <div className="mb-4">
          <Busca valor={q} onMuda={setQ} placeholder="Proprietário ou CPF/CNPJ" />
        </div>
      )}
      {donos.length === 0 ? (
        <Vazio>Nenhum aluguel recebido em {ano}.</Vazio>
      ) : donosVistos.length === 0 ? (
        <Vazio>Nenhum proprietário com “{q}”.</Vazio>
      ) : (
        <Tabela className="md:min-w-[640px]">
          <thead>
            <tr>
              <th>Proprietário</th>
              <th>Documento</th>
              <th className="n">Imóveis</th>
              <th className="n">Aluguéis</th>
              <th className="n">Taxas</th>
              <th className="n">IR retido</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {donosVistos.map((d) => (
              <tr key={d.nome}>
                <td className="font-medium">{d.nome}</td>
                <td>{mascaraDoc(d.doc) || "—"}</td>
                <td className="n">{d.n}</td>
                <td className="n">{brl(d.bruto)}</td>
                <td className="n">{brl(d.taxa)}</td>
                <td className="n">{d.imposto ? brl(d.imposto) : "—"}</td>
                <td className="text-right">
                  <a className={estiloBotao("linha", true)} href={`/imprimir?tipo=informe&ano=${ano}&dono=${encodeURIComponent(d.nome)}`} target="_blank" rel="noreferrer">
                    Informe
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </>
  );
}
