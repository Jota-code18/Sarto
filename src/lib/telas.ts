import type { Acesso } from "./permissao";
import type { Perfil } from "./tipos";

/** perfis: quem vê a tela (sem a lista, todos). acesso: também vê quem tem este acesso, de qualquer perfil */
type Item = { href: string; nome: string; perfis?: Perfil[]; acesso?: Acesso };
const TODOS_GESTORES: Perfil[] = ["socios", "comercial", "locacao", "marketing", "juridico", "administrativo"];
const LOCACAO: Perfil[] = ["socios", "locacao", "administrativo"];
export const MENU: { grupo: string; itens: Item[] }[] = [
  {
    grupo: "",
    itens: [
      { href: "/", nome: "Início" },
      { href: "/aprovacoes", nome: "Aprovações", perfis: TODOS_GESTORES },
    ],
  },
  {
    grupo: "Captação",
    itens: [
      { href: "/captacao", nome: "Captação de venda", perfis: ["socios", "comercial", "corretor", "locacao"] },
      { href: "/locacao/funil", nome: "Captação de locação", perfis: ["socios", "locacao", "comercial"] },
    ],
  },
  {
    grupo: "Comercial",
    itens: [
      { href: "/leads", nome: "Leads", perfis: ["socios", "comercial", "corretor", "marketing"] },
      { href: "/carteira", nome: "Carteira e nota dos anúncios", perfis: ["socios", "comercial", "corretor", "marketing"] },
      { href: "/lancamentos", nome: "Lançamentos", perfis: ["socios", "comercial"] },
      { href: "/varredura", nome: "Varredura dos portais", perfis: ["socios", "comercial"] },
      { href: "/corretores", nome: "Corretores", perfis: ["socios", "comercial", "marketing", "administrativo"] },
    ],
  },
  {
    grupo: "Locação",
    itens: [
      { href: "/locacao", nome: "Contratos", perfis: LOCACAO },
      { href: "/locacao/cobrancas", nome: "Cobranças e repasses", perfis: LOCACAO },
      { href: "/locacao/encargos", nome: "Encargos dos imóveis", perfis: LOCACAO },
      { href: "/locacao/relatorios", nome: "Relatório da locação", perfis: LOCACAO },
      { href: "/locacao/resultado", nome: "Resultado da locação", perfis: ["socios", "administrativo"], acesso: "financeiro" },
      { href: "/locacao/contratacao", nome: "Funil de contrato", perfis: ["socios", "locacao", "comercial", "juridico"] },
      { href: "/locacao/atendimento", nome: "Chamados e multas", perfis: LOCACAO },
      { href: "/locacao/obrigacoes", nome: "Informe e DIMOB", perfis: LOCACAO },
    ],
  },
  {
    grupo: "Jurídico",
    itens: [
      { href: "/pos-venda", nome: "Pós-captação", perfis: ["socios", "comercial", "juridico", "locacao", "corretor"] },
      { href: "/pos-venda/contrato", nome: "Contrato de venda", perfis: ["socios", "comercial", "juridico", "locacao", "corretor"] },
      { href: "/vendidos", nome: "Imóveis vendidos", perfis: ["socios", "comercial", "juridico", "locacao", "corretor"] },
      { href: "/certidoes", nome: "Certidões", perfis: ["socios", "comercial", "juridico", "locacao"] },
      { href: "/despejos", nome: "Ações de despejo", perfis: ["socios", "juridico", "locacao", "administrativo"] },
      { href: "/minutas", nome: "Minutas e modelos", perfis: ["socios", "comercial", "juridico", "locacao"] },
      { href: "/consulta", nome: "Consulta de publicações", perfis: ["socios", "juridico", "locacao", "comercial"] },
    ],
  },
  {
    grupo: "Gestão",
    itens: [
      { href: "/financeiro", nome: "Financeiro", perfis: ["socios", "administrativo"], acesso: "financeiro" },
      { href: "/marketing", nome: "Marketing", perfis: ["socios", "marketing", "comercial"] },
      { href: "/rotina", nome: "Rotina do escritório" },
      { href: "/pessoas", nome: "Cadastro de pessoas", perfis: TODOS_GESTORES },
      // todos com conta cadastram e veem; quem apaga é conferido no banco (senhas_quem_apaga)
      { href: "/senhas", nome: "Banco de senhas" },
      { href: "/custos", nome: "Custos e integrações", perfis: ["socios", "administrativo"], acesso: "financeiro" },
      { href: "/pendencias", nome: "O que falta da Sarto", perfis: TODOS_GESTORES },
      { href: "/usuarios", nome: "Usuários", perfis: ["socios", "administrativo"] },
      { href: "/config", nome: "Configurações" },
    ],
  },
];

export const vePagina = (perfil: Perfil, acessos: readonly string[], i: Item) => !i.perfis || i.perfis.includes(perfil) || (!!i.acesso && acessos.includes(i.acesso));

/** A tela mais específica do endereço decide quem pode ver; sem regra, todos veem */
export function podeVer(perfil: Perfil, caminho: string, acessos: readonly string[] = []) {
  const tela = MENU.flatMap((g) => g.itens)
    .filter((i) => i.href === caminho || (i.href !== "/" && caminho.startsWith(`${i.href}/`)))
    .sort((x, y) => y.href.length - x.href.length)[0];
  return !tela || vePagina(perfil, acessos, tela);
}

/** Configurações abre para todos (trocar a senha); regras e backup, só para gestores */
export const gestor = (perfil: Perfil) => TODOS_GESTORES.includes(perfil);
