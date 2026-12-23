"use client";
import { CircleCheck, FileSignature, RotateCcw, UserRoundCheck, X } from "lucide-react";
import { useId, useState } from "react";
import { Anexar, Botao, Confirmar, Copiar, Escolha, Selo, type Tom } from "@/componentes/ui";
import { agora, br, brHora, hoje } from "@/lib/datas";
import {
  bloqueadaAte,
  bloquear,
  DOCS_RESERVA,
  donaDa,
  encerrar,
  faltaDoCliente,
  faltaNaReserva,
  filaDa,
  manualAposReserva,
  MOTIVOS_FIM,
  ocupa,
  OUTROS_DOCS,
  pedidoAoCliente,
  reabrir,
  SITUACAO_RESERVA,
  type SituacaoReserva,
  situacaoReserva,
} from "@/lib/reservas";
import { acao, useSarto } from "@/lib/store";
import type { Anexo, Empreendimento, ReservaLancamento } from "@/lib/tipos";

export const TOM_RESERVA: Record<SituacaoReserva, Tom> = {
  fila: "neutro",
  bloqueada: "alerta",
  vencida: "erro",
  confirmada: "ok",
  paga: "ok",
  promessa: "forte",
  encerrada: "neutro",
};

/** Grava a reserva e, sem o site da incorporadora, acerta a unidade no espelho */
export function gravarReserva(e: Empreendimento, nova: ReservaLancamento | null, antes: ReservaLancamento | undefined) {
  if (nova) acao().salvar("reservas", nova);
  const marcado = manualAposReserva(e, ocupa(nova ?? undefined), ocupa(antes), { nova: !!nova?.promessaEm, antes: !!antes?.promessaEm });
  if (marcado !== e) acao().salvar("empreendimentos", marcado);
}

/**
 * O andamento de uma reserva já salva: bloqueio, confirmação, promessa, fila e fim. Cada botão grava na hora, separado
 * do que estiver sendo digitado na ficha.
 */
export function Andamento({ e, r, instante }: { e: Empreendimento; r: ReservaLancamento; instante: string }) {
  const todas = useSarto().dados.reservas;
  const [saindo, setSaindo] = useState(false);
  const [motivo, setMotivo] = useState<string>(MOTIVOS_FIM[0]);
  const [assinada, setAssinada] = useState(hoje);
  const idAssinada = useId();
  const s = situacaoReserva(r, instante);
  const dona = donaDa(r, todas);
  const fila = filaDa(e.id, r.unidade, todas);

  const mudar = (nova: ReservaLancamento, aviso: string) => {
    const falta = ocupa(nova) ? faltaNaReserva(nova, e, todas) : null;
    if (falta) return acao().avisar(falta, "erro");
    gravarReserva(e, nova, r);
    acao().avisar(aviso, "ok");
  };
  const confirmar = (
    <Botao tom="cheio" icone={CircleCheck} onClick={() => mudar({ ...r, confirmada: acao().feito() }, `Unidade ${r.unidade} confirmada.`)}>
      Confirmada pela incorporadora
    </Botao>
  );
  const sair = (
    <Botao tom="texto" icone={X} onClick={() => setSaindo(true)}>
      {s === "fila" ? "Sair da fila" : "Encerrar"}
    </Botao>
  );
  const assinar = () => {
    if (!assinada || assinada < r.criadoEm || assinada > hoje()) return acao().avisar("Confira o dia da assinatura: entre a reserva e hoje.", "erro");
    mudar({ ...r, promessaEm: assinada }, `Promessa da unidade ${r.unidade} assinada.`);
  };
  const feitaPor = (f?: { em: string; por: string }) => (f ? `${brHora(f.em)}, por ${f.por}` : "");

  return (
    <section aria-label="Andamento da reserva" className="rounded-[var(--radius-campo)] border border-linha p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Selo tom={TOM_RESERVA[s]}>{SITUACAO_RESERVA[s]}</Selo>
        <p className="text-[14px]">
          {s === "bloqueada" && `Unidade bloqueada até ${brHora(bloqueadaAte(r))}, à espera da incorporadora.`}
          {s === "vencida" && `O bloqueio venceu em ${brHora(bloqueadaAte(r))} sem a confirmação da incorporadora.`}
          {s === "confirmada" && `Confirmada em ${feitaPor(r.confirmada)}. Falta o comprovante do pagamento.`}
          {s === "paga" && `Confirmada em ${feitaPor(r.confirmada)}. Comprovante anexado.`}
          {s === "promessa" && `Promessa de compra e venda assinada em ${br(r.promessaEm)}.`}
          {s === "fila" &&
            `${fila.findIndex((x) => x.id === r.id) + 1}º na fila da unidade ${r.unidade}, desde ${brHora(r.filaEm ?? "")}. ${dona ? `A reserva é de ${dona.cliente}.` : "A Sarto não tem reserva nela."}`}
          {s === "encerrada" && `${r.encerrada?.motivo}, em ${feitaPor(r.encerrada)}.`}
        </p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {(s === "bloqueada" || s === "vencida") && confirmar}
        {s === "vencida" && (
          <Botao icone={RotateCcw} onClick={() => mudar(bloquear(r, e, agora()), `Unidade ${r.unidade} bloqueada por mais 24 h.`)}>
            Bloquear por mais 24 h
          </Botao>
        )}
        {s === "confirmada" && (
          <Botao tom="texto" icone={RotateCcw} onClick={() => mudar({ ...r, confirmada: undefined }, "Confirmação desfeita.")}>
            Desfazer a confirmação
          </Botao>
        )}
        {s === "promessa" && !r.comissaoEm && (
          <Botao tom="texto" icone={RotateCcw} onClick={() => mudar({ ...r, promessaEm: undefined }, "Promessa desfeita.")}>
            Desfazer a promessa
          </Botao>
        )}
        {s === "fila" && !dona && (
          <Botao tom="cheio" icone={UserRoundCheck} onClick={() => mudar(bloquear(r, e, agora()), `Unidade ${r.unidade} bloqueada para ${r.cliente} por 24 h.`)}>
            Passar para a reserva
          </Botao>
        )}
        {s === "encerrada" ? (
          <Botao icone={RotateCcw} onClick={() => mudar(reabrir(r, e, agora()), r.filaEm ? "De volta à fila." : `Unidade ${r.unidade} bloqueada por 24 h.`)}>
            Reabrir
          </Botao>
        ) : (
          sair
        )}
      </div>
      {(s === "confirmada" || s === "paga") && (
        <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-linha pt-3">
          <div>
            <label htmlFor={idAssinada} className="mb-1 block text-[12px] font-medium">
              Promessa assinada em
            </label>
            <input id={idAssinada} type="date" className="campo" min={r.criadoEm} max={hoje()} value={assinada} onChange={(x) => setAssinada(x.target.value)} />
          </div>
          <Botao icone={FileSignature} onClick={assinar}>
            Marcar promessa assinada
          </Botao>
        </div>
      )}

      <Confirmar
        aberta={saindo}
        titulo={s === "fila" ? "Tirar da fila?" : "Encerrar a reserva?"}
        texto={
          <div className="space-y-3">
            <p>
              {s === "fila"
                ? `${r.cliente} deixa de esperar a unidade ${r.unidade}.`
                : `A unidade ${r.unidade} fica solta${fila.length ? ` e ${fila[0].cliente} passa a ser o próximo` : ""}. Os dados do cliente ficam no histórico.${r.comissaoEm ? " A comissão que falta receber continua no financeiro até ser cancelada." : ""}`}
            </p>
            <Escolha rotulo="Motivo" valor={motivo} onMuda={setMotivo} opcoes={MOTIVOS_FIM.map((m) => ({ id: m as string, nome: m }))} />
          </div>
        }
        sim={s === "fila" ? "Tirar da fila" : "Encerrar"}
        onSim={() => {
          setSaindo(false);
          mudar(encerrar(r, motivo, acao().feito()), s === "fila" ? `${r.cliente} saiu da fila.` : `Reserva da unidade ${r.unidade} encerrada.`);
        }}
        onNao={() => setSaindo(false)}
      />
    </section>
  );
}

/** Guarda ou tira um anexo da reserva na hora, separado do que estiver sendo digitado na ficha */
export function anexarNaReserva(idReserva: string, id: string, a: Anexo | undefined) {
  // o envio demora: parte do que está gravado agora, para dois envios juntos não apagarem um ao outro
  const atual = acao().dados.reservas.find((x) => x.id === idReserva);
  if (!atual) return;
  const docs = { ...atual.docs, [id]: a };
  if (!a) delete docs[id];
  acao().salvar("reservas", { ...atual, docs });
}

/** Um documento da reserva: o nome, uma explicação curta e o anexo */
export function LinhaAnexo({ r, id, nome, dica, travado }: { r: ReservaLancamento; id: string; nome: string; dica?: string; travado?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2 text-[14px]">
      <span>
        {nome}
        {dica && <span className="block text-[12px] text-cinza">{dica}</span>}
      </span>
      <Anexar anexo={r.docs?.[id]} pasta="reserva" rotulo={nome} travado={travado} onMuda={(a) => anexarNaReserva(r.id, id, a)} />
    </div>
  );
}

/** Documentos que a incorporadora pede. O comprovante marca a reserva como paga */
export function DocumentosDaReserva({ e, r }: { e: Empreendimento; r: ReservaLancamento }) {
  const falta = faltaDoCliente(r);
  return (
    <>
      <ul className="divide-y divide-linha">
        {DOCS_RESERVA.map((d) => (
          <li key={d.id}>
            <LinhaAnexo r={r} id={d.id} nome={d.nome} />
          </li>
        ))}
        <li>
          <LinhaAnexo r={r} id={OUTROS_DOCS.id} nome={OUTROS_DOCS.nome} dica="Do cônjuge, procuração ou o que mais a incorporadora pedir." />
        </li>
      </ul>
      {falta.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-cinza">
            Falta{falta.length > 1 ? "m" : ""} {falta.length} {falta.length > 1 ? "itens" : "item"} do cliente.
          </p>
          <Copiar texto={pedidoAoCliente(r, e)}>Copiar pedido ao cliente</Copiar>
        </div>
      ) : (
        <p className="mt-2 text-[13px] text-cinza">Tudo o que a incorporadora pede está aqui.</p>
      )}
    </>
  );
}
