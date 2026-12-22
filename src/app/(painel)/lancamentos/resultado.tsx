"use client";
import type { ReactNode } from "react";
import { Botao, Gaveta, Nota, Selo } from "@/componentes/ui";
import { brCurto, hoje, prazo } from "@/lib/datas";
import { brlInteiro } from "@/lib/formato";
import { SITUACAO_RESERVA } from "@/lib/reservas";
import { prazosDaSemana, resultadoDoLancamento } from "@/lib/resultadoLancamento";
import { useSarto } from "@/lib/store";
import type { Empreendimento, ReservaLancamento } from "@/lib/tipos";
import { TOM_RESERVA } from "./andamento";
import { dinheiro, useComissoes, useVeComissao } from "./comissao";

/** Um valor com o nome embaixo; a lista quebra em duas colunas no celular */
function Valor({ nome, valor, nota }: { nome: string; valor: ReactNode; nota?: string }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-[12px] text-cinza">
        {nome}
        {nota && <span className="block">{nota}</span>}
      </dt>
      <dd className="text-[17px] font-semibold tabular-nums [overflow-wrap:anywhere]">{valor}</dd>
    </div>
  );
}
const Titulo = ({ children }: { children: ReactNode }) => <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">{children}</h3>;

/** O painel do lançamento: em que pé estão as reservas da Sarto, a comissão, cada corretor e o que vence na semana */
export function GavetaResultado({
  e,
  reservas,
  instante,
  onFecha,
  onAbre,
}: {
  e: Empreendimento;
  reservas: ReservaLancamento[];
  instante: string;
  onFecha: () => void;
  onAbre: (r: ReservaLancamento) => void;
}) {
  const ve = useVeComissao();
  const corretores = useSarto((s) => s.dados.corretores);
  const { dados, erro, ler } = useComissoes(ve);
  const lancadas = dados?.reservas ?? {};
  const x = resultadoDoLancamento(e, reservas, corretores, lancadas, instante);
  const prazos = prazosDaSemana(e, reservas, lancadas, instante, hoje());
  const total = x.etapas.reduce((s, t) => s + t.reservas, 0);
  // sem a resposta do financeiro, os números de comissão estariam errados: ficam de fora
  const comComissao = ve && !!dados;

  return (
    <Gaveta aberta larga titulo="Resultado da Sarto" sub={e.nome} onFecha={onFecha}>
      <div className="space-y-7">
        {ve && erro && (
          <Nota tom="alerta">
            <span className="flex flex-wrap items-center justify-between gap-2">
              Os números de comissão não aparecem agora. {erro}
              <Botao pequeno onClick={() => void ler()}>
                Tentar de novo
              </Botao>
            </span>
          </Nota>
        )}
        {ve && !dados && !erro && (
          <p className="text-[13px] text-cinza" role="status">
            Lendo a comissão no financeiro…
          </p>
        )}

        <section aria-label="Prazos da semana">
          <Titulo>Prazos da semana</Titulo>
          {prazos.length === 0 ? (
            <p className="text-[14px] text-cinza">Nada vence nos próximos 7 dias.</p>
          ) : (
            <ul className="divide-y divide-linha">
              {prazos.map((p) => {
                const r = reservas.find((y) => y.id === p.reserva);
                const corpo = (
                  <>
                    <span className="min-w-0">{p.texto}</span>
                    <span className="flex shrink-0 items-center gap-2 text-[13px] text-cinza tabular-nums">
                      {brCurto(p.dia)} {p.dia < hoje() ? <Selo tom="erro">{prazo(p.dia)}</Selo> : prazo(p.dia)}
                    </span>
                  </>
                );
                const classe = "flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg py-2 text-left text-[14px]";
                return (
                  <li key={p.id}>
                    {r ? (
                      <button type="button" onClick={() => onAbre(r)} className={`${classe} hover:bg-linho focus-visible:outline-2 focus-visible:outline-carvao`}>
                        {corpo}
                      </button>
                    ) : (
                      <div className={classe}>{corpo}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-label="Reservas por situação">
          <Titulo>Reservas</Titulo>
          {total === 0 ? (
            <p className="text-[14px] text-cinza">Nenhuma reserva ativa da Sarto neste lançamento.</p>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-4">
                <Valor nome="VGV da Sarto" valor={brlInteiro(x.vgv)} />
                <Valor nome="Reservas ativas" valor={total} />
              </dl>
              <ul className="mt-3 divide-y divide-linha">
                {x.etapas.map((t) => (
                  <li key={t.situacao} className="flex items-center justify-between gap-3 py-2 text-[14px]">
                    <Selo tom={TOM_RESERVA[t.situacao]}>{SITUACAO_RESERVA[t.situacao]}</Selo>
                    <span className="tabular-nums">
                      {t.reservas} · {brlInteiro(t.vgv)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {comComissao && (
          <section aria-label="Comissão do lançamento">
            <Titulo>Comissão</Titulo>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Valor nome="Prevista" valor={dinheiro(x.comissao.prevista)} nota="Ainda sem lançamento" />
              <Valor nome="A receber" valor={dinheiro(x.comissao.aReceber)} nota="No financeiro" />
              <Valor nome="Recebida" valor={dinheiro(x.comissao.recebida)} />
            </dl>
            <p className="mt-3 text-[13px] text-cinza tabular-nums">
              Fica com a Sarto: {dinheiro(x.sarto.prevista)} previstos, {dinheiro(x.sarto.aReceber)} a receber e {dinheiro(x.sarto.recebida)} recebidos.
            </p>
          </section>
        )}

        {x.corretores.length > 0 && (
          <section aria-label="Por corretor">
            <Titulo>Por corretor</Titulo>
            <ul className="space-y-3">
              {x.corretores.map((c) => (
                <li key={c.id} className="rounded-[var(--radius-campo)] border border-linha p-3 sm:p-4">
                  <p className="text-[15px] font-semibold">{c.nome}</p>
                  <p className="text-[13px] text-cinza tabular-nums">
                    {c.reservas} {c.reservas === 1 ? "reserva" : "reservas"} · VGV {brlInteiro(c.vgv)}
                  </p>
                  {comComissao && (
                    <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
                      <Valor nome="Prevista" valor={dinheiro(c.prevista)} />
                      <Valor nome="A receber" valor={dinheiro(c.aReceber)} />
                      <Valor nome="Já entrou" valor={dinheiro(c.recebida)} />
                      <Valor nome="Falta pagar" valor={dinheiro(c.aPagar)} />
                    </dl>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Gaveta>
  );
}
