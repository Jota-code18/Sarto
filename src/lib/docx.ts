import { MIME } from "./tipoArquivo";

/** Word (.docx) das minutas. Roda no navegador (baixar) e no servidor (mandar para assinatura): o arquivo é o mesmo */
const emBlob = (z: { generate(o: { type: "uint8array" }): unknown }) => new Blob([z.generate({ type: "uint8array" }) as BlobPart], { type: MIME.docx });

/** Preenche um .docx da Gabi com {{campos}}, preservando a formatação dela. */
export async function preencherDocx(b: Blob, campos: Record<string, string>, aviso?: string) {
  const [{ default: PizZip }, { default: Docx }] = await Promise.all([import("pizzip"), import("docxtemplater")]);
  const doc = new Docx(new PizZip(await b.arrayBuffer()), {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: "{{", end: "}}" },
    nullGetter: (p: { value?: string }) => `{{${p.value ?? ""}}}`,
  });
  doc.render(campos);
  const z = doc.getZip();
  if (aviso) {
    const xml = z.file("word/document.xml")?.asText() ?? "";
    const par = `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="A5332B"/><w:sz w:val="24"/></w:rPr><w:t>${aviso}</w:t></w:r></w:p>`;
    z.file("word/document.xml", xml.replace(/<w:body>/, `<w:body>${par}`));
  }
  return emBlob(z);
}

export async function textoDoDocx(b: Blob) {
  const [{ default: PizZip }, { default: Docx }] = await Promise.all([import("pizzip"), import("docxtemplater")]);
  const z = new PizZip(await b.arrayBuffer());
  // só abre o modelo para recusar campo mal escrito; o texto pronto dele vem sem quebra entre os parágrafos
  new Docx(z, { delimiters: { start: "{{", end: "}}" } });
  return textoDoXml(z.file("word/document.xml")?.asText() ?? "");
}
const ENTIDADE: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
/** O texto do Word, um parágrafo por linha. O campo partido em pedaços pelo Word volta inteiro */
function textoDoXml(xml: string) {
  return xml
    .replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, "")
    .split("</w:p>")
    .map((p) =>
      [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(br|cr|tab)(?:\s[^>]*)?\/>/g)]
        .map((m) => (m[2] ? (m[2] === "tab" ? " " : "\n") : m[1]))
        .join("")
        .replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => ENTIDADE[e]),
    )
    .join("\n")
    .trim();
}

/** Texto simples em .docx, sem biblioteca extra: o mínimo que o Word abre. */
export async function docxDeTexto(texto: string, aviso?: string) {
  const { default: PizZip } = await import("pizzip");
  const z = new PizZip();
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const par = (o: string) => `<w:p><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/>${o}</w:pPr>`;
  const corpo = texto
    .split("\n")
    .map((l, i) => {
      const titulo =
        i === 0 ||
        /^(CLÁUSULA|PARTES|CONDIÇÕES|LOCADOR|LOCATÁRIO|PROMITENTE|INTERMEDIADORA|PROPRIETÁRIO|ADMINISTRADORA|CONTRATANTE|CORRETOR|NOTIFICA|IMÓVEL|VALORES EM ATRASO|TOTAL|PRAZO PARA|SEM PAGAMENTO|PARA PAGAR)/.test(
          l,
        );
      return `${par(i === 0 ? '<w:jc w:val="center"/>' : '<w:jc w:val="both"/>')}<w:r><w:rPr>${titulo ? "<w:b/>" : ""}<w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${esc(l)}</w:t></w:r></w:p>`;
    })
    .join("");
  const topo = aviso ? `${par('<w:jc w:val="center"/>')}<w:r><w:rPr><w:b/><w:color w:val="A5332B"/><w:sz w:val="24"/></w:rPr><w:t>${esc(aviso)}</w:t></w:r></w:p>` : "";
  z.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  z.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  z.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${topo}${corpo}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  return emBlob(z);
}
