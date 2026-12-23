import { linhasDoExtrato } from "@/lib/fatura";
import { brl } from "@/lib/formato";
import type { Cobranca, Repasse } from "@/lib/tipos";

/** O que soma ou sai do repasse além do aluguel e da taxa: lançamentos, encargos inclusos, IR, tarifa e descontos */
export function OutrosDoRepasse({ r, c }: { r: Repasse; c?: Cobranca }) {
  const outros = linhasDoExtrato(r, c)
    .slice(1)
    .filter(([n]) => !/^(Taxa de administração|Intermediação)/.test(n));
  if (!outros.length && !r.rescisoriaSarto) return <>—</>;
  return (
    <span className="block">
      {outros.length > 0 && brl(outros.reduce((a, [, v]) => a + v, 0))}
      {outros.map(([n, v], i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: dois lançamentos podem ter o mesmo nome e valor
        <span key={i} className="block max-w-44 whitespace-normal text-[12px] text-cinza md:ml-auto">
          {n}
          {outros.length > 1 && `: ${brl(v)}`}
        </span>
      ))}
      {r.rescisoriaSarto ? <span className="block text-[12px] text-cinza">multa rescisória: Sarto {brl(r.rescisoriaSarto)}</span> : null}
    </span>
  );
}
