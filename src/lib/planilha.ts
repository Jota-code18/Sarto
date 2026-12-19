import { lerCsv } from "./extrato";
import { semAcento } from "./formato";

export type Linha = Record<string, string>;

const chave = (c: string) =>
  semAcento(c)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

const desfazer = (t: string) =>
  t
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");

const textos = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => desfazer(m[1])).join("");

const coluna = (ref: string) => [...ref.replace(/\d+/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Linhas de cada aba do .xlsx, na ordem das abas: texto e número (de fórmula, o último valor calculado). */
export async function lerAbasXlsx(dados: ArrayBuffer | Uint8Array): Promise<string[][][]> {
  const { default: PizZip } = await import("pizzip");
  const z = new PizZip(dados);
  const comp = [...(z.file("xl/sharedStrings.xml")?.asText() ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1]));
  const abas = Object.keys(z.files)
    .filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return abas.map((aba) => {
    const xml = z.file(aba)?.asText() ?? "";
    const linhas: string[][] = [];
    for (const l of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cels: string[] = [];
      for (const c of l[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /r="([A-Z]+\d+)"/.exec(c[1])?.[1];
        const tipo = /t="(\w+)"/.exec(c[1])?.[1];
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1] ?? "";
        const i = ref ? coluna(ref) : cels.length;
        cels[i] = tipo === "s" ? (comp[Number(v)] ?? "") : tipo === "inlineStr" ? textos(c[2] ?? "") : desfazer(v);
      }
      linhas.push(Array.from(cels, (x) => (x ?? "").trim()));
    }
    return linhas;
  });
}

/** Só o que a importação precisa do .xlsx: primeira aba, texto e número. */
export async function lerXlsx(dados: ArrayBuffer | Uint8Array): Promise<Linha[]> {
  const linhas = (await lerAbasXlsx(dados))[0] ?? [];
  // relatórios costumam ter título antes do cabeçalho: começa na 1ª linha com 2 ou mais colunas
  const ini = linhas.findIndex((l) => l.filter(Boolean).length >= 2);
  if (ini < 0) return [];
  const cab = linhas[ini].map(chave);
  return linhas
    .slice(ini + 1)
    .filter((l) => l.some(Boolean))
    .map((l) => Object.fromEntries(cab.map((c, i) => [c || `coluna_${i}`, l[i] ?? ""])));
}

/** Lê .xlsx, .csv ou .json e devolve objetos. JSON volta como veio, sem achatar. */
export async function lerArquivo(f: File): Promise<unknown[]> {
  if (/\.xlsx$/i.test(f.name)) return lerXlsx(await f.arrayBuffer());
  const buf = await f.arrayBuffer();
  let t = new TextDecoder("utf-8").decode(buf);
  if (t.includes("�")) t = new TextDecoder("windows-1252").decode(buf);
  if (/\.jsonl?$/i.test(f.name) || /^\s*[[{]/.test(t)) {
    try {
      const j = JSON.parse(t);
      return Array.isArray(j) ? j : [j];
    } catch {
      return t
        .split(/\r?\n/)
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l));
    }
  }
  return lerCsv(t);
}

/** Valor da primeira coluna cujo nome casa */
export function achar(o: Linha, re: RegExp) {
  const k = Object.keys(o).find((x) => re.test(x) && String(o[x] ?? "").trim() !== "");
  return k ? String(o[k]).trim() : "";
}

const xmlSeguro = (t: string) =>
  t
    // caractere de controle quebra o arquivo no Excel
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const letra = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letra(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

/**
 * Escreve um .xlsx de uma aba. Texto vai como texto (nunca vira fórmula, mesmo começando com "=");
 * número vai como número, para somar no Excel.
 */
export async function escreverXlsx(linhas: (string | number)[][], aba = "Dados"): Promise<Uint8Array<ArrayBuffer>> {
  const { default: PizZip } = await import("pizzip");
  const z = new PizZip();
  const cel = (v: string | number, c: number, r: number) =>
    typeof v === "number" && Number.isFinite(v)
      ? `<c r="${letra(c)}${r}"><v>${v}</v></c>`
      : `<c r="${letra(c)}${r}" t="inlineStr"><is><t xml:space="preserve">${xmlSeguro(String(v ?? ""))}</t></is></c>`;
  const dados = linhas.map((l, r) => `<row r="${r + 1}">${l.map((v, c) => cel(v, c, r + 1)).join("")}</row>`).join("");
  const nome = xmlSeguro(aba.replace(/[[\]:*?/\\]/g, " ").slice(0, 31)) || "Dados";
  z.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
  );
  z.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  );
  z.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${nome}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  z.file(
    "xl/_rels/workbook.xml.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
  );
  z.file(
    "xl/styles.xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="1"><xf/></cellXfs></styleSheet>',
  );
  z.file(
    "xl/worksheets/sheet1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${dados}</sheetData></worksheet>`,
  );
  // cópia com ArrayBuffer comum, o que o Blob aceita
  return new Uint8Array(z.generate({ type: "uint8array", compression: "DEFLATE" }));
}
