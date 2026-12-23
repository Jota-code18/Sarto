"use client";
import { FileText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { emailsDe } from "@/lib/contatos";
import { br, brCompLongo, competencia, hoje } from "@/lib/datas";
import { descontoDoDono } from "@/lib/encargos";
import { emAberto, LADOS, nomeDaLinha, parteDaFatura, previsaoDeEmissao, textoCancelada, valorDaFatura } from "@/lib/fatura";
import { brl } from "@/lib/formato";
import { podeReter } from "@/lib/irrf";
import { acrescimos, irrfDaFatura, linhasCompletas, type SituacaoCobranca, situacao, totalCobranca } from "@/lib/locacao";
import { acao, useSarto } from "@/lib/store";
import type { Cobranca, LadoFatura } from "@/lib/tipos";
import { cancelarFatura, reativarFatura } from "./acoesLocacao";
import { BoletosDaFatura } from "./boletos";
import { EmailsEnviados } from "./emails";
import { usePosso } from "./ficha";
import { Dinheiro } from "./formulario";
import { LancamentosContrato } from "./lancamentosContrato";
import { Botao, Confirmar, cx, estiloBotao, Gaveta, Nota, Selo, Tabela, type Tom } from "./ui";

export const SITUACAO_FATURA: Record<SituacaoCobranca, { nome: string; tom: Tom }> = {
  paga: { nome: "Paga", tom: "ok" },
  a_vencer: { nome: "A vencer", tom: "neutro" },
  vence_hoje: { nome: "Vence hoje", tom: "alerta" },
  atrasada: { nome: "Em atraso", tom: "erro" },
  cancelada: { nome: "Cancelada", tom: "neutro" },
};
const TITULO: Record<LadoFatura, string> = { locatario: "Locatário paga", locador: "Locador recebe", intermediador: "Sarto fica com" };

/** A fatura inteira: o que cada parte paga e recebe, os lançamentos, o boleto e os e-mails */
export function GavetaFatura({ id, onFecha, onBaixa }: { id: string | null; onFecha: () => void; onBaixa?: (c: Cobranca) => void }) {
  const { dados, regras } = useSarto();
  const podeMudar = usePosso("cobrancas", true);
  const { salvar, avisar } = acao();
  const [cancela, setCancela] = useState<{ motivo: string } | null>(null);
  const [indo, setIndo] = useState(false);
  const c = dados.cobrancas.find((x) => x.id === id);
  const k = c && dados.contratos.find((x) => x.id === c.contratoId);
  if (!c || !k) return null;

  const s = situacao(c);
  const aberta = emAberto(c);
  const conta = dados.contasInquilino.find((x) => x.contratoId === k.id && x.comp === c.comp);
  const repasse = dados.repasses.find((r) => r.contratoId === k.id && r.comp === c.comp);
  const linhas = linhasCompletas(c, k, regras, repasse, conta);
  const contas = linhas.filter((l) => l.id === "encargos" || l.id === "inclusos").reduce((a, l) => a + l.valor, 0);
  const a = acrescimos(c, k);
  const sugestao = irrfDaFatura(c, k, regras, conta);
  const mudarIr = (v: number) => {
    const { irrf: _, ...resto } = c;
    salvar("cobrancas", v > 0 ? { ...resto, irrf: v } : resto);
  };
  return (
    <>
      <Gaveta
        aberta
        titulo={k.inquilino.nome}
        sub={`Fatura de ${brCompLongo(c.comp)}, ${k.imovel}`}
        onFecha={onFecha}
        rodape={
          aberta && podeMudar ? (
            <>
              <Botao tom="texto" carregando={indo} onClick={() => setCancela({ motivo: "" })}>
                Cancelar fatura
              </Botao>
              {onBaixa ? (
                <Botao tom="cheio" onClick={() => onBaixa(c)}>
                  Dar baixa
                </Botao>
              ) : (
                <Link className={estiloBotao("cheio")} href={`/locacao/cobrancas?fatura=${encodeURIComponent(c.id)}`}>
                  Dar baixa em Cobranças
                </Link>
              )}
            </>
          ) : undefined
        }
      >
        <div className="space-y-8">
          <div>
            <p className="text-[34px] font-light leading-none tracking-tight tabular-nums">{brl(s === "paga" ? c.valorPago : c.cancelada ? valorDaFatura(c) : a.total)}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-cinza">
              <Selo tom={SITUACAO_FATURA[s].tom}>{SITUACAO_FATURA[s].nome}</Selo>
              <span>
                {s === "paga" ? `Paga em ${br(c.pagoEm)}` : `Vencimento em ${br(c.vencimento)}`}
                {s === "atrasada" && `, ${a.dias} ${a.dias === 1 ? "dia" : "dias"} de atraso: ${brl(a.multa)} de multa e ${brl(a.juros)} de juros`}
              </span>
              {aberta && <span>Emissão prevista para {br(previsaoDeEmissao(c.vencimento, regras))}</span>}
            </div>
            {c.cancelada && (
              <div className="mt-3">
                <Nota>
                  {textoCancelada(c)}. O mês não é cobrado de novo enquanto ela existir.{" "}
                  {podeMudar && (
                    <button type="button" className="underline underline-offset-4" onClick={() => reativarFatura(c)}>
                      Reativar a fatura
                    </button>
                  )}
                </Nota>
              </div>
            )}
          </div>

          <section aria-label="Lançamentos da fatura">
            <h3 className="text-[13px] font-semibold uppercase tracking-wide">Quem paga e quem recebe</h3>
            <div className="mt-3 space-y-5">
              {LADOS.map(({ id: lado }) => {
                const p = parteDaFatura(lado, linhas);
                return (
                  <section key={lado} aria-label={TITULO[lado]} className="rounded-xl bg-giz px-4 py-3">
                    <h4 className="flex items-baseline justify-between gap-4">
                      <span className="font-medium">{TITULO[lado]}</span>
                      <span className="text-[18px] font-medium tabular-nums">{brl(p.total)}</span>
                    </h4>
                    <ul className="mt-1.5">
                      {p.linhas.map(({ l, valor }) => (
                        <li key={l.id} className="flex justify-between gap-4 py-1 text-[13px]">
                          <span className="min-w-0">
                            {nomeDaLinha(l)}
                            {l.origem === "lancamento" && <span className="text-cinza"> (lançamento)</span>}
                          </span>
                          <span className={cx("shrink-0 tabular-nums", valor < 0 && "text-cinza")}>{brl(valor)}</span>
                        </li>
                      ))}
                    </ul>
                    {lado === "locador" && !repasse && aberta && <p className="mt-1 text-[12px] text-cinza">Prévia: o repasse nasce na baixa.</p>}
                    {lado === "intermediador" && contas > 0 && <p className="mt-1 text-[12px] text-cinza">{brl(contas)} são para pagar as contas do imóvel, não são receita.</p>}
                  </section>
                );
              })}
            </div>
          </section>

          {(podeReter(k) || !!c.irrf) && (
            <section aria-label="Imposto de renda retido">
              <h3 className="text-[13px] font-semibold uppercase tracking-wide">Imposto de renda retido</h3>
              <p className="mt-1 text-[13px] text-cinza">
                O inquilino é empresa e o proprietário, pessoa física: a empresa desconta o imposto do aluguel e recolhe. A sugestão já traz a redução da lei.
              </p>
              {aberta && podeMudar ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label htmlFor="irrf" className="sr-only">
                    Imposto de renda retido na fatura
                  </label>
                  <Dinheiro id="irrf" className="max-w-40" valor={c.irrf ?? 0} onMuda={mudarIr} />
                  {sugestao !== (c.irrf ?? 0) && (
                    <Botao pequeno onClick={() => mudarIr(sugestao)}>
                      Usar a sugestão: {brl(sugestao)}
                    </Botao>
                  )}
                </div>
              ) : (
                <p className="mt-1 tabular-nums">{brl(c.irrf ?? 0)}</p>
              )}
            </section>
          )}

          {!c.cancelada && podeMudar && <LancamentosContrato contratoId={k.id} comp={aberta ? c.comp : undefined} />}
          <BoletosDaFatura c={c} k={k} />
          <EmailsEnviados
            tipo="aviso"
            id={c.id}
            podeMandar={aberta && podeMudar}
            semEndereco={emailsDe(k.inquilino).length ? undefined : "Falta o e-mail do inquilino no contrato."}
          />
          <p className="flex flex-wrap gap-2">
            <Link className={estiloBotao("linha", true)} href={`/locacao?c=${encodeURIComponent(k.id)}&aba=faturas`}>
              <FileText aria-hidden size={15} /> Abrir contrato
            </Link>
          </p>
        </div>
      </Gaveta>
      <Confirmar
        aberta={!!cancela}
        titulo={`Cancelar a fatura de ${brCompLongo(c.comp)}?`}
        sim="Cancelar fatura"
        nao="Voltar"
        texto={
          <div className="space-y-3">
            <p>Ela sai das cobranças e do que está em atraso. Se tiver boleto aberto, ele é baixado no banco. Dá para reativar depois.</p>
            <label className="block text-[13px] font-medium">
              Motivo
              <input className="campo mt-1.5" maxLength={200} value={cancela?.motivo ?? ""} onChange={(e) => setCancela({ motivo: e.target.value })} />
            </label>
          </div>
        }
        onNao={() => setCancela(null)}
        onSim={async () => {
          const motivo = cancela?.motivo.trim() ?? "";
          setCancela(null);
          setIndo(true);
          if (await cancelarFatura(c, motivo)) avisar("Fatura cancelada", "ok", () => reativarFatura(c));
          setIndo(false);
        }}
      />
    </>
  );
}

/** Todas as faturas de um contrato, da mais nova à mais antiga */
export function FaturasDoContrato({ contratoId, onAbre }: { contratoId: string; onAbre: (id: string) => void }) {
  const cobrancas = useSarto((x) => x.dados.cobrancas);
  const lista = cobrancas.filter((c) => c.contratoId === contratoId).sort((a, b) => b.comp.localeCompare(a.comp));
  return (
    <section aria-label="Faturas do contrato">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide">Faturas</h3>
      {lista.length === 0 ? (
        <p className="mt-1 text-[13px] text-cinza">
          Nenhuma ainda.{" "}
          <Link className="underline underline-offset-4" href="/locacao/cobrancas">
            Gerar em Cobranças
          </Link>
        </p>
      ) : (
        <div className="mt-2">
          <Tabela>
            <thead>
              <tr>
                <th>Mês</th>
                <th>Vencimento</th>
                <th className="n">Valor</th>
                <th>Situação</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => {
                const s = situacao(c);
                return (
                  <tr key={c.id}>
                    <td>
                      <button type="button" className="toque text-left font-medium underline underline-offset-4" onClick={() => onAbre(c.id)}>
                        {brCompLongo(c.comp)}
                        {c.comp === competencia(hoje()) && <span className="font-normal text-cinza"> (este mês)</span>}
                      </button>
                    </td>
                    <td>{br(c.vencimento)}</td>
                    <td className="n">{brl(s === "paga" ? c.valorPago : c.cancelada ? valorDaFatura(c) : totalCobranca(c))}</td>
                    <td>
                      <Selo tom={SITUACAO_FATURA[s].tom}>{SITUACAO_FATURA[s].nome}</Selo>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabela>
        </div>
      )}
    </section>
  );
}

/** O desconto do proprietário no condomínio já entra na baixa; o resto a pessoa ajusta */
export function pagamentoPadrao(c: Cobranca, pagoEm = hoje()) {
  const { dados } = useSarto.getState();
  const k = dados.contratos.find((x) => x.id === c.contratoId);
  const dono = k
    ? descontoDoDono(
        k,
        dados.contasInquilino.find((x) => x.contratoId === k.id && x.comp === c.comp),
      )
    : { valor: 0, motivo: "" };
  return { pagoEm, valorPago: k ? acrescimos(c, k, pagoEm).total : totalCobranca(c), descontos: dono.valor, motivo: dono.motivo };
}
