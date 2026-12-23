"use client";
import { Plus, X } from "lucide-react";
import { useId } from "react";
import { CampoNumero } from "@/componentes/formulario";
import { Anexar, Botao, Nota } from "@/componentes/ui";
import type { Fontes } from "@/lib/acordo";
import { br, hoje, prazo } from "@/lib/datas";
import { aguardaRecebimento, MEIOS, prazoDias, seguirEnvios } from "@/lib/despejo";
import { novoId } from "@/lib/formato";
import type { Anexo, Despejo, EnvioNotificacao, MeioNotificacao } from "@/lib/tipos";
import { TextoDoCaso, useTexto } from "./texto";

/** O que prova o recebimento em cada meio */
const PROVA: Record<MeioNotificacao, string> = {
  ar: "Dia escrito no AR",
  cartorio: "Dia da certidão do cartório",
  email: "Dia em que o inquilino respondeu",
  whatsapp: "Dia em que o inquilino respondeu",
  maos: "",
};

function Envio({
  e,
  n,
  onMuda,
  onTira,
  onAnexo,
}: {
  e: EnvioNotificacao;
  n: number;
  onMuda: (e: EnvioNotificacao) => void;
  onTira: () => void;
  onAnexo: (a: EnvioNotificacao["comprovante"]) => void;
}) {
  const id = useId();
  return (
    <li>
      <fieldset className="grid grid-cols-6 gap-x-3 gap-y-3 rounded-xl border border-linha px-4 py-4">
        <legend className="sr-only">Envio {n}</legend>
        <div className="col-span-6 sm:col-span-2">
          <label htmlFor={`${id}-meio`} className="mb-1 block text-[12px] font-medium">
            Meio
          </label>
          <select id={`${id}-meio`} className="campo" value={e.meio} onChange={(ev) => onMuda({ ...e, meio: ev.target.value as MeioNotificacao })}>
            {Object.entries(MEIOS).map(([m, nome]) => (
              <option key={m} value={m}>
                {nome}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-6 sm:col-span-2">
          <label htmlFor={`${id}-em`} className="mb-1 block text-[12px] font-medium">
            {e.meio === "maos" ? "Entregue em" : "Enviada em"}
          </label>
          <input id={`${id}-em`} type="date" className="campo min-w-0" value={e.em} onChange={(ev) => onMuda({ ...e, em: ev.target.value })} />
        </div>
        {e.meio !== "maos" && (
          <div className="col-span-6 sm:col-span-2">
            <label htmlFor={`${id}-rec`} className="mb-1 block text-[12px] font-medium">
              Recebida em
            </label>
            <input
              id={`${id}-rec`}
              type="date"
              className="campo min-w-0"
              aria-describedby={`${id}-prova`}
              value={e.recebidaEm ?? ""}
              onChange={(ev) => onMuda({ ...e, recebidaEm: ev.target.value || undefined })}
            />
            <p id={`${id}-prova`} className="mt-1 text-[12px] text-cinza">
              {PROVA[e.meio]}
            </p>
          </div>
        )}
        <div className="col-span-6">
          <label htmlFor={`${id}-obs`} className="mb-1 block text-[12px] font-medium">
            Rastreio, protocolo ou quem recebeu
          </label>
          <input id={`${id}-obs`} className="campo" value={e.obs} onChange={(ev) => onMuda({ ...e, obs: ev.target.value })} />
        </div>
        <div className="col-span-6 flex flex-wrap items-center justify-between gap-2">
          <Anexar anexo={e.comprovante} pasta="despejo" rotulo={`comprovante do envio ${n}`} onMuda={onAnexo} />
          {/* com comprovante guardado, tira-se o arquivo antes: a prova não some num toque */}
          {!e.comprovante && (
            <Botao tom="texto" pequeno icone={X} aria-label={`Tirar o envio ${n}`} onClick={onTira}>
              Tirar envio
            </Botao>
          )}
        </div>
      </fieldset>
    </li>
  );
}

/** O texto da notificação e a prova de que o inquilino recebeu: é o recebimento que começa o prazo */
export function Notificacao({
  x,
  divida,
  guardar,
  onMuda,
  onAnexo,
}: {
  x: Fontes;
  divida: number;
  guardar: () => Despejo;
  onMuda: (d: Despejo) => void;
  onAnexo: (f: (d: Despejo) => Despejo, a: Anexo | undefined) => void;
}) {
  const { d } = x;
  const id = useId();
  const envios = d.envios ?? [];
  const muda = (n: Despejo) => onMuda(seguirEnvios(d, n));
  const mudaEnvios = (l: EnvioNotificacao[]) => muda({ ...d, envios: l });
  const { minuta } = useTexto("notificacao", x);
  const espera = aguardaRecebimento(d);
  const porDivida = d.motivo === "falta_pagamento";

  return (
    <div className="space-y-8">
      {porDivida || minuta ? (
        <TextoDoCaso
          doc="notificacao"
          x={x}
          s={minuta?.status ?? "sem"}
          espera={divida > 0 ? undefined : "Nenhuma fatura vencida em aberto: não há o que notificar."}
          guardar={guardar}
        >
          <div className="max-w-48">
            <label htmlFor={`${id}-prazo`} className="mb-1 block text-[12px] font-medium">
              Dias para pagar
            </label>
            <CampoNumero id={`${id}-prazo`} valor={prazoDias(d)} onMuda={(v) => muda({ ...d, prazoDias: Math.min(90, Math.round(v)) || undefined })} />
          </div>
        </TextoDoCaso>
      ) : (
        <Nota>O texto pronto é só para falta de pagamento. Neste motivo, a Gabi escreve em Minutas e modelos, e o envio é registrado aqui.</Nota>
      )}

      <section aria-labelledby={`${id}-envios`} className="space-y-3">
        <h3 id={`${id}-envios`} className="text-[15px] font-semibold">
          Envio e recebimento
        </h3>
        {d.notificadoEm ? (
          <Nota tom="ok">
            Inquilino notificado em {br(d.notificadoEm)}.
            {d.respostaAte && ` Prazo ${porDivida ? "para pagar" : "de resposta"}: ${br(d.respostaAte)}, ${prazo(d.respostaAte, hoje())}.`}
          </Nota>
        ) : espera ? (
          <Nota tom="alerta">Enviada em {br(espera)}. Preencha a data de recebimento quando ela chegar: é ela que começa o prazo.</Nota>
        ) : (
          <p className="text-cinza">Registre cada envio com a data e o comprovante. O prazo do inquilino começa no recebimento.</p>
        )}
        {envios.length > 0 && (
          <ul className="space-y-3">
            {envios.map((e, i) => (
              <Envio
                key={e.id}
                e={e}
                n={i + 1}
                onMuda={(n) => mudaEnvios(envios.map((y) => (y.id === e.id ? n : y)))}
                onTira={() => mudaEnvios(envios.filter((y) => y.id !== e.id))}
                onAnexo={(a) => onAnexo((c) => ({ ...c, envios: c.envios?.map((y) => (y.id === e.id ? { ...y, comprovante: a } : y)) }), a)}
              />
            ))}
          </ul>
        )}
        <Botao pequeno icone={Plus} onClick={() => mudaEnvios([...envios, { id: novoId(), meio: "ar", em: hoje(), obs: "" }])}>
          Registrar envio
        </Botao>
      </section>
    </div>
  );
}
