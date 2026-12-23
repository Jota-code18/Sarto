"use client";
import { FilePlus2, FileText, Printer, RefreshCw, Send } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { TOM_CONTRATO } from "@/componentes/assinatura";
import { Botao, Confirmar, estiloBotao, Nota, Selo } from "@/componentes/ui";
import { atualizarTexto, type Fontes, faltaNoTexto, minutaDoCaso, modeloDoTexto, novoTexto, SITUACAO_TEXTO, textoMudou } from "@/lib/acordo";
import type { SituacaoContrato } from "@/lib/contratoReserva";
import { agora, brHora, hoje } from "@/lib/datas";
import { novoId } from "@/lib/formato";
import { nomeCampo, nomesEmLista, preencher } from "@/lib/juridico";
import { acao, useSarto } from "@/lib/store";
import { podeVer } from "@/lib/telas";
import type { Despejo, TextoDespejo } from "@/lib/tipos";

const FALAS = {
  notificacao: { o: "a notificação", titulo: "Texto da notificação", feito: "Notificação gerada", liberado: "Liberada" },
  acordo: { o: "o acordo", titulo: "Texto do acordo", feito: "Acordo gerado", liberado: "Liberado" },
} as const;
const SEM_ACESSO: string[] = [];

/** A minuta e o modelo de um dos textos do caso, e o que mudou depois que ele foi escrito */
export function useTexto(doc: TextoDespejo, x: Fontes) {
  const { dados } = useSarto();
  const minuta = minutaDoCaso(x.d, doc, dados.minutas);
  const modelo = minuta ? dados.modelos.find((m) => m.id === minuta.modeloId) : modeloDoTexto(doc, dados.modelos);
  return { minuta, modelo, mudou: minuta ? textoMudou(minuta, x, modelo) : [] };
}

/**
 * Um texto do caso, do modelo à liberação: gera com o que está na tela (o caso é salvo antes), vai para a Gabi e,
 * se a dívida ou o contrato mudar, avisa e atualiza. `espera`: o que ainda falta para dar para gerar.
 */
export function TextoDoCaso({
  doc,
  x,
  s,
  espera,
  guardar,
  children,
}: {
  doc: TextoDespejo;
  x: Fontes;
  s: SituacaoContrato;
  espera?: string;
  guardar: () => Despejo;
  children?: ReactNode;
}) {
  const { regras } = useSarto();
  const perfil = useSarto((e) => e.perfil);
  const acessos = useSarto((e) => e.sessao?.acessos ?? SEM_ACESSO);
  const { salvar, avisar, registrar } = acao();
  const [refaz, setRefaz] = useState(false);
  const { minuta, modelo, mudou } = useTexto(doc, x);
  const f = FALAS[doc];
  const abreMinutas = podeVer(perfil, "/minutas", acessos);
  const falta = faltaNoTexto(doc, x.k);
  // assinado, em assinatura ou feito fora do painel: o texto não muda mais por aqui
  const fechado = s === "enviado" || s === "assinado" || s === "anexado";
  const prazo = () => new Date(Date.now() + regras.prazoMinutaHoras * 36e5).toISOString();

  const gerar = () => {
    if (!modelo) return;
    const m = novoTexto(doc, { ...x, d: guardar() }, modelo, { id: novoId(), agora: agora(), hoje: hoje(), prazo: prazo() });
    salvar("minutas", m);
    registrar("Jurídico", `gerou ${f.o} (${x.k.imovel})`);
    avisar(`${f.feito}. Confira o texto e mande para a Gabi.`);
  };
  const editadoAMao = !!minuta?.texto && (!modelo || minuta.texto !== preencher(modelo.corpo, minuta.campos));
  const atualizar = () => {
    if (!minuta) return;
    salvar("minutas", atualizarTexto(minuta, { ...x, d: guardar() }));
    avisar("Texto atualizado. Confira e mande para a Gabi.");
    setRefaz(false);
  };
  const mandar = () => {
    if (!minuta) return;
    salvar("minutas", { ...minuta, status: "em_revisao", prazo: prazo() });
    registrar("Jurídico", `enviou para revisão: ${minuta.titulo}`);
    avisar("Na revisão da Gabi");
  };

  return (
    <section aria-label={f.titulo} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[15px] font-semibold">{f.titulo}</h3>
        <Selo tom={TOM_CONTRATO[s]}>{SITUACAO_TEXTO[s]}</Selo>
      </div>

      {!minuta && !fechado && (
        <>
          {!modelo && (
            <Nota>
              Falta o modelo. A Gabi sobe o Word em Minutas e modelos, com o campo <code>{doc === "acordo" ? "{{acordo_parcelas}}" : "{{prazo_pagamento}}"}</code>.
            </Nota>
          )}
          {modelo && espera && <p className="text-cinza">{espera}</p>}
          {modelo && !espera && (
            <>
              {falta.length > 0 && (
                <p>
                  No contrato falta: {falta.join(", ")}. <span className="text-cinza">Dá para gerar assim, mas a Gabi só libera completo.</span>
                </p>
              )}
              <Botao tom="cheio" icone={FilePlus2} onClick={gerar}>
                Gerar {f.o}
              </Botao>
            </>
          )}
        </>
      )}

      {minuta && (
        <>
          {s === "rascunho" && <p>Confira o texto e mande para a Gabi revisar.</p>}
          {s === "em_revisao" && <p>A Gabi revisa até {brHora(minuta.prazo)}.</p>}
          {s === "ajustar" && <p>A Gabi devolveu{minuta.notas.trim() ? `: ${minuta.notas.trim()}` : "."}</p>}
          {s === "liberada" && minuta.revisao && (
            <p>
              {f.liberado} por {minuta.revisao.por} em {brHora(minuta.revisao.em)}.
            </p>
          )}
          {mudou.length > 0 && s !== "anexado" && s !== "assinado" && (
            <Nota tom="alerta">
              O caso mudou depois do texto: {nomesEmLista(mudou.map(nomeCampo))}.{" "}
              {s === "enviado" ? "Para refazer, cancele o envelope no ClickSign e confira aqui." : "Atualize e mande para a Gabi de novo."}
            </Nota>
          )}
          <div className="flex flex-wrap gap-2">
            {abreMinutas ? (
              <Link className={estiloBotao()} href={`/minutas?m=${encodeURIComponent(minuta.id)}`}>
                <FileText size={16} aria-hidden /> Abrir o texto
              </Link>
            ) : (
              <a className={estiloBotao()} href={`/imprimir?tipo=minuta&id=${encodeURIComponent(minuta.id)}`} target="_blank" rel="noreferrer">
                <FileText size={16} aria-hidden /> Ver o texto
              </a>
            )}
            {doc === "notificacao" && s === "liberada" && !mudou.length && (
              <a className={estiloBotao("cheio")} href={`/imprimir?tipo=minuta&id=${encodeURIComponent(minuta.id)}`} target="_blank" rel="noreferrer">
                <Printer size={16} aria-hidden /> PDF para enviar
              </a>
            )}
            {mudou.length > 0 && !fechado && (
              <Botao tom="cheio" icone={RefreshCw} onClick={() => (editadoAMao ? setRefaz(true) : atualizar())}>
                Atualizar o texto
              </Botao>
            )}
            {!mudou.length && (s === "rascunho" || s === "ajustar") && (
              <Botao tom="cheio" icone={Send} onClick={mandar}>
                Mandar para a Gabi
              </Botao>
            )}
          </div>
        </>
      )}
      {children}

      <Confirmar
        aberta={refaz}
        titulo="Atualizar o texto?"
        texto="O texto foi editado à mão. Ao atualizar, ele volta ao do modelo, com os dados novos do caso."
        sim="Atualizar"
        onSim={atualizar}
        onNao={() => setRefaz(false)}
      />
    </section>
  );
}
