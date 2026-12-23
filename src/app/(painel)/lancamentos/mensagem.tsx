"use client";
import { useId, useState } from "react";
import { Copiar, Escolha } from "@/componentes/ui";
import { mensagemDaUnidade } from "@/lib/mensagemUnidade";
import { opcoesDaReserva } from "@/lib/reservas";
import type { SiteDoLancamento } from "@/lib/siteLancamento";
import type { Empreendimento } from "@/lib/tipos";

/** A unidade em texto para o WhatsApp do cliente. O painel só copia: quem manda é o corretor */
export function MensagemAoCliente({ e, unidade, site }: { e: Empreendimento; unidade: string; site: SiteDoLancamento | null }) {
  const id = useId();
  const [vaga, setVaga] = useState<"sem" | "com">("sem");
  const [opcao, setOpcao] = useState("");
  const temVaga = !!e.tabela?.blocos.some((b) => b.vaga);
  const opcoes = opcoesDaReserva(e);
  const texto = mensagemDaUnidade(e, unidade, { vaga: vaga === "com", opcao: opcoes.includes(opcao) ? opcao : "", site });
  return (
    <section aria-label="Mensagem para o cliente">
      <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Mensagem para o cliente</h3>
      <div className="mb-2 grid gap-2 sm:grid-cols-2">
        {temVaga && (
          <Escolha
            rotulo="Vaga na mensagem"
            valor={vaga}
            onMuda={setVaga}
            opcoes={[
              { id: "sem", nome: "Sem vaga" },
              { id: "com", nome: "Com vaga" },
            ]}
          />
        )}
        {opcoes.length > 0 && (
          <Escolha rotulo="Condição na mensagem" valor={opcao} onMuda={setOpcao} opcoes={[{ id: "", nome: "Só o valor" }, ...opcoes.map((o) => ({ id: o, nome: o }))]} />
        )}
      </div>
      <label htmlFor={id} className="sr-only">
        Texto da mensagem
      </label>
      <textarea id={id} readOnly rows={12} className="campo mb-2 text-[13px]" value={texto} />
      <Copiar texto={texto} pequeno={false}>
        Copiar mensagem
      </Copiar>
    </section>
  );
}
