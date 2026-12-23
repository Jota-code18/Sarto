"use client";
import { Download } from "lucide-react";
import { useState } from "react";
import { boletoAberto, boletoDesatualizado, boletosDa, recusaDoBoleto, SITUACAO_BOLETO, textoDoBoleto, valoresDoBoleto } from "@/lib/boletos";
import { br, brHora } from "@/lib/datas";
import { brl } from "@/lib/formato";
import { acao, useSarto } from "@/lib/store";
import type { Boleto, Cobranca, Contrato } from "@/lib/tipos";
import { type LigacaoBoleto, pedirBoleto, useLigacao } from "./ligacoes";
import { Botao, Copiar, estiloBotao, Nota, Selo } from "./ui";

/** Boleto com Pix da fatura: emitir, copiar, conferir no banco e tudo o que já aconteceu com ele */
export function BoletosDaFatura({ c, k }: { c: Cobranca; k: Contrato }) {
  const cfg = useLigacao<LigacaoBoleto>("/api/boletos");
  const todos = useSarto((s) => s.dados.boletos);
  const [indo, setIndo] = useState("");
  const meus = boletosDa(todos, c.id);
  const aberto = boletoAberto(todos, c.id);
  const pendente = meus.find((b) => b.situacao === "enviando");
  const recusado = meus[0]?.situacao === "recusado" ? meus[0] : undefined;
  const naoPode = recusaDoBoleto(c, k);
  const v = valoresDoBoleto(c, k);

  const fazer = async (nome: string, passos: () => Promise<{ boleto?: Boleto; erro?: string }>, ok: (b: Boleto) => string) => {
    setIndo(nome);
    const r = await passos();
    setIndo("");
    acao().avisar(r.boleto ? ok(r.boleto) : (r.erro ?? "Não consegui agora"), r.boleto ? undefined : "erro");
  };
  const emitir = () =>
    fazer(
      "emitir",
      () => pedirBoleto("emitir", c.id),
      (b) => `Boleto de ${brl(b.valor)} emitido`,
    );
  const conferir = (b: Boleto) =>
    fazer(
      "conferir",
      () => pedirBoleto("conferir", b.id),
      (n) => (n.situacao === "pago" ? "Pago: a baixa entrou sozinha" : n.situacao === "baixado" ? "O boleto foi baixado no banco" : "Ainda em aberto no Sicoob"),
    );
  const trocar = (b: Boleto) =>
    fazer(
      "trocar",
      async () => {
        const r = await pedirBoleto("baixar", b.id, "a fatura mudou");
        return r.boleto?.situacao === "baixado" ? pedirBoleto("emitir", c.id) : r;
      },
      (n) => (n.situacao === "pago" ? "Este boleto já foi pago: a baixa entrou" : `Boleto novo de ${brl(n.valor)} emitido`),
    );

  // fatura fechada que nunca teve boleto: não há o que mostrar
  if (!meus.length && (!cfg || c.pagoEm || c.cancelada)) return null;
  return (
    <section aria-label="Boleto e Pix">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide">Boleto e Pix</h3>
      <div className="mt-2 space-y-3">
        {cfg?.ligado && cfg.ambiente === "teste" && <Nota tom="alerta">Ambiente de teste do Sicoob: o boleto não vale e não recebe pagamento.</Nota>}
        {aberto && boletoDesatualizado(aberto, c) && (
          <Nota tom="alerta">
            A fatura mudou e este boleto ainda cobra {brl(aberto.valor)}.{" "}
            <button type="button" className="underline underline-offset-4" disabled={!!indo} onClick={() => trocar(aberto)}>
              Trocar por um boleto novo
            </button>
          </Nota>
        )}
        {aberto && (
          <div>
            <p className="tabular-nums">
              {brl(aberto.valor)}, vence em {br(aberto.vencimento)}
            </p>
            {(aberto.multaPct > 0 || aberto.jurosMes > 0) && (
              <p className="text-[13px] text-cinza">Depois do vencimento, o banco soma a multa e os juros: não precisa de segunda via.</p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {aberto.pix && <Copiar texto={aberto.pix}>Copiar Pix</Copiar>}
              {aberto.linha && <Copiar texto={aberto.linha}>Copiar linha digitável</Copiar>}
              {cfg?.ligado && (
                <>
                  <a className={estiloBotao("linha", true)} href={`/api/boletos?pdf=${encodeURIComponent(aberto.id)}`} download>
                    <Download aria-hidden size={15} /> Baixar PDF
                  </a>
                  <Botao pequeno carregando={indo === "conferir"} disabled={!!indo} onClick={() => conferir(aberto)}>
                    Conferir no banco
                  </Botao>
                </>
              )}
            </div>
          </div>
        )}
        {pendente && !aberto && <Nota tom="alerta">O último envio ficou sem resposta. Emitir de novo confere antes se o boleto entrou no banco.</Nota>}
        {recusado?.erro && !aberto && <Nota tom="erro">O Sicoob recusou: {recusado.erro}</Nota>}
        {meus.some((b) => b.situacao === "pago" && b.erro) && <Nota tom="erro">{meus.find((b) => b.situacao === "pago" && b.erro)?.erro}</Nota>}
        {!aberto &&
          !c.pagoEm &&
          !c.cancelada &&
          cfg &&
          (!cfg.ligado ? (
            <p className="text-[13px] text-cinza">O Sicoob ainda não está ligado ao painel. Quando estiver, o boleto com Pix sai daqui e a baixa entra sozinha.</p>
          ) : naoPode ? (
            <p className="text-[13px] text-cinza">{naoPode}.</p>
          ) : (
            <Botao carregando={indo === "emitir"} disabled={!!indo} onClick={emitir}>
              Emitir boleto de {brl(v.valor)}
            </Botao>
          ))}
        {meus.length > 0 && (
          <details>
            <summary className="toque text-[13px] underline underline-offset-4">Histórico de boletos ({meus.length})</summary>
            <ul className="mt-2 space-y-3">
              {meus.map((b) => (
                <li key={b.id} className="text-[13px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium tabular-nums">{brl(b.valor)}</span>
                    <Selo tom={SITUACAO_BOLETO[b.situacao].tom}>{textoDoBoleto(b)}</Selo>
                    {b.nossoNumero && <span className="text-cinza">nosso número {b.nossoNumero}</span>}
                    {b.ambiente === "teste" && <span className="text-cinza">teste</span>}
                  </div>
                  <ol className="mt-1 text-cinza">
                    {b.historico.map((h) => (
                      <li key={h.em + h.texto}>
                        {brHora(h.em)}: {h.texto}
                      </li>
                    ))}
                  </ol>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}
