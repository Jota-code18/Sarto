import { createHash, createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { type DadosNota, faltaConfigurar, idDps, infDps, lerResposta, notaDaConta, proximoNumero, signedInfo } from "./nfse";
import { assinarDps } from "./nfseNacional";
import { REGRAS } from "./regras";
import type { ContaPagar, PessoaSarto, Regras } from "./tipos";

// dados de exemplo, sem nenhum valor real
const CNPJ = "11222333000181";
const dados: DadosNota = {
  ambiente: "teste",
  cnpj: CNPJ,
  inscricaoMunicipal: "",
  regime: "me_epp",
  numero: 7,
  emissao: "2026-12-14T10:00:00-03:00",
  competencia: "2026-12-01",
  tomador: { doc: "529.982.247-25", nome: "Pessoa & Filhos <teste>", email: "teste@exemplo.com" },
  codigo: "17.12.01",
  descricao: "Taxa de administração",
  valor: 250,
  issRetido: false,
};
const regras: Regras = { ...REGRAS, nfseRegime: "me_epp", nfseCodigoLocacao: "171201", nfseCodigoVenda: "100501" };
const conta: ContaPagar = {
  id: "c1",
  fornecedor: "Pessoa de teste",
  categoria: "Taxa de administração",
  valor: 250.004,
  vencimento: "2026-12-10",
  recorrente: false,
  tipo: "receber",
  secao: "locacao",
  doc: "52998224725",
};

describe("NFS-e nacional", () => {
  it("identifica a DPS com município, tipo de inscrição, CNPJ, série e número (45 posições)", () => {
    const id = idDps(CNPJ, 7);
    expect(id).toBe(`DPS52011082${CNPJ}00001000000000000007`);
    expect(id).toHaveLength(45);
    expect(idDps("52998224725", 1).slice(10, 25)).toBe("100052998224725");
  });

  it("monta o infDPS com o tomador por CPF, o serviço sem pontos e o valor com duas casas, escapando o texto", () => {
    const { canonico, id } = infDps(dados);
    expect(canonico.startsWith(`<infDPS xmlns="http://www.sped.fazenda.gov.br/nfse" Id="${id}"><tpAmb>2</tpAmb>`)).toBe(true);
    expect(canonico).toContain("<toma><CPF>52998224725</CPF><xNome>Pessoa &amp; Filhos &lt;teste&gt;</xNome><email>teste@exemplo.com</email></toma>");
    expect(canonico).toContain("<cTribNac>171201</cTribNac>");
    expect(canonico).toContain("<vServ>250.00</vServ>");
    expect(canonico).toContain("<opSimpNac>3</opSimpNac><regApTribSN>1</regApTribSN>");
    expect(infDps({ ...dados, ambiente: "producao" }).canonico).toContain("<tpAmb>1</tpAmb>");
    // ISS: não retido sem alíquota; retido pelo tomador com a alíquota antes do tipo de retenção
    expect(canonico).toContain("<tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun>");
    expect(infDps({ ...dados, issRetido: true, aliquota: 2.39 }).canonico).toContain("<tribMun><tribISSQN>1</tribISSQN><pAliq>2.39</pAliq><tpRetISSQN>2</tpRetISSQN></tribMun>");
    // caractere de controle e espaço repetido viram um espaço só
    expect(infDps({ ...dados, descricao: "Taxa\u0007de  administração\n" }).canonico).toContain("<xDescServ>Taxa de administração</xDescServ>");
  });

  it("assina o infDPS: o resumo é do infDPS canônico e a assinatura confere com a chave pública", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const chave = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const { id, xml } = assinarDps(dados, { chave, certB64: "Q0VSVA==" });
    const { canonico } = infDps(dados);
    const resumo = createHash("sha256").update(canonico).digest("base64");
    expect(xml).toContain(`<DigestValue>${resumo}</DigestValue>`);
    expect(xml).toContain('<SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256">');
    // dentro da DPS o infDPS herda o namespace e a assinatura vem logo depois dele
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?><DPS xmlns="http:\/\/www.sped.fazenda.gov.br\/nfse" versao="1.00"><infDPS Id="DPS/);
    expect(xml).toContain('</infDPS><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo><CanonicalizationMethod');
    const valor = /<SignatureValue>([^<]+)<\/SignatureValue>/.exec(xml)?.[1] ?? "";
    expect(createVerify("RSA-SHA256").update(signedInfo(id, resumo)).verify(publicKey, valor, "base64")).toBe(true);
    expect(xml).toContain("<X509Certificate>Q0VSVA==</X509Certificate>");
  });

  it("a nota sai só de receita de Locação ou Vendas, com quem paga e o valor da conta gravada", () => {
    const n = notaDaConta(conta, undefined, regras);
    expect(n).toEqual({
      tomador: { doc: "52998224725", nome: "Pessoa de teste", email: "" },
      codigo: "171201",
      descricao: "Taxa de administração",
      valor: 250,
      competencia: "2026-12-10",
      issRetido: false,
    });
    expect(notaDaConta({ ...conta, competencia: "2026-11" }, undefined, regras)).toMatchObject({ competencia: "2026-11-01" });
    const pessoa = { nome: "Do cadastro", doc: "11.222.333/0001-81", email: "a@b.c" } as PessoaSarto;
    // empresa retém o ISS por padrão: sem a alíquota nas Configurações, a nota não sai
    expect(notaDaConta(conta, pessoa, regras)).toEqual({ erro: "Falta em Configurações, Nota fiscal: a alíquota do ISS, para o tomador reter." });
    expect(notaDaConta(conta, pessoa, { ...regras, nfseAliquota: 2.39 })).toMatchObject({
      tomador: { doc: CNPJ, nome: "Do cadastro", email: "a@b.c" },
      issRetido: true,
      aliquota: 2.39,
    });
    // a escolha na tela vale mais que o padrão, para os dois lados
    expect(notaDaConta(conta, pessoa, regras, false)).toMatchObject({ issRetido: false });
    expect(notaDaConta(conta, pessoa, regras, false)).not.toHaveProperty("aliquota");
    expect(notaDaConta(conta, undefined, { ...regras, nfseAliquota: 2.39 }, true)).toMatchObject({ issRetido: true, aliquota: 2.39 });
    expect(notaDaConta({ ...conta, tipo: "pagar" }, undefined, regras)).toEqual({ erro: "Nota só sai de uma receita." });
    expect(notaDaConta({ ...conta, secao: "geral" }, undefined, regras)).toEqual({ erro: "Nota só para receita de Locação ou de Vendas." });
    expect(notaDaConta({ ...conta, doc: "" }, undefined, regras)).toEqual({ erro: "Falta o CPF ou CNPJ de quem paga." });
    expect(notaDaConta(conta, undefined, { ...regras, nfseCodigoLocacao: "" })).toEqual({ erro: "Falta em Configurações, Nota fiscal: o código do serviço de Locação." });
  });

  it("sem regime e código nas Configurações, diz o que falta", () => {
    expect(faltaConfigurar(REGRAS)).toEqual(["o regime tributário", "o código do serviço"]);
    expect(faltaConfigurar(regras)).toEqual([]);
    expect(notaDaConta(conta, undefined, REGRAS)).toEqual({ erro: "Falta em Configurações, Nota fiscal: o regime tributário e o código do serviço." });
  });

  it("numera por ambiente: o teste não gasta número da produção", () => {
    const notas = [
      { numero: 3, ambiente: "teste" as const },
      { numero: 1, ambiente: "producao" as const },
    ];
    expect(proximoNumero(notas, "teste")).toBe(4);
    expect(proximoNumero(notas, "producao")).toBe(2);
    expect(proximoNumero([], "producao")).toBe(1);
  });

  it("lê a resposta: a chave da nota, ou as mensagens da recusa sem dado a mais", () => {
    const chave = "5".repeat(50);
    expect(lerResposta({ chaveAcesso: chave, nfseXmlGZipB64: "eA==", outro: 1 })).toEqual({ chave, xmlB64: "eA==" });
    expect(lerResposta({ erros: [{ Codigo: "E0001", Descricao: "Campo inválido", Complemento: "dCompet" }] })).toEqual({ erros: ["E0001 · Campo inválido · dCompet"] });
    expect(lerResposta({ chaveAcesso: "123" })).toEqual({ erros: ["A Sefin Nacional recusou a nota sem dizer o motivo."] });
  });
});
