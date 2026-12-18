"use client";
import { Download } from "lucide-react";
import Link from "next/link";
import { Botao, Busca, Cabecalho, Numero, Numeros, Tabela, Vazio } from "@/componentes/ui";
import { useBusca } from "@/componentes/busca";
import { br } from "@/lib/datas";
import { baixarArquivo, brl, brlInteiro, csv, semAcento } from "@/lib/formato";
import { useSarto } from "@/lib/store";

/** Vendas finalizadas na assinatura, no funil de contrato de venda */
export default function Vendidos() {
  const { dados } = useSarto();
  const [busca, setBusca] = useBusca("/vendidos");
  const nomeCor = (id: string) => dados.corretores.find((c) => c.id === id)?.nome ?? "";
  const todas = dados.vendas.filter((v) => v.finalizada).sort((x, y) => (y.finalizada?.em ?? "").localeCompare(x.finalizada?.em ?? ""));
  const lista = todas.filter((v) => !busca || semAcento(`${v.imovel} ${v.imovelCod} ${v.vendedor.nome} ${v.comprador.nome} ${nomeCor(v.corretorId)}`).includes(semAcento(busca)));
  const comissao = (v: (typeof todas)[number]) => (v.valor * v.comissaoPct) / 100;
  const ano = new Date().getFullYear().toString();
  const doAno = todas.filter((v) => v.finalizada?.em.startsWith(ano));

  const exportar = () =>
    baixarArquivo(
      "imoveis-vendidos.csv",
      csv([
        ["Imóvel", "Código", "Vendedor", "Comprador", "Corretor", "Valor", "Comissão", "Finalizada em"],
        ...lista.map((v) => [v.imovel, v.imovelCod, v.vendedor.nome, v.comprador.nome, nomeCor(v.corretorId), v.valor, comissao(v), br(v.finalizada?.em)]),
      ]),
      "text/csv;charset=utf-8",
    );

  return (
    <>
      <Cabecalho
        area="JURÍDICO VENDIDOS"
        titulo="Imóveis vendidos"
        texto="Vendas finalizadas na assinatura, no funil de contrato de venda. Pagamento, comissão e cartório seguem no card."
      >
        <Link className="inline-flex min-h-10 items-center underline underline-offset-4" href="/pos-venda/contrato">
          Abrir o quadro
        </Link>
        <Botao disabled={!lista.length} onClick={exportar}>
          <Download size={16} /> Baixar planilha
        </Botao>
      </Cabecalho>
      <Numeros>
        <Numero valor={todas.length} nome="Vendidos" />
        <Numero valor={doAno.length} nome={`Vendidos em ${ano}`} />
        <Numero valor={brlInteiro(doAno.reduce((a, v) => a + v.valor, 0))} nome={`VGV de ${ano}`} />
        <Numero valor={brlInteiro(doAno.reduce((a, v) => a + comissao(v), 0))} nome={`Comissão de ${ano}`} />
      </Numeros>
      {todas.length > 0 && (
        <div className="mb-3">
          <Busca valor={busca} onMuda={setBusca} placeholder="Buscar imóvel, pessoa ou corretor" />
        </div>
      )}
      {lista.length === 0 ? (
        <Vazio>
          {busca ? "Nenhuma venda com essa busca." : "Nenhum imóvel vendido ainda. A venda entra aqui quando é finalizada na assinatura, no funil de contrato de venda."}
        </Vazio>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <th>Imóvel</th>
              <th>Vendedor</th>
              <th>Comprador</th>
              <th>Corretor</th>
              <th className="n">Valor</th>
              <th className="n">Comissão</th>
              <th>Finalizada</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((v) => (
              <tr key={v.id}>
                <td>
                  <Link href={`/pos-venda/contrato?v=${v.id}`} className="inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline">
                    {v.imovel}
                  </Link>
                </td>
                <td>{v.vendedor.nome}</td>
                <td>{v.comprador.nome}</td>
                <td>{nomeCor(v.corretorId)}</td>
                <td className="n">{brl(v.valor, false)}</td>
                <td className="n">{brl(comissao(v), false)}</td>
                <td>
                  {br(v.finalizada?.em)}
                  <span className="block text-[12px] text-cinza">{v.finalizada?.por}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </>
  );
}
