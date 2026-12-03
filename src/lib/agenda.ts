import { type Dia, diasEntre } from "./datas";

/** Aniversário mm-dd: dias que faltam a partir de `ref` */
export function faltaAniversario(mmdd: string, ref: Dia) {
  const ano = Number(ref.slice(0, 4));
  let d = `${ano}-${mmdd}`;
  if (d < ref) d = `${ano + 1}-${mmdd}`;
  return diasEntre(ref, d);
}
