"use client";
import { Check, X } from "lucide-react";
import Link from "next/link";
import { aprovarRepasse } from "@/componentes/acoesLocacao";
import { useBusca } from "@/componentes/busca";
import { OutrosDoRepasse } from "@/componentes/outrosDoRepasse";
import { Botao, Busca, Cabecalho, Cartao, Selo, Vazio, Tabela } from "@/componentes/ui";
import { bate, daPessoa } from "@/lib/busca";
import { br, prazo } from "@/lib/datas";
import { mudouDepoisDeAprovar, partesDoRepasse } from "@/lib/donos";
import { emAberto } from "@/lib/fatura";
import { nomeConta } from "@/lib/financeiro";
import { brl, num } from "@/lib/formato";
import { pendenciasDe } from "@/lib/hoje";
import { dividirComissao } from "@/lib/juridico";
import { pode, quemPode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { Repasse } from "@/lib/tipos";

export default function Aprovacoes() {
  const { dados, regras, perfil } = useSarto();
  const { mudar, registrar, avisar, feito } = acao();
  const [q, setQ] = useBusca("/aprovacoes");
  const aprovarConta = (id: string) => {
    const c = dados.contasPagar.find((x) => x.id === id);
    if (!c) return;
    mudar("contasPagar", id, { aprovada: feito() });
    registrar("Financeiro", `aprovou o pagamento de ${nomeConta(c)}: ${brl(c.valor)}`);
    avisar("Pagamento aprovado");
  };
  const contrato = (id: string) => dados.contratos.find((c) => c.id === id);
  const doContrato = (id: string) => {
    const k = contrato(id);
    return k ? [k.codigo, k.imovel, ...daPessoa(k.proprietario), ...daPessoa(k.inquilino)] : [];
  };
  // aprovado, e depois o Pix ou a divisão mudou: volta para a fila, porque quem aprovou não viu o destino de agora
  const repasses = dados.repasses.filter((r) => (r.status === "calculado" || mudouDepoisDeAprovar(r, contrato(r.contratoId))) && bate(q, ...doContrato(r.contratoId)));
  const multas = dados.multas.filter((m) => m.status === "proposta" && bate(q, m.motivo, m.clausula, ...doContrato(m.contratoId)));
  const comissoes = dados.vendas.filter((v) => v.comissaoStatus === "enviada" && bate(q, v.imovel, v.imovelCod, ...daPessoa(v.vendedor), ...daPessoa(v.comprador)));
  const contasPagar = dados.contasPagar
    .filter((c) => !c.pagoEm && c.tipo !== "receber" && !c.aprovada && bate(q, c.fornecedor, c.descricao, c.categoria, c.documento))
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const outras = pendenciasDe(perfil, dados, regras).filter((p) => p.aprovar && p.href !== "/aprovacoes" && bate(q, p.texto));
  const totalRep = repasses.reduce((a, r) => a + r.liquido, 0);

  const aprovar = (rs: Repasse[]) => {
    for (const r of rs) aprovarRepasse(r);
    avisar(rs.length === 1 ? "Repasse aprovado" : `${rs.length} repasses aprovados`);
  };

  return (
    <>
      <Cabecalho area="GESTÃO APROVAÇÕES" titulo="Aprovações" texto="Dinheiro, contrato e conteúdo só andam com o sim de quem responde por eles." />
      <div className="mb-5">
        <Busca valor={q} onMuda={setQ} placeholder="Imóvel, pessoa ou fornecedor" />
      </div>
      <div className="space-y-5">
        <Cartao
          titulo={`Repasses (${repasses.length})`}
          acao={
            repasses.length > 1 && pode(perfil, "repasse") ? (
              <Botao pequeno onClick={() => aprovar(repasses)} icone={Check}>
                Aprovar todos: {brl(totalRep)}
              </Botao>
            ) : undefined
          }
        >
          {repasses.length === 0 ? (
            <p className="text-cinza">Nenhum repasse pendente de aprovação.</p>
          ) : (
            <Tabela className="md:min-w-[720px]">
              <thead>
                <tr>
                  <th>Proprietário</th>
                  <th>Imóvel</th>
                  <th className="n">Aluguel</th>
                  <th className="n">Taxa</th>
                  <th className="n">Outros</th>
                  <th className="n">Líquido</th>
                  <th>Previsto</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {repasses.map((r) => {
                  const k = contrato(r.contratoId);
                  const partes = k && r.liquido > 0 ? partesDoRepasse(r, k) : [];
                  const mudou = mudouDepoisDeAprovar(r, k);
                  return (
                    <tr key={r.id}>
                      <td>
                        <span className="block">
                          <span className="font-medium">{k?.proprietario.nome}</span>
                          {/* quem aprova vê para onde o dinheiro vai */}
                          {partes.map((p) => (
                            <span key={p.id} className="block text-[12px] text-cinza">
                              {partes.length > 1 && `${p.nome}: ${brl(p.valor)}, `}
                              {[p.pix && `Pix ${p.pix}`, p.conta].filter(Boolean).join(", ") || "sem conta nem Pix no contrato"}
                            </span>
                          ))}
                          {mudou && (
                            <span className="block text-[13px] text-erro">
                              O destino mudou depois da aprovação, por {k?.pixMudou?.por}. Confirme com o proprietário por telefone.
                            </span>
                          )}
                        </span>
                      </td>
                      <td>{k?.imovel}</td>
                      <td className="n">{brl(r.bruto)}</td>
                      <td className="n">
                        {brl(r.taxa)} <span className="text-cinza">({num(r.taxaPct)}%)</span>
                      </td>
                      <td className="n">
                        <OutrosDoRepasse r={r} c={dados.cobrancas.find((x) => x.contratoId === r.contratoId && x.comp === r.comp)} />
                      </td>
                      <td className="n font-semibold">{brl(r.liquido)}</td>
                      <td>
                        {br(r.previsto)} <span className="text-[12px] text-cinza">{prazo(r.previsto)}</span>
                      </td>
                      <td>
                        <Botao
                          pequeno
                          tom="cheio"
                          disabled={!pode(perfil, "repasse")}
                          title={pode(perfil, "repasse") ? undefined : `Quem aprova: ${quemPode("repasse")}`}
                          onClick={() => aprovar([r])}
                          icone={Check}
                        >
                          {mudou ? "Aprovar de novo" : "Aprovar"}
                        </Botao>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabela>
          )}
        </Cartao>

        <Cartao titulo={`Comissões (${comissoes.length})`}>
          {comissoes.length === 0 ? (
            <p className="text-cinza">Nenhum relatório de comissão enviado.</p>
          ) : (
            comissoes.map((v) => {
              const c = dividirComissao(v, regras, dados.corretores.find((x) => x.id === v.corretorId)?.nome ?? "");
              return (
                <div key={v.id} className="border-t border-linha py-3 first:border-0 first:pt-0">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{v.imovel}</p>
                      <p className="text-[13px] text-cinza">
                        Venda de {brl(v.valor)}, comissão de {num(v.comissaoPct)}% = {brl(c.total)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Link href={`/pos-venda?v=${v.id}`} className="inline-flex min-h-9 items-center px-2 text-[13px] underline underline-offset-4">
                        Ver venda
                      </Link>
                      <Botao
                        pequeno
                        tom="cheio"
                        disabled={!pode(perfil, "comissao")}
                        falta={!c.valido && "A soma dos participantes passa de 100%: reveja na venda."}
                        title={pode(perfil, "comissao") ? undefined : `Quem aprova: ${quemPode("comissao")}`}
                        onClick={() => {
                          mudar("vendas", v.id, { comissaoStatus: "aprovada", comissaoAprovada: feito(), checklist: { ...v.checklist, ok: feito() } });
                          registrar("Comissão", `aprovou comissão de ${brl(c.total)} (${v.imovel})`);
                          avisar("Comissão aprovada. Falta a Verônica lançar.");
                        }}
                      >
                        Dar OK
                      </Botao>
                    </div>
                  </div>
                  <ul className="mt-2 grid gap-x-8 gap-y-1 text-[13px] sm:grid-cols-2">
                    {c.linhas.map((l) => (
                      <li key={l.nome + l.papel} className="flex justify-between gap-3">
                        <span>
                          {l.nome} <span className="text-cinza">{l.papel}</span>
                        </span>
                        <span className="tabular-nums">
                          {num(l.pct)}% · {brl(l.valor)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {!c.valido && <Selo tom="erro">A divisão passa de 100%</Selo>}
                </div>
              );
            })
          )}
        </Cartao>

        <Cartao
          titulo={`Contas a pagar (${contasPagar.length})`}
          acao={
            contasPagar.length > 1 && pode(perfil, "pagamento") ? (
              <Botao
                pequeno
                onClick={() => {
                  for (const c of contasPagar) aprovarConta(c.id);
                }}
                icone={Check}
              >
                Aprovar todas: {brl(contasPagar.reduce((a, c) => a + c.valor, 0))}
              </Botao>
            ) : undefined
          }
        >
          {contasPagar.length === 0 ? (
            <p className="text-cinza">Nenhuma conta a pagar pendente de aprovação.</p>
          ) : (
            <Tabela className="md:min-w-[640px]">
              <thead>
                <tr>
                  <th>Fornecedor</th>
                  <th>Categoria</th>
                  <th>Vencimento</th>
                  <th className="n">Valor</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {contasPagar.map((c) => (
                  <tr key={c.id}>
                    <td className="font-medium">
                      {nomeConta(c)}
                      {c.descricao && <span className="block text-[12px] font-normal text-cinza">{c.descricao}</span>}
                    </td>
                    <td>
                      {c.categoria}
                      <span className="block text-[12px] text-cinza">{c.secao === "locacao" ? "Locação" : "Geral"}</span>
                    </td>
                    <td>
                      {br(c.vencimento)} <span className="text-[12px] text-cinza">{prazo(c.vencimento)}</span>
                    </td>
                    <td className="n font-semibold">{brl(c.valor)}</td>
                    <td>
                      <Botao
                        pequeno
                        tom="cheio"
                        disabled={!pode(perfil, "pagamento")}
                        title={pode(perfil, "pagamento") ? undefined : `Quem aprova: ${quemPode("pagamento")}`}
                        onClick={() => aprovarConta(c.id)}
                        icone={Check}
                      >
                        Aprovar
                      </Botao>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          )}
        </Cartao>

        <Cartao titulo={`Multas propostas (${multas.length})`}>
          {multas.length === 0 ? (
            <p className="text-cinza">Nenhuma multa proposta.</p>
          ) : (
            <ul className="divide-y divide-linha">
              {multas.map((m) => {
                const k = contrato(m.contratoId);
                const decidir = (status: "aprovada" | "recusada") => {
                  mudar("multas", m.id, { status, decisao: feito() });
                  registrar("Locação", `${status === "aprovada" ? "aprovou" : "recusou"} multa de ${brl(m.valor)} (${k?.imovel ?? ""})`);
                  if (status === "aprovada") {
                    const c = dados.cobrancas.filter((x) => x.contratoId === m.contratoId && emAberto(x)).sort((a, b) => a.vencimento.localeCompare(b.vencimento))[0];
                    if (c) {
                      mudar("cobrancas", c.id, { extra: c.extra + m.valor, extraMotivo: [c.extraMotivo, `Multa: ${m.motivo}`].filter(Boolean).join("; ") });
                      avisar("Multa aprovada e somada à próxima cobrança em aberto");
                    } else avisar("Multa aprovada. Não há cobrança em aberto: some na próxima.");
                  } else avisar("Multa recusada");
                };
                return (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium">
                        {k?.inquilino.nome}: {brl(m.valor)}
                      </p>
                      <p className="text-[13px] text-cinza">
                        {m.motivo} ({m.clausula}). {k?.imovel}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Botao pequeno disabled={!pode(perfil, "multa")} onClick={() => decidir("recusada")} icone={X}>
                        Recusar
                      </Botao>
                      <Botao pequeno tom="cheio" disabled={!pode(perfil, "multa")} onClick={() => decidir("aprovada")} icone={Check}>
                        Aprovar
                      </Botao>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Cartao>

        {outras.length > 0 && (
          <Cartao titulo="Nas outras telas">
            <ul className="divide-y divide-linha">
              {outras.map((p) => (
                <li key={p.id}>
                  <Link href={p.href} className="flex items-center justify-between gap-3 py-2 hover:underline">
                    <span>
                      {p.texto} <span className="text-[13px] text-cinza">{p.detalhe}</span>
                    </span>
                    <Selo>{p.area}</Selo>
                  </Link>
                </li>
              ))}
            </ul>
          </Cartao>
        )}
        {repasses.length + comissoes.length + contasPagar.length + multas.length + outras.length === 0 && <Vazio>{q ? `Nada para aprovar com “${q}”.` : "Tudo aprovado."}</Vazio>}
      </div>
    </>
  );
}
