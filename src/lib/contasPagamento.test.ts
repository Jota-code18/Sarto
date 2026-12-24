import { describe, expect, it } from "vitest";
import {
  BANCOS,
  chaveErrada,
  chavePix,
  comContas,
  contasAtivas,
  contasDe,
  contaVazia,
  destinoDe,
  faltaNaConta,
  faltaNasContas,
  lerChave,
  mostrarChave,
  numeroEDigito,
  OUTRO_BANCO,
  textoDaConta,
  textoPagamento,
  tipoDaChave,
} from "./contasPagamento";
import type { ContaPagamento } from "./tipos";

// documentos de exemplo, com dígito certo e sem dono
const CPF = "52998224725";
const CNPJ = "11222333000181";
const UUID = "123e4567-e89b-12d3-a456-426614174000";
const conta = (p: Partial<ContaPagamento> = {}): ContaPagamento => ({ ...contaVazia("c1"), ...p });
const sicoob = conta({ banco: "756", agencia: "1234", agenciaDv: "5", conta: "98765", contaDv: "4" });

describe("chave Pix", () => {
  it("reconhece o tipo pelo que foi colado; na dúvida, não chuta", () => {
    expect(tipoDaChave(" ana@exemplo.com ")).toBe("email");
    expect(tipoDaChave(UUID)).toBe("aleatoria");
    expect(tipoDaChave("529.982.247-25")).toBe("cpf");
    expect(tipoDaChave("11.222.333/0001-81")).toBe("cnpj");
    expect(tipoDaChave("(62) 99999-0000")).toBe("telefone");
    expect(tipoDaChave("+55 62 99999-0000")).toBe("telefone");
    expect(tipoDaChave("6233330000")).toBe("telefone");
    // CNPJ com um número trocado não vira telefone, nem telefone com recado do lado
    expect(tipoDaChave("11222333000182")).toBe("");
    expect(tipoDaChave("62999990000 ramal 2")).toBe("");
    expect(tipoDaChave("tel 62999990000")).toBe("");
    expect(tipoDaChave("chave-1")).toBe("");
    expect(tipoDaChave("123")).toBe("");
    expect(tipoDaChave("")).toBe("");
  });
  it("guarda sem máscara, corta o que passa e corrige o tipo quando só pode ser outro", () => {
    expect(lerChave("cpf", "529.982.247-25")).toEqual({ pixTipo: "cpf", pix: CPF });
    expect(lerChave("cpf", `${CPF}99`)).toEqual({ pixTipo: "cpf", pix: CPF });
    expect(lerChave("cpf", "11.222.333/0001-81")).toEqual({ pixTipo: "cnpj", pix: CNPJ });
    expect(lerChave("cnpj", `${CNPJ}0`)).toEqual({ pixTipo: "cnpj", pix: CNPJ });
    expect(lerChave("telefone", "ana@exemplo.com")).toEqual({ pixTipo: "email", pix: "ana@exemplo.com" });
    expect(lerChave("telefone", "(62) 99999-0000")).toEqual({ pixTipo: "telefone", pix: "62999990000" });
    expect(lerChave("email", ` ${UUID} `)).toEqual({ pixTipo: "aleatoria", pix: UUID });
    expect(lerChave("", "abc")).toEqual({ pixTipo: "", pix: "abc" });
  });
  it("acusa a chave que não é do tipo escolhido, e não a que ainda está vazia", () => {
    const errada = (pixTipo: ContaPagamento["pixTipo"], pix: string) => chaveErrada({ pixTipo, pix });
    expect(errada("cpf", CPF)).toBe(false);
    expect(errada("cpf", "52998224726")).toBe(true);
    expect(errada("cnpj", CNPJ)).toBe(false);
    expect(errada("cnpj", CPF)).toBe(true);
    expect(errada("email", "ana@exemplo.com")).toBe(false);
    expect(errada("email", "ana@exemplo")).toBe(true);
    expect(errada("telefone", "62999990000")).toBe(false);
    expect(errada("telefone", "5562999990000")).toBe(false);
    expect(errada("telefone", "9999")).toBe(true);
    expect(errada("telefone", "62999990000123")).toBe(true);
    expect(errada("telefone", "+14075550100")).toBe(false);
    expect(errada("email", "ana@exemplo.com e bia@exemplo.com")).toBe(true);
    expect(errada("email", " ana@exemplo.com ")).toBe(false);
    expect(errada("aleatoria", UUID)).toBe(false);
    expect(errada("aleatoria", "abc")).toBe(true);
    expect(errada("cpf", " ")).toBe(false);
    expect(errada("", "abc")).toBe(false);
  });
  it("o telefone sai com +55: sem ele, o banco lê 11 dígitos como CPF", () => {
    expect(chavePix({ pixTipo: "telefone", pix: "62999990000" })).toBe("+5562999990000");
    expect(chavePix({ pixTipo: "telefone", pix: "5562999990000" })).toBe("+5562999990000");
    // DDD 55 é do Rio Grande do Sul, não o código do país
    expect(chavePix({ pixTipo: "telefone", pix: "55999990000" })).toBe("+5555999990000");
    expect(chavePix({ pixTipo: "telefone", pix: "+14075550100" })).toBe("+14075550100");
    expect(chavePix({ pixTipo: "email", pix: " Ana@Exemplo.com " })).toBe("ana@exemplo.com");
    expect(chavePix({ pixTipo: "aleatoria", pix: UUID.toUpperCase() })).toBe(UUID);
    expect(chavePix({ pixTipo: "cpf", pix: CPF })).toBe(CPF);
    expect(mostrarChave({ pixTipo: "cpf", pix: CPF })).toBe("529.982.247-25");
    expect(mostrarChave({ pixTipo: "telefone", pix: "62999990000" })).toBe("(62) 99999-0000");
    expect(mostrarChave({ pixTipo: "cnpj", pix: CNPJ })).toBe("11.222.333/0001-81");
    expect(mostrarChave({ pixTipo: "email", pix: " ana@exemplo.com " })).toBe("ana@exemplo.com");
    // sem tipo, a chave vai como está
    expect(chavePix({ pixTipo: "", pix: " Chave-1 " })).toBe("Chave-1");
  });
});

describe("conta no banco", () => {
  it("aceita o número com o dígito junto e escreve sempre do mesmo jeito", () => {
    expect(numeroEDigito("1.234-5")).toEqual(["1234", "5"]);
    expect(numeroEDigito("98765-x")).toEqual(["98765", "X"]);
    expect(numeroEDigito("98765-12")).toEqual(["98765", "12"]);
    expect(numeroEDigito("98765", "4")).toEqual(["98765", "4"]);
    expect(numeroEDigito("98765", " x ")).toEqual(["98765", "X"]);
    expect(textoDaConta(sicoob)).toBe("756 - Sicoob, agência 1234-5, conta corrente 98765-4");
    expect(textoDaConta({ ...sicoob, agencia: "1234-5", agenciaDv: "", conta: "98.765-4", contaDv: "" })).toBe(textoDaConta(sicoob));
    expect(textoDaConta({ ...sicoob, agenciaDv: undefined, tipo: "poupanca" })).toBe("756 - Sicoob, agência 1234, conta poupança 98765-4");
  });
  it("a operação é só da Caixa; banco de fora da lista entra pelo nome", () => {
    expect(textoDaConta({ ...sicoob, banco: "104", operacao: "013" })).toBe("104 - Caixa Econômica Federal, agência 1234-5, conta corrente 98765-4, operação 013");
    expect(textoDaConta({ ...sicoob, banco: "104", operacao: " " })).not.toContain("operação");
    expect(textoDaConta({ ...sicoob, operacao: "013" })).not.toContain("operação");
    expect(textoDaConta({ ...sicoob, banco: OUTRO_BANCO, bancoNome: "999 - Banco Teste" })).toMatch(/^999 - Banco Teste, agência/);
    expect(textoDaConta({ ...sicoob, banco: OUTRO_BANCO })).toBe("");
  });
  it("pela metade não é conta", () => {
    for (const p of [{ banco: "" }, { agencia: "" }, { conta: "" }]) expect(textoDaConta({ ...sicoob, ...p })).toBe("");
  });
  it("todo banco da lista tem código de 3 dígitos", () => {
    expect(Object.keys(BANCOS).filter((c) => !/^\d{3}$/.test(c))).toEqual([]);
  });
});

describe("contas de quem recebe", () => {
  it("lê o cadastro de antes, que só tinha chaves, e troca pelo novo ao gravar", () => {
    const antes = { nome: "Ana Teste", pix: "ana@exemplo.com", outrosPix: ["", ` ${CPF} `] };
    expect(contasDe(antes).map((c) => [c.pixTipo, c.pix])).toEqual([
      ["email", "ana@exemplo.com"],
      ["cpf", CPF],
    ]);
    // cada chave vira uma conta com id próprio, para a tela não confundir as duas
    expect(new Set(contasDe(antes).map((c) => c.id)).size).toBe(2);
    const depois = comContas(antes, contasDe(antes));
    expect(depois).not.toHaveProperty("pix");
    expect(depois).not.toHaveProperty("outrosPix");
    expect(depois.nome).toBe("Ana Teste");
    expect(destinoDe(depois)).toEqual(destinoDe(antes));
    // sem conta nenhuma, a chave velha não volta
    expect(comContas(antes, [])).toEqual({ nome: "Ana Teste" });
    expect(contasDe(undefined)).toEqual([]);
  });
  it("o repasse vai para a primeira ativa que dá para usar", () => {
    const pix = conta({ id: "c2", pixTipo: "email", pix: "ana@exemplo.com" });
    expect(destinoDe({ contas: [sicoob, pix] })).toEqual({ pix: "", conta: textoDaConta(sicoob) });
    expect(destinoDe({ contas: [{ ...sicoob, inativa: true }, pix] })).toEqual({ pix: "ana@exemplo.com" });
    expect(destinoDe({ contas: [{ ...sicoob, conta: "" }, pix] })).toEqual({ pix: "ana@exemplo.com" });
    expect(destinoDe({ contas: [] })).toEqual({ pix: "" });
    expect(contasAtivas({ contas: [{ ...sicoob, inativa: true }, conta()] })).toEqual([]);
    expect(textoPagamento({ contas: [{ ...sicoob, pixTipo: "cpf", pix: CPF }, pix, { ...pix, inativa: true }] })).toBe(
      "Pix 529.982.247-25, 756 - Sicoob, agência 1234-5, conta corrente 98765-4; Pix ana@exemplo.com",
    );
  });
  it("registro incompleto não derruba a tela", () => {
    const torto = { contas: [{ id: "x" }] as unknown as ContaPagamento[] };
    expect(destinoDe(torto)).toEqual({ pix: "" });
    expect(textoPagamento(torto)).toBe("");
  });
});

describe("o que falta", () => {
  it("diz o que falta na conta, na chave ou nas duas", () => {
    expect(faltaNaConta(conta())).toEqual(["a conta ou a chave Pix"]);
    expect(faltaNaConta(sicoob)).toEqual([]);
    expect(faltaNaConta(conta({ banco: "104" }))).toEqual(["operação", "agência", "número da conta"]);
    expect(faltaNaConta(conta({ conta: "1" }))).toEqual(["banco", "agência"]);
    expect(faltaNaConta(conta({ pix: "abc" }))).toEqual(["tipo da chave Pix"]);
    expect(faltaNaConta(conta({ pixTipo: "cpf" }))).toEqual(["chave Pix"]);
    expect(faltaNaConta(conta({ pixTipo: "cpf", pix: " " }))).toEqual(["chave Pix"]);
    expect(faltaNaConta({ ...sicoob, banco: "104", operacao: " " })).toEqual(["operação"]);
    expect(faltaNaConta(conta({ pixTipo: "cpf", pix: "123" }))).toEqual(["CPF válido na chave Pix"]);
    expect(faltaNaConta({ ...sicoob, pixTipo: "email", pix: "ana@exemplo.com" })).toEqual([]);
  });
  it("trava a conta pela metade, de qualquer dono, uma vez só; o cadastro de antes não trava", () => {
    expect(faltaNasContas({ proprietario: { contas: [conta({ conta: "1" })] }, coproprietarios: [{ contas: [conta({ conta: "2" })] }] })).toEqual(["banco", "agência"]);
    expect(faltaNasContas({ proprietario: { pix: "chave-1" }, coproprietarios: [{}] })).toEqual([]);
  });
});
