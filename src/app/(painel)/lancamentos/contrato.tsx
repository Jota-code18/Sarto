"use client";
import { FilePlus2, FileText, RefreshCw, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { comChave, conferirNoClicksign, EnvioFeito, ListaAssinantes, mandarAoClicksign, useClicksign } from "@/componentes/assinatura";
import { Botao, Confirmar, estiloBotao, Nota, Selo, type Tom } from "@/componentes/ui";
import { abrir } from "@/lib/arquivos";
import { faltaNoAssinante } from "@/lib/assinaturas";
import {
  assinantesDaReserva,
  atualizarMinuta,
  enviosDaReserva,
  faltaNoContrato,
  impedeAssinatura,
  minutaDaReserva,
  mudouDepois,
  novaMinutaDaReserva,
  SITUACAO_CONTRATO,
  type SituacaoContrato,
  situacaoContrato,
  vencimentoPassou,
} from "@/lib/contratoReserva";
import { agora, brHora, hoje } from "@/lib/datas";
import { novoId } from "@/lib/formato";
import { nomeCampo, preencher } from "@/lib/juridico";
import { situacaoReserva } from "@/lib/reservas";
import { acao, enviar, useSarto } from "@/lib/store";
import type { Empreendimento, Minuta, PapelAssinante, ReservaLancamento } from "@/lib/tipos";
import { LinhaAnexo } from "./andamento";

const TOM: Record<SituacaoContrato, Tom> = {
  sem: "neutro",
  anexado: "ok",
  rascunho: "neutro",
  em_revisao: "alerta",
  ajustar: "erro",
  liberada: "ok",
  enviado: "alerta",
  assinado: "ok",
  cancelado: "erro",
};
const PAPEIS: PapelAssinante[] = ["proponente", "incorporadora", "sarto", "testemunha", "outro"];
/** "Estado civil" vira "estado civil" no meio da frase; siglas como RG ficam como estão */
const lista = (l: string[]) => l.map((x) => (/^.[\p{Ll}-]/u.test(x) ? x[0].toLowerCase() + x.slice(1) : x)).join(", ");

/**
 * O contrato de reserva, do modelo à assinatura: gera com a ficha salva, a Gabi revisa em Minutas e o
 * liberado vai para o ClickSign. O servidor confere tudo de novo antes de mandar. O contrato assinado fora
 * do painel entra como anexo e dispensa esse caminho.
 */
export function ContratoDaReserva({ e, r, instante, naoSalva }: { e: Empreendimento; r: ReservaLancamento; instante: string; naoSalva: boolean }) {
  const { dados, regras } = useSarto();
  const router = useRouter();
  const cfg = useClicksign();
  const [assinantes, setAssinantes] = useState<ReturnType<typeof comChave>[] | null>(null);
  const [indo, setIndo] = useState(false);
  const [refaz, setRefaz] = useState(false);

  const minuta = minutaDaReserva(r, dados.minutas);
  const envios = enviosDaReserva(r, dados.assinaturas);
  const modelo = dados.modelos.find((m) => m.id === (minuta?.modeloId ?? e.contrato?.modeloId));
  const s = situacaoContrato(minuta, envios, r.docs?.contrato);
  const daReserva = situacaoReserva(r, instante);
  const ativa = daReserva === "confirmada" || daReserva === "paga";
  const vazio = !minuta && !envios.length && s !== "anexado";
  if (vazio && daReserva === "encerrada") return null;

  const falta = faltaNoContrato(r, e);
  const mudou = minuta ? mudouDepois(minuta, r, e, modelo, hoje()).map(nomeCampo) : [];
  const noClicksign = s === "enviado" || s === "assinado";
  // na fila ainda não há unidade para contratar, e o que está no ClickSign volta assinado sozinho
  const anexa = !!r.docs?.contrato || (!noClicksign && daReserva !== "fila" && daReserva !== "encerrada");
  const venceu = !!minuta && s === "liberada" && vencimentoPassou(minuta, modelo, hoje());
  const impede = impedeAssinatura({ reserva: r, empreendimento: e, minuta, modelo, envios, agora: instante, hoje: hoje() });

  const gerar = () => {
    if (!modelo) return;
    const m = novaMinutaDaReserva(r, e, modelo, { id: novoId(), agora: agora(), hoje: hoje(), prazo: new Date(Date.now() + regras.prazoMinutaHoras * 36e5).toISOString() });
    acao().salvar("minutas", m);
    acao().registrar("Lançamentos", `gerou o contrato de reserva da unidade ${r.unidade}, ${e.nome}`);
    router.push(`/minutas?m=${m.id}`);
  };
  const editadaAMao = (m: Minuta) => !!m.texto && (!modelo || m.texto !== preencher(modelo.corpo, m.campos));
  const atualizar = () => {
    if (!minuta) return;
    acao().salvar("minutas", atualizarMinuta(minuta, r, e, hoje()));
    acao().avisar("Contrato atualizado com a ficha. Confira e mande para a Gabi.", "ok");
    setRefaz(false);
    setAssinantes(null);
  };
  const mandar = async () => {
    setIndo(true);
    try {
      // a ficha e a minuta precisam estar no banco antes: o servidor monta o contrato com o que está lá
      await enviar();
      if (await mandarAoClicksign({ reservaId: r.id, assinantes })) setAssinantes(null);
    } finally {
      setIndo(false);
    }
  };
  const conferir = async () => {
    setIndo(true);
    await conferirNoClicksign({ reservaId: r.id }, "Assinado por todos. O contrato assinado está aqui na reserva.");
    setIndo(false);
  };

  return (
    <section aria-label="Contrato de reserva" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[13px] font-semibold uppercase tracking-wide">Contrato</h3>
        <Selo tom={TOM[s]}>{SITUACAO_CONTRATO[s]}</Selo>
      </div>

      {vazio && !ativa && daReserva !== "promessa" && <p className="text-[13px] text-cinza">O contrato é gerado depois que a incorporadora confirmar a unidade.</p>}
      {vazio && ativa && !modelo && (
        <Nota>
          Falta o modelo do contrato da incorporadora. A Gabi sobe o Word em{" "}
          <Link className="underline underline-offset-4" href="/minutas">
            Minutas e modelos
          </Link>
          , e você escolhe o modelo em Editar cadastro, no card do lançamento.
        </Nota>
      )}
      {vazio && ativa && modelo && (
        <>
          {falta.cliente.length > 0 && <p className="text-[13px]">Na ficha do cliente falta: {lista(falta.cliente)}.</p>}
          {falta.lancamento.length > 0 && <p className="text-[13px]">No cadastro do lançamento falta: {lista(falta.lancamento)}.</p>}
          {falta.cliente.length + falta.lancamento.length > 0 && (
            <p className="text-[13px] text-cinza">Dá para gerar assim: o que falta aparece em destaque no contrato, e a Gabi só libera completo.</p>
          )}
          {naoSalva && <p className="text-[13px] text-cinza">Salve a reserva antes de gerar: o contrato usa o que está salvo.</p>}
          <Botao tom="cheio" icone={FilePlus2} disabled={naoSalva} onClick={gerar}>
            Gerar contrato
          </Botao>
        </>
      )}

      {minuta && (
        <>
          {s === "rascunho" && <p className="text-[13px]">Abra, confira os campos e mande para a Gabi revisar.</p>}
          {s === "em_revisao" && <p className="text-[13px]">A Gabi revisa até {brHora(minuta.prazo)}.</p>}
          {s === "ajustar" && <p className="text-[13px]">A Gabi devolveu{minuta.notas.trim() ? `: ${minuta.notas.trim()}` : "."}</p>}
          {s === "liberada" && minuta.revisao && (
            <p className="text-[13px]">
              Liberado por {minuta.revisao.por} em {brHora(minuta.revisao.em)}.
            </p>
          )}
          {mudou.length > 0 && s !== "anexado" && (
            <Nota tom="alerta">
              {noClicksign
                ? `A ficha mudou depois do envio: ${lista(mudou)}. ${s === "assinado" ? "O contrato assinado tem os dados antigos." : "Para refazer, cancele o envelope no ClickSign e confira aqui."}`
                : `A ficha mudou depois do contrato: ${lista(mudou)}. Atualize e mande para a Gabi de novo.`}
            </Nota>
          )}
          {venceu && !mudou.length && (
            <Nota tom="alerta">O vencimento da reserva escrito no contrato, {minuta.campos.reserva_vencimento}, já passou. Atualize as datas e mande para a Gabi de novo.</Nota>
          )}
          <div className="flex flex-wrap gap-2">
            <Link className={estiloBotao()} href={`/minutas?m=${minuta.id}`}>
              <FileText size={16} aria-hidden /> Abrir o contrato
            </Link>
            {(mudou.length > 0 || venceu) && !noClicksign && s !== "anexado" && (
              <Botao tom="cheio" icone={RefreshCw} onClick={() => (editadaAMao(minuta) ? setRefaz(true) : atualizar())}>
                Atualizar o contrato
              </Botao>
            )}
            {!impede && cfg?.ligado && !assinantes && (
              <Botao tom="cheio" icone={Send} onClick={() => setAssinantes(assinantesDaReserva(r, e).map(comChave))}>
                Mandar para assinatura
              </Botao>
            )}
          </div>
          {!impede && cfg && !cfg.ligado && <Nota>O envio pelo ClickSign aparece aqui quando a chave de acesso estiver na Vercel.</Nota>}
        </>
      )}

      {assinantes && !impede && (
        <div className="space-y-4 rounded-xl bg-linho px-4 py-4">
          <ListaAssinantes lista={assinantes} onMuda={setAssinantes} papeis={PAPEIS} novo="testemunha" />
          <p className="text-[12px] text-cinza">Vai o texto que a Gabi liberou. Cada pessoa recebe o pedido do ClickSign em nome da Sarto.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Botao tom="texto" onClick={() => setAssinantes(null)}>
              Cancelar
            </Botao>
            <Botao tom="cheio" disabled={!assinantes.length || assinantes.some(faltaNoAssinante)} carregando={indo} onClick={mandar}>
              {`Enviar para ${assinantes.length} ${assinantes.length === 1 ? "assinante" : "assinantes"}`}
            </Botao>
          </div>
        </div>
      )}

      {envios.map((a) => (
        <EnvioFeito key={a.id} a={a}>
          {a.assinado && (
            <Botao pequeno icone={FileText} onClick={() => void abrir(a.assinado?.chave ?? "", a.assinado?.nome)}>
              Abrir o contrato assinado
            </Botao>
          )}
        </EnvioFeito>
      ))}
      {s === "enviado" && daReserva === "encerrada" && (
        <Nota tom="alerta">A reserva foi encerrada, mas o contrato continua à espera de assinatura. Cancele o envelope no ClickSign.</Nota>
      )}
      {s === "enviado" && cfg?.ligado && (
        <Botao pequeno disabled={indo} onClick={conferir}>
          Conferir agora
        </Botao>
      )}

      {anexa && <LinhaAnexo r={r} id="contrato" nome="Contrato assinado" dica="PDF ou fotos, quando ele foi feito fora do painel." travado={daReserva === "encerrada"} />}

      <Confirmar
        aberta={refaz}
        titulo="Atualizar o contrato?"
        texto="O texto foi editado à mão. Ao atualizar, ele volta ao do modelo, com os dados novos da ficha."
        sim="Atualizar"
        onSim={atualizar}
        onNao={() => setRefaz(false)}
      />
    </section>
  );
}
