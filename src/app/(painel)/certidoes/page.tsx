"use client";
import { useState } from "react";
import { GavetaDossie, RISCO } from "@/componentes/dossie";
import { useBusca } from "@/componentes/busca";
import { Busca, Cabecalho, Cartao, Fita, Numero, Numeros, Selo, Vazio } from "@/componentes/ui";
import { useParam } from "@/componentes/uso";
import { jaAssinado, nomeCertidao, ondeFicaODossie, resumoDossie, type SituacaoCert, situacaoCert, TIPOS_CERT } from "@/lib/certidoes";
import { prazo } from "@/lib/datas";
import { bate } from "@/lib/busca";
import { useSarto } from "@/lib/store";

const ORIGEM = { venda: "Venda", captacao: "Captação", locacao: "Locação", avulso: "Avulso" } as const;

/** Consulta do jurídico: todos os dossiês e o que vence. As certidões sobem no card ou no contrato. */
export default function Certidoes() {
  const { dados } = useSarto();
  const pd = useParam("d");
  const [ab, setAb] = useState<string | null>(pd);
  const ds = dados.dossies.find((d) => d.id === ab);
  const [q, setQ] = useBusca("/certidoes");
  const lista = dados.dossies.filter((d) => bate(q, d.titulo, d.parecer, ORIGEM[d.origem], ...d.partes.flatMap((x) => [x.nome, x.doc, x.matricula, x.papel])));
  const todas = dados.dossies.flatMap((d) => d.certidoes.map((c) => ({ d, c, p: d.partes.find((x) => x.id === c.parteId) })));
  const sit = (s: SituacaoCert) => todas.filter((x) => situacaoCert(x.c) === s);
  // no contrato já assinado a certidão cumpriu o papel dela: não entra na lista de renovar
  const renovar = [...sit("vencida"), ...sit("vencendo")].filter((x) => !jaAssinado(x.d, dados.contratos));

  return (
    <>
      <Cabecalho
        area="JURÍDICO CERTIDÕES"
        titulo="Certidões"
        texto="Consulta de todos os dossiês: o que está em dia, o que vence e o parecer. As certidões sobem na aba Dossiê do card do funil ou do contrato."
      />
      <Numeros>
        <Numero valor={sit("pendente").length + sit("solicitada").length} nome="A emitir" />
        <Numero valor={todas.filter((x) => x.c.status === "emitida" && !x.c.conferida).length} nome="Sem conferência" />
        <Numero valor={todas.filter((x) => x.c.resultado === "positiva").length} nome="Positivas" />
        <Numero valor={renovar.length} nome="Vencidas ou a vencer" />
      </Numeros>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="min-w-0 space-y-3">
          {dados.dossies.length > 0 && <Busca valor={q} onMuda={setQ} placeholder="Dossiê, parte, CPF ou matrícula" />}
          {dados.dossies.length === 0 && <Vazio>Nenhum dossiê. Eles são abertos na aba Dossiê do card de captação, de locação, de venda ou do contrato.</Vazio>}
          {dados.dossies.length > 0 && lista.length === 0 && <Vazio>Nenhum dossiê com “{q}”.</Vazio>}
          {lista.map((d) => {
            const r = resumoDossie(d.certidoes);
            return (
              <button key={d.id} type="button" onClick={() => setAb(d.id)} className="rounded-[var(--radius-cartao)] block w-full bg-linho p-5 text-left hover:bg-linha">
                <span className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <span>
                    <span className="block text-[16px] font-semibold">{d.titulo}</span>
                    <span className="text-[13px] text-cinza">
                      {ORIGEM[d.origem]}, {d.partes.length} {d.partes.length === 1 ? "parte" : "partes"}, aberto {prazo(d.criadoEm)}
                    </span>
                  </span>
                  <Selo tom={RISCO[d.risco].tom}>{RISCO[d.risco].nome}</Selo>
                </span>
                <Fita parte={r.prontas} total={r.total} rotulo="Em dia" />
                <span className="mt-2 flex flex-wrap gap-1">
                  {r.positivas > 0 && (
                    <Selo tom="erro">
                      {r.positivas} positiva{r.positivas > 1 && "s"}
                    </Selo>
                  )}
                  {r.vencidas > 0 && (
                    <Selo tom="erro">
                      {r.vencidas} vencida{r.vencidas > 1 && "s"}
                    </Selo>
                  )}
                  {r.semConferencia > 0 && <Selo tom="alerta">{r.semConferencia} sem conferência</Selo>}
                </span>
              </button>
            );
          })}
        </section>
        <div className="space-y-5">
          {renovar.length > 0 && (
            <Cartao titulo="Renovar">
              <ul className="space-y-2">
                {renovar.map((x) => (
                  <li key={x.c.id} className="flex justify-between gap-3">
                    <button type="button" className="min-h-11 text-left hover:underline" onClick={() => setAb(x.d.id)}>
                      {nomeCertidao(x.c)}
                      <span className="block text-[13px] text-cinza">{x.p?.nome}</span>
                    </button>
                    <Selo tom={situacaoCert(x.c) === "vencida" ? "erro" : "alerta"}>{x.c.validade && prazo(x.c.validade)}</Selo>
                  </li>
                ))}
              </ul>
            </Cartao>
          )}
          <Cartao titulo="O que sai de graça hoje" escuro>
            <p className="mb-3 text-[13px] text-papel/85">
              O painel não quebra captcha. Onde o portal exige verificação humana, ele abre a página e deixa os dados prontos para colar.
            </p>
            <ul className="space-y-1.5 text-[13px]">
              {TIPOS_CERT.filter((t) => !t.id.endsWith("_pj") && !t.soPedida).map((t) => (
                <li key={t.id} className="flex justify-between gap-3">
                  <span>{t.orgao}</span>
                  <span className="text-nevoa">{t.direto ? "preenchida" : t.custo === "paga" ? "paga" : "assistida"}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[12px] text-nevoa">A emissão é manual, por decisão da Sarto. O painel guarda o PDF, controla a validade e cobra no checklist.</p>
          </Cartao>
        </div>
      </div>
      {ds && <GavetaDossie key={ds.id} ds={ds} leitura onde={ds.origem === "avulso" ? undefined : ondeFicaODossie(ds, dados.contratos)} onFecha={() => setAb(null)} />}
    </>
  );
}
