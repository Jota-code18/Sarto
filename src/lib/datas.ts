/** Datas em ISO curto (aaaa-mm-dd), sempre no fuso local de quem usa. */
export type Dia = string;

const p2 = (n: number) => String(n).padStart(2, "0");
const isoDe = (d: Date): Dia => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const hoje = (): Dia => isoDe(new Date());
/** O dia no Brasil, para as rotas: o servidor roda em UTC e, depois das 21h, já estaria no dia seguinte */
export const hojeNoBrasil = (d = new Date()): Dia => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(d);
export const agora = () => new Date().toISOString();
export const paraData = (d: Dia) => {
  const [a, m, dd] = d.slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, dd);
};
export const maisDias = (d: Dia, n: number) => {
  const x = paraData(d);
  x.setDate(x.getDate() + n);
  return isoDe(x);
};
/** Soma meses sem estourar o fim do mês (31/01 + 1 = 28/02) */
export const maisMeses = (d: Dia, n: number) => {
  const x = paraData(d);
  const dia = x.getDate();
  x.setDate(1);
  x.setMonth(x.getMonth() + n);
  const ult = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(dia, ult));
  return isoDe(x);
};
export const diasEntre = (a: Dia, b: Dia) => Math.round((paraData(b).getTime() - paraData(a).getTime()) / 864e5);
export const competencia = (d: Dia) => d.slice(0, 7);
export const diaNoMes = (comp: string, dia: number): Dia => {
  const [a, m] = comp.split("-").map(Number);
  const ult = new Date(a, m, 0).getDate();
  return `${comp}-${p2(Math.min(dia, ult))}`;
};
export const maisComp = (comp: string, n: number) => competencia(maisMeses(`${comp}-01`, n));

export const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export const br = (d?: Dia | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
export const brCurto = (d?: Dia | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "—");
export const brComp = (c: string) => `${MESES[Number(c.slice(5, 7)) - 1].slice(0, 3)}/${c.slice(2, 4)}`;
export const brCompLongo = (c: string) => `${MESES[Number(c.slice(5, 7)) - 1]} de ${c.slice(0, 4)}`;
export const brHora = (iso: string) => {
  const d = new Date(iso);
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
export const diaSemana = (d: Dia) => DIAS[paraData(d).getDay()];
export const porExtenso = (d: Dia) => {
  const x = paraData(d);
  return `${x.getDate()} de ${MESES[x.getMonth()]} de ${x.getFullYear()}`;
};
/** Segunda-feira da semana de `d` */
export const segundaDe = (d: Dia) => maisDias(d, -((paraData(d).getDay() + 6) % 7));

export function prazo(d: Dia, ref = hoje()) {
  const n = diasEntre(ref, d);
  if (n === 0) return "hoje";
  if (n === 1) return "amanhã";
  if (n === -1) return "ontem";
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`;
}

/** Lê 24/11/2026 ou 2026-11-24 */
export function lerData(t: string): Dia | null {
  const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  const i = /(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return i ? i[0] : null;
}

/** Domingo de Páscoa (algoritmo de Meeus) */
function pascoa(ano: number): Dia {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${p2(mes)}-${p2(dia)}`;
}

/** Dias sem expediente bancário no país: feriados nacionais, Carnaval, Sexta-feira Santa e Corpus Christi */
function feriados(ano: number): Set<Dia> {
  const p = pascoa(ano);
  const fixos = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"].map((x) => `${ano}-${x}`);
  return new Set([...fixos, maisDias(p, -48), maisDias(p, -47), maisDias(p, -2), maisDias(p, 60)]);
}

const diaUtil = (d: Dia) => {
  const s = paraData(d).getDay();
  return s !== 0 && s !== 6 && !feriados(Number(d.slice(0, 4))).has(d.slice(0, 10));
};

/** N dias úteis depois de `d` (o próprio dia não conta) */
export function maisDiasUteis(d: Dia, n: number): Dia {
  let x = d.slice(0, 10);
  for (let i = 0; i < n; ) {
    x = maisDias(x, 1);
    if (diaUtil(x)) i++;
  }
  return x;
}
