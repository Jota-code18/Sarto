"use client";
import { Check, FileText, ListChecks, Plus, RotateCcw, Send, X } from "lucide-react";
import { useId, useState } from "react";
import { comChave, conferirNoClicksign, EnvioFeito, ListaAssinantes, mandarAoClicksign, useClicksign } from "@/componentes/assinatura";
import { Dinheiro, Formulario, type GrupoDef } from "@/componentes/formulario";
import { Anexar, Botao, Nota } from "@/componentes/ui";
import {
  acordoPago,
  assinantesDoAcordo,
  diferenca,
  enviosDoCaso,
  type Fontes,
  faltaAssinante,
  faltaNoPlano,
  impedeAcordo,
  montarParcelas,
  mudarAcordo,
  mudarPlano,
  nomeParcela,
  novoAcordo,
  parcelasAtrasadas,
  situacaoAcordo,
  totalAcordo,
} from "@/lib/acordo";
import { abrir } from "@/lib/arquivos";
import { faltaNoAssinante } from "@/lib/assinaturas";
import { br, brHora, hoje, maisMeses } from "@/lib/datas";
import { debitoDoContrato } from "@/lib/despejo";
import { brl, novoId } from "@/lib/formato";
import { acao, enviar, useSarto } from "@/lib/store";
import type { AcordoDespejo, Anexo, Despejo, PapelAssinante, ParcelaAcordo } from "@/lib/tipos";
import { TextoDoCaso, useTexto } from "./texto";

const PAPEIS: PapelAssinante[] = ["proprietario", "coproprietario", "procurador", "inquilino", "fiador", "testemunha", "sarto", "outro"];
type Plano = AcordoDespejo["plano"] & Pick<AcordoDespejo, "calculadoEm" | "extras">;
const PLANO: GrupoDef[] = [
  {
    grupo: "Proposta",
    descricao: "O total pode ter desconto ou acréscimo. A diferença aparece no texto.",
    campos: [
      { k: "calculadoEm", nome: "Dívida calculada até", tipo: "data", col: 3 },
      { k: "extras", nome: "Honorários e custas no acordo", tipo: "dinheiro", col: 3 },
      { k: "valor", nome: "Total do acordo", tipo: "dinheiro", col: 6 },
      { k: "entrada", nome: "Entrada", tipo: "dinheiro", col: 3 },
      { k: "entradaEm", nome: "Entrada até", tipo: "data", col: 3, se: (v) => Number(v.entrada) > 0 },
      { k: "vezes", nome: "Número de parcelas", tipo: "numero", col: 3 },
      { k: "primeiraEm", nome: "Primeira parcela em", tipo: "data", col: 3 },
    ],
  },
];

function Parcela({
  p,
  nome,
  travada,
  baixa,
  atrasada,
  onMuda,
  onTira,
}: {
  p: ParcelaAcordo;
  nome: string;
  travada: boolean;
  baixa: boolean;
  atrasada: boolean;
  onMuda: (p: ParcelaAcordo) => void;
  onTira: () => void;
}) {
  const id = useId();
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <span className="w-full font-medium sm:w-28">{nome}</span>
      {travada ? (
        <span className="min-w-0 flex-1 tabular-nums">
          {brl(p.valor)}, <span className={atrasada ? "font-medium text-erro" : undefined}>até {br(p.em)}</span>
          {p.pago && <span className="block text-[13px] text-cinza">Baixa por {p.pago.por}</span>}
        </span>
      ) : (
        <span className="grid min-w-0 flex-1 grid-cols-2 gap-2">
          <input type="date" className="campo min-w-0" aria-label={`Data: ${nome}`} value={p.em} onChange={(e) => onMuda({ ...p, em: e.target.value })} />
          <label htmlFor={`${id}-v`} className="min-w-0">
            <span className="sr-only">Valor: {nome}</span>
            <Dinheiro id={`${id}-v`} valor={p.valor} onMuda={(valor) => onMuda({ ...p, valor })} />
          </label>
        </span>
      )}
      {baixa &&
        (p.pago ? (
          <span className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              className="campo w-40"
              aria-label={`Paga em: ${nome}`}
              value={p.pago.em}
              onChange={(e) => p.pago && e.target.value && onMuda({ ...p, pago: { ...p.pago, em: e.target.value } })}
            />
            <Botao pequeno tom="texto" icone={RotateCcw} aria-label={`Desfazer a baixa: ${nome}`} onClick={() => onMuda({ id: p.id, em: p.em, valor: p.valor })}>
              Desfazer
            </Botao>
          </span>
        ) : (
          <Botao pequeno icone={Check} aria-label={`Dar baixa: ${nome}`} onClick={() => onMuda({ ...p, pago: { em: hoje(), por: acao().feito().por } })}>
            Dar baixa
          </Botao>
        ))}
      {!travada && !p.pago && <Botao tom="texto" pequeno icone={X} aria-label={`Tirar ${nome}`} onClick={onTira} />}
    </li>
  );
}

/** O parcelamento da dívida: proposta, ok do proprietário, texto revisado pela Gabi, assinatura e baixa das parcelas */
export function Acordo({
  x,
  guardar,
  onMuda,
  onAnexo,
}: {
  x: Fontes;
  guardar: () => Despejo;
  onMuda: (d: Despejo) => void;
  onAnexo: (f: (d: Despejo) => Despejo, a: Anexo | undefined) => void;
}) {
  const { d, k } = x;
  const { dados } = useSarto();
  const cfg = useClicksign();
  const idDono = useId();
  const idFirmado = useId();
  const [assinantes, setAssinantes] = useState<ReturnType<typeof comChave>[] | null>(null);
  const [indo, setIndo] = useState(false);
  const { minuta, modelo } = useTexto("acordo", x);
  const a = d.acordo;
  const divida = (ref: string) => debitoDoContrato(k, x.cobrancas, x.contas, d.comContas, ref || hoje()).total;
  const devido = divida(a?.calculadoEm ?? hoje());
  const envios = enviosDoCaso(d, dados.assinaturas);
  const s = situacaoAcordo(minuta, envios, a?.assinado);

  if (!a)
    return devido > 0 ? (
      <div className="space-y-3">
        <p>
          Dívida até hoje: <b className="font-semibold tabular-nums">{brl(devido)}</b>. O acordo parcela esse valor, com o ok do proprietário e a assinatura pelo ClickSign.
        </p>
        <Botao tom="cheio" icone={Plus} onClick={() => onMuda({ ...d, acordo: novoAcordo(devido) })}>
          Montar acordo
        </Botao>
      </div>
    ) : (
      <p className="text-cinza">Nenhuma fatura vencida em aberto: não há dívida para parcelar.</p>
    );

  const travado = s === "enviado" || s === "assinado" || s === "anexado";
  const total = totalAcordo(a);
  const muda = (n: AcordoDespejo) => onMuda({ ...d, acordo: mudarAcordo(a, n) });
  const mudaParcelas = (parcelas: ParcelaAcordo[]) => muda({ ...a, parcelas });
  const plano: Plano = { ...a.plano, calculadoEm: a.calculadoEm, extras: a.extras };
  const faltaPlano = faltaNoPlano(a.plano);
  const atrasadas = parcelasAtrasadas(d);
  const pago = acordoPago(d);
  const impede = impedeAcordo({ ...x, minuta, modelo, envios, hoje: hoje() });

  const mandar = async () => {
    setIndo(true);
    try {
      // o caso e o texto precisam estar no banco antes: o servidor monta o acordo com o que está lá
      guardar();
      await enviar();
      if (await mandarAoClicksign({ despejoId: d.id, assinantes })) setAssinantes(null);
    } finally {
      setIndo(false);
    }
  };
  const conferir = async () => {
    setIndo(true);
    await conferirNoClicksign({ despejoId: d.id }, "Assinado por todos. O acordo assinado está aqui no caso.");
    setIndo(false);
  };
  const faltaQuem = assinantes && faltaAssinante(k, assinantes);

  return (
    <div className="space-y-8">
      {atrasadas.length > 0 && (
        <Nota tom="erro">
          {nomeParcela(a, a.parcelas.indexOf(atrasadas[0]))} atrasada desde {br(atrasadas[0].em)}. Pelo acordo, as outras vencem junto e volta a valer a dívida original, menos o
          que já foi pago.
        </Nota>
      )}
      {pago && !d.fim && (
        <Nota tom="ok">
          <span className="flex flex-wrap items-center justify-between gap-3">
            <span>Todas as parcelas estão pagas. Dê baixa nas faturas em Cobranças e encerre o caso.</span>
            <Botao pequeno onClick={() => onMuda({ ...d, fim: { como: "acordo", em: hoje() } })}>
              Encerrar como acordo cumprido
            </Botao>
          </span>
        </Nota>
      )}

      {!travado && (
        <div className="space-y-3">
          <Formulario<Plano>
            grupos={PLANO}
            valor={plano}
            onMuda={({ calculadoEm, extras, ...p }) => muda(mudarPlano(a, { ...a, calculadoEm, extras, plano: { ...p, vezes: Math.round(p.vezes) } }, divida))}
          />
          <p className="text-[13px] text-cinza">
            Dívida até {br(a.calculadoEm || hoje())}: <span className="tabular-nums">{brl(devido)}</span>, com multa e juros do contrato.
          </p>
          {faltaPlano && <p className="text-[13px] text-erro">{faltaPlano}</p>}
          <Botao icone={ListChecks} disabled={!!faltaPlano} onClick={() => mudaParcelas(montarParcelas(a.plano, novoId))}>
            {a.parcelas.length ? "Montar as parcelas de novo" : "Montar as parcelas"}
          </Botao>
        </div>
      )}

      {a.parcelas.length > 0 && (
        <section aria-labelledby="parcelas-acordo">
          <h3 id="parcelas-acordo" className="text-[15px] font-semibold">
            Parcelas
          </h3>
          <ul className="mt-2 divide-y divide-linha border-y border-linha">
            {a.parcelas.map((p, i) => (
              <Parcela
                key={p.id}
                p={p}
                nome={nomeParcela(a, i)}
                travada={travado}
                baixa={!!d.acordoEm && !d.fim}
                atrasada={atrasadas.includes(p)}
                onMuda={(n) => mudaParcelas(a.parcelas.map((y) => (y.id === p.id ? n : y)))}
                onTira={() => mudaParcelas(a.parcelas.filter((y) => y.id !== p.id))}
              />
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p>
              Total: <b className="font-semibold tabular-nums">{brl(total)}</b>
              {devido > 0 && <span className="text-cinza">, {diferenca(total, devido, a.extras)}</span>}
            </p>
            {!travado && (
              <Botao
                pequeno
                icone={Plus}
                onClick={() => mudaParcelas([...a.parcelas, { id: novoId(), em: maisMeses(a.parcelas.at(-1)?.em || hoje(), 1), valor: a.parcelas.at(-1)?.valor ?? 0 }])}
              >
                Acrescentar parcela
              </Botao>
            )}
          </div>
        </section>
      )}

      {a.parcelas.length > 0 && (!travado || a.dono) && (
        <section aria-labelledby="ok-dono" className="space-y-3">
          <h3 id="ok-dono" className="text-[15px] font-semibold">
            Ok do proprietário
          </h3>
          {a.dono ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                {k.proprietario.nome || "O proprietário"} concordou{a.donoComo?.trim() && `: ${a.donoComo.trim()}`}.{" "}
                <span className="text-[13px] text-cinza">
                  Registrado por {a.dono.por} em {brHora(a.dono.em)}.
                </span>
              </p>
              {!travado && (
                <Botao pequeno tom="texto" icone={RotateCcw} onClick={() => muda({ ...a, dono: undefined })}>
                  Desfazer
                </Botao>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-0 flex-1 basis-60">
                <label htmlFor={idDono} className="mb-1 block text-[12px] font-medium">
                  Como ele concordou
                </label>
                <input id={idDono} className="campo" placeholder="WhatsApp, ligação, e-mail" value={a.donoComo ?? ""} onChange={(e) => muda({ ...a, donoComo: e.target.value })} />
              </div>
              <Botao icone={Check} onClick={() => onMuda({ ...d, acordo: { ...a, dono: acao().feito() } })}>
                Registrar o ok
              </Botao>
              <p className="w-full text-[12px] text-cinza">Vale para estas parcelas. Se uma data ou um valor mudar, o ok é pedido de novo.</p>
            </div>
          )}
        </section>
      )}

      <TextoDoCaso doc="acordo" x={x} s={s} espera={a.parcelas.length ? undefined : "O texto é gerado depois que as parcelas estiverem montadas."} guardar={guardar}>
        {minuta?.status === "liberada" && !travado && impede && <p className="text-cinza">{impede}</p>}
        {!impede && cfg && !cfg.ligado && <Nota>O envio pelo ClickSign aparece aqui quando a chave de acesso estiver na Vercel.</Nota>}
        {!impede && cfg?.ligado && !assinantes && (
          <Botao tom="cheio" icone={Send} onClick={() => setAssinantes(assinantesDoAcordo(k).map(comChave))}>
            Mandar para assinatura
          </Botao>
        )}
        {assinantes && !impede && (
          <div className="space-y-4 rounded-xl bg-linho px-4 py-4">
            <ListaAssinantes lista={assinantes} onMuda={setAssinantes} papeis={PAPEIS} novo="testemunha" />
            {faltaQuem && <Nota tom="alerta">{faltaQuem}</Nota>}
            <p className="text-[12px] text-cinza">Vai o texto que a Gabi liberou. Cada pessoa recebe o pedido do ClickSign em nome da Sarto.</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Botao tom="texto" onClick={() => setAssinantes(null)}>
                Cancelar
              </Botao>
              <Botao tom="cheio" disabled={!!faltaQuem || !assinantes.length || assinantes.some(faltaNoAssinante)} carregando={indo} onClick={mandar}>
                {`Enviar para ${assinantes.length} ${assinantes.length === 1 ? "assinante" : "assinantes"}`}
              </Botao>
            </div>
          </div>
        )}
        {envios.map((e) => (
          <EnvioFeito key={e.id} a={e}>
            {e.assinado && (
              <Botao pequeno icone={FileText} onClick={() => void abrir(e.assinado?.chave ?? "", e.assinado?.nome)}>
                Abrir o acordo assinado
              </Botao>
            )}
          </EnvioFeito>
        ))}
        {s === "enviado" && d.fim && <Nota tom="alerta">O caso foi encerrado, mas o acordo continua à espera de assinatura. Cancele o envelope no ClickSign.</Nota>}
        {s === "enviado" && cfg?.ligado && (
          <Botao pequeno disabled={indo} onClick={conferir}>
            Conferir agora
          </Botao>
        )}
      </TextoDoCaso>

      {(a.assinado || (a.parcelas.length > 0 && s !== "enviado" && s !== "assinado")) && (
        <section aria-labelledby="acordo-fora" className="space-y-3">
          <h3 id="acordo-fora" className="text-[15px] font-semibold">
            Assinado fora do painel
          </h3>
          <Anexar
            anexo={a.assinado}
            pasta="despejo"
            rotulo="acordo assinado"
            travado={!!d.fim}
            onMuda={(anexo) => onAnexo((c) => (c.acordo ? { ...c, acordo: { ...c.acordo, assinado: anexo } } : c), anexo)}
          />
          {a.assinado && (
            <div className="max-w-48">
              <label htmlFor={idFirmado} className="mb-1 block text-[12px] font-medium">
                Acordo firmado em
              </label>
              <input id={idFirmado} type="date" className="campo" value={d.acordoEm ?? ""} onChange={(e) => onMuda({ ...d, acordoEm: e.target.value || undefined })} />
              {!d.acordoEm && <p className="mt-1 text-[12px] text-cinza">Com a data, as parcelas passam a ter baixa e aviso de atraso.</p>}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
