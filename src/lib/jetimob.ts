import { semAcento } from "./formato";

/**
 * Webservice do JetImob (issue #62): só o que o painel mostra. Imóvel e corretor do JetImob não são
 * copiados para o banco; a tela pede à rota /api/jetimob, que guarda a resposta por alguns minutos.
 */
export interface CorretorJetimob {
  id: string;
  nome: string;
  email: string;
  tel: string;
  creci: string;
  cargo: string;
}
export interface ImovelJetimob {
  id: string;
  codigo: string;
  titulo: string;
  tipo: string;
  bairro: string;
  cidade: string;
  /** Compra, Locação ou os dois */
  contrato: string;
  venda: number;
  locacao: number;
  /** quem captou, como está no JetImob */
  corretorId: string;
}

type Obj = Record<string, unknown>;
const ehObj = (o: unknown): o is Obj => !!o && typeof o === "object" && !Array.isArray(o);
const txt = (v: unknown, max = 160) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");
const valor = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function lerCorretores(j: unknown): CorretorJetimob[] {
  return (Array.isArray(j) ? j : []).filter(ehObj).flatMap((o) => {
    const id = txt(o.id, 20);
    if (!id) return [];
    return [
      { id, nome: txt(o.nome, 120), email: txt(o.email, 254).toLowerCase(), tel: txt(o.telefone_whatsapp || o.telefone, 30), creci: txt(o.creci, 30), cargo: txt(o.cargo, 60) },
    ];
  });
}

/** Uma página de /imoveis: os imóveis e quantas páginas há */
export function lerImoveis(j: unknown): { imoveis: ImovelJetimob[]; paginas: number } {
  const o = ehObj(j) ? j : {};
  const lista = Array.isArray(o.data) ? o.data.filter(ehObj) : [];
  return {
    paginas: Math.max(1, Math.min(50, Math.floor(Number(o.totalPages)) || 1)),
    imoveis: lista.flatMap((i) => {
      const id = txt(i.id_imovel, 20);
      if (!id) return [];
      return [
        {
          id,
          codigo: txt(i.codigo, 30),
          titulo: txt(i.titulo_anuncio, 160),
          tipo: txt(i.subtipo || i.tipo, 60),
          bairro: txt(i.endereco_bairro, 80),
          cidade: txt(i.endereco_cidade, 80),
          contrato: txt(i.contrato, 40),
          venda: valor(i.valor_venda),
          locacao: valor(i.valor_locacao),
          corretorId: txt(i.id_corretor, 20),
        },
      ];
    }),
  };
}

/** O corretor do painel no JetImob: pelo id guardado, senão pelo e-mail, senão pelo nome completo */
export function acharNoJetimob(c: { jetimobId?: string; email: string; nome: string }, lista: CorretorJetimob[]): CorretorJetimob | undefined {
  const nome = semAcento(c.nome).replace(/\s+/g, " ").trim();
  return (
    (c.jetimobId && lista.find((x) => x.id === c.jetimobId)) ||
    (c.email && lista.find((x) => x.email && x.email === c.email.trim().toLowerCase())) ||
    (nome ? lista.find((x) => semAcento(x.nome).replace(/\s+/g, " ").trim() === nome) : undefined)
  );
}

/** Quem vende: corretor, corretora, gerente de vendas ou sem cargo no JetImob. Direção e equipe da locação ficam de fora. */
export const ehCorretor = (cargo: string) => !cargo.trim() || /corretor|vend/.test(semAcento(cargo));

/** Corretores do JetImob que ainda não estão no painel, para trazer de uma vez */
export function corretoresParaTrazer(lista: CorretorJetimob[], noPainel: { jetimobId?: string; email: string; nome: string }[]): CorretorJetimob[] {
  return lista.filter((j) => ehCorretor(j.cargo) && !noPainel.some((c) => c.jetimobId === j.id || acharNoJetimob(c, [j])));
}

/** Telefone só com os números, como o painel guarda */
export const soNumeros = (t: string) => t.replace(/\D/g, "");

/** Mesmo código escrito de outro jeito: sem espaço, hífen nem zero à esquerda depois das letras */
export const mesmoCodigo = (c: string) =>
  c
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/^([A-Z]*)0+(?=\d)/, "$1");

/** O imóvel do JetImob pelo código que a equipe usa */
export function imovelPorCodigo(lista: ImovelJetimob[], codigo: string): ImovelJetimob | undefined {
  const c = mesmoCodigo(codigo);
  return c ? lista.find((i) => mesmoCodigo(i.codigo) === c) : undefined;
}

/** O que o card do contrato ganha do JetImob: só preenche o que está vazio */
export function completarComJetimob<T extends { imovel: string; bairro: string; aluguel: number }>(card: T, i: ImovelJetimob): T {
  return {
    ...card,
    imovel: card.imovel.trim() || i.titulo || [i.tipo, i.bairro].filter(Boolean).join(", "),
    bairro: card.bairro.trim() || i.bairro,
    aluguel: card.aluguel > 0 ? card.aluguel : i.locacao,
  };
}
