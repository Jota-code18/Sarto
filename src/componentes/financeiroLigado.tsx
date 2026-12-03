"use client";
import Link from "next/link";
import { br } from "@/lib/datas";
import { aDescontar, DESCONTAR_DE, nomeConta, tipoDe } from "@/lib/financeiro";
import { brl } from "@/lib/formato";
import { useSarto } from "@/lib/store";
import { Selo } from "./ui";

/**
 * Receitas e despesas ligadas a um contrato de locação ou a uma venda, com o que a Sarto pagou por
 * alguém e ainda falta descontar. Quem não lê o financeiro não recebe as contas: o quadro some.
 */
export function FinanceiroLigado({ por, id }: { por: "contratoId" | "vendaId"; id: string }) {
  const contas = useSarto((s) => s.dados.contasPagar).filter((c) => c[por] === id);
  if (!contas.length) return null;
  const falta = aDescontar(contas);
  const ordem = [...contas].sort((a, b) => (b.pagoEm ?? b.vencimento).localeCompare(a.pagoEm ?? a.vencimento));
  return (
    <section className="mt-6">
      <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Financeiro ligado</h3>
      {falta.length > 0 && (
        <p className="mb-2 rounded-[var(--radius-cartao)] bg-alerta/10 px-3 py-2 text-[13px]">
          Falta descontar <b>{brl(falta.reduce((a, c) => a + (c.baixa?.total ?? Math.abs(c.valor)), 0))}</b>:{" "}
          {falta.map((c) => `${nomeConta(c)} de ${c.descontar?.nome || DESCONTAR_DE.find((x) => x.id === c.descontar?.de)?.nome.toLowerCase()}`).join("; ")}.
        </p>
      )}
      <ul className="divide-y divide-linha text-[14px]">
        {ordem.map((c) => {
          const pagar = tipoDe(c) === "pagar";
          return (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                {nomeConta(c)} <span className="text-cinza">· {c.pagoEm ? `${pagar ? "paga" : "recebida"} ${br(c.pagoEm)}` : `vence ${br(c.vencimento)}`}</span>
              </span>
              <span className="flex items-center gap-2">
                {c.descontar && !c.descontar.feito && <Selo tom="alerta">a descontar</Selo>}
                <b className={pagar ? "text-erro" : "text-ok"}>{brl((pagar ? -1 : 1) * (c.baixa?.total ?? Math.abs(c.valor)))}</b>
              </span>
            </li>
          );
        })}
      </ul>
      <Link href="/financeiro" className="mt-2 inline-flex min-h-11 items-center text-[13px] underline underline-offset-4">
        Abrir no financeiro
      </Link>
    </section>
  );
}
