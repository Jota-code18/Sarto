"use client";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useBusca } from "@/componentes/busca";
import { Abas, Botao, Busca, Cabecalho, Numero, Numeros, Selo, Tabela, type Tom, Vazio } from "@/componentes/ui";
import { useParam } from "@/componentes/uso";
import { bate, daPessoa, dosOutros } from "@/lib/busca";
import { br, diasEntre, hoje, prazo } from "@/lib/datas";
import { debitoDoContrato, ETAPAS_DESPEJO, type EtapaDespejo, etapaDe, MOTIVOS, novoDespejo, paraNotificar, prazosAbertos } from "@/lib/despejo";
import { brl, novoId } from "@/lib/formato";
import { useSarto } from "@/lib/store";
import type { Despejo } from "@/lib/tipos";
import { GavetaCaso } from "./caso";

const TOM: Record<EtapaDespejo, Tom> = {
  aberto: "alerta",
  notificado: "neutro",
  acordo: "neutro",
  acao: "neutro",
  citado: "neutro",
  sentenca: "forte",
  desocupado: "ok",
  encerrado: "neutro",
};

export default function Despejos() {
  const { dados, regras } = useSarto();
  const h = hoje();
  const alvo = useParam("caso");
  const [ed, setEd] = useState<Despejo | null>(() => dados.despejos.find((d) => d.id === alvo) ?? null);
  const [aba, setAba] = useState<"andamento" | "encerrados">("andamento");
  const [q, setQ] = useBusca("/despejos");

  const notificar = useMemo(() => paraNotificar(dados, regras, h), [dados, regras, h]);
  const casos = useMemo(
    () =>
      dados.despejos
        .map((d) => {
          const k = dados.contratos.find((x) => x.id === d.contratoId);
          return { d, k, etapa: etapaDe(d), proximo: prazosAbertos(d)[0], debito: k ? debitoDoContrato(k, dados.cobrancas, dados.contasInquilino, d.comContas, h).total : 0 };
        })
        // o prazo mais perto em cima; sem prazo, o caso mais novo primeiro
        .sort((a, b) => (a.proximo?.em ?? "9").localeCompare(b.proximo?.em ?? "9") || b.d.abertoEm.localeCompare(a.d.abertoEm)),
    [dados, h],
  );
  const vivos = casos.filter((c) => !c.d.fim);
  const perto = vivos.flatMap((c) => prazosAbertos(c.d)).filter((p) => diasEntre(h, p.em) <= 7);
  const vencidos = perto.filter((p) => p.em < h).length;
  const daAba = aba === "andamento" ? vivos : casos.filter((c) => c.d.fim);
  const vistos = daAba.filter(({ d, k, etapa }) =>
    bate(
      q,
      k?.imovel,
      k?.codigo,
      ...daPessoa(k?.inquilino),
      ...(k ? dosOutros(k) : []),
      ...daPessoa(k?.proprietario),
      d.processo,
      d.vara,
      d.advogado,
      d.obs,
      ETAPAS_DESPEJO[etapa],
      MOTIVOS[d.motivo],
      ...d.andamentos.map((a) => a.texto),
    ),
  );
  const abrir = (contratoId = "") => setEd(novoDespejo(novoId(), contratoId));

  return (
    <>
      <Cabecalho area="JURÍDICO DESPEJOS" titulo="Ações de despejo" texto="Da notificação à saída do inquilino: etapa, dívida atualizada e prazos da lei em cada caso.">
        <Botao tom="cheio" icone={Plus} onClick={() => abrir()}>
          Abrir caso
        </Botao>
      </Cabecalho>

      <Numeros>
        <Numero valor={vivos.length} nome="Casos em andamento" />
        <Numero valor={notificar.length} nome="Para notificar" nota={`${regras.notificarDias} dias de atraso ou mais`} />
        <Numero valor={perto.length} nome="Prazos em 7 dias" nota={vencidos ? `${vencidos} ${vencidos === 1 ? "já venceu" : "já venceram"}` : "nenhum vencido"} />
        <Numero
          valor={brl(
            vivos.reduce((a, c) => a + c.debito, 0),
            false,
          )}
          nome="Dívida dos casos"
          nota="com multa e juros até hoje"
        />
      </Numeros>

      {notificar.length > 0 && (
        <section className="mb-7" aria-labelledby="para-notificar">
          <h2 id="para-notificar" className="mb-2 text-[15px] font-semibold">
            Para notificar
          </h2>
          <ul className="divide-y divide-linha rounded-[var(--radius-cartao)] border border-linha bg-giz">
            {notificar.map(({ k, dias, desde, total, caso, enviada }) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{k.inquilino.nome || "Inquilino sem nome"}</p>
                  <p className="text-[13px] text-cinza">
                    {k.imovel}. <span className="text-erro">{dias} dias de atraso</span>, desde {br(desde)}: {brl(total)}
                  </p>
                  {enviada && <p className="text-[13px] text-alerta">Notificação enviada em {br(enviada)}, sem confirmação de recebimento</p>}
                </div>
                <Botao pequeno onClick={() => (caso ? setEd(caso) : abrir(k.id))} aria-label={`${caso ? "Ver" : "Abrir"} caso de ${k.inquilino.nome || k.imovel}`}>
                  {caso ? "Ver caso" : "Abrir caso"}
                </Botao>
              </li>
            ))}
          </ul>
        </section>
      )}

      {casos.length === 0 ? (
        <Vazio acao={<Botao onClick={() => abrir()}>Abrir caso</Botao>}>
          Nenhum caso de despejo. Quando um aluguel passar de {regras.notificarDias} dias de atraso, o inquilino aparece aqui para notificar.
        </Vazio>
      ) : (
        <>
          <Abas
            atual={aba}
            onMuda={setAba}
            itens={[
              { id: "andamento", nome: "Em andamento", n: vivos.length },
              { id: "encerrados", nome: "Encerrados", n: casos.length - vivos.length },
            ]}
          />
          <div className="mb-4">
            <Busca valor={q} onMuda={setQ} placeholder="Imóvel, inquilino ou processo" />
          </div>
          {vistos.length === 0 ? (
            <Vazio>{q ? `Nenhum caso com “${q}”.` : aba === "andamento" ? "Nenhum caso em andamento." : "Nenhum caso encerrado."}</Vazio>
          ) : (
            <Tabela className="md:min-w-[760px]">
              <thead>
                <tr>
                  <th>Imóvel</th>
                  <th>Etapa</th>
                  <th>{aba === "andamento" ? "Próximo prazo" : "Encerrado em"}</th>
                  <th className="n">Dívida</th>
                  <th>Advogado</th>
                </tr>
              </thead>
              <tbody>
                {vistos.map(({ d, k, etapa, proximo, debito }) => (
                  <tr key={d.id} className="clica">
                    <td>
                      <button type="button" className="text-left font-medium hover:underline" onClick={() => setEd(d)}>
                        {k?.imovel ?? "Contrato apagado"}
                      </button>
                      <span className="block text-[13px] text-cinza">{k?.inquilino.nome}</span>
                    </td>
                    <td>
                      <Selo tom={TOM[etapa]}>{ETAPAS_DESPEJO[etapa]}</Selo>
                    </td>
                    <td>
                      {d.fim ? (
                        br(d.fim.em)
                      ) : proximo ? (
                        <>
                          <span className={proximo.em <= h ? "font-medium text-erro" : undefined}>
                            {br(proximo.em)}, {prazo(proximo.em, h)}
                          </span>
                          <span className="block text-[13px] text-cinza">{proximo.nome}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="n">{debito ? brl(debito) : "—"}</td>
                    <td>{d.advogado || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          )}
        </>
      )}

      <GavetaCaso ed={ed} setEd={setEd} />
    </>
  );
}
