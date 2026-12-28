"use client";
import { Download, Undo2, Upload } from "lucide-react";
import { useState } from "react";
import { type CampoDef, Formulario, type GrupoDef } from "@/componentes/formulario";
import { ConexoesIa } from "@/componentes/conexoesIa";
import { TrocarSenha } from "@/componentes/senha";
import { useBusca } from "@/componentes/busca";
import { EscolhaPassos } from "@/componentes/emails";
import { type LigacaoEmail, useLigacao } from "@/componentes/ligacoes";
import { Botao, Busca, Cabecalho, Cartao, Confirmar, estiloBotao, Nota } from "@/componentes/ui";
import { semEmail } from "@/lib/emails";
import { TIPOS_CERT } from "@/lib/certidoes";
import { REGIMES } from "@/lib/nfse";
import { brHora, hoje } from "@/lib/datas";
import { baixarArquivo } from "@/lib/formato";
import { A_CONFIRMAR, pode } from "@/lib/regras";
import { acao, exportarTudo, useSarto } from "@/lib/store";
import { gestor } from "@/lib/telas";
import type { Regras } from "@/lib/tipos";
import { bate } from "@/lib/busca";

const c = (k: keyof Regras | string, nome: string, tipo: CampoDef["tipo"], col: CampoDef["col"] = 2): CampoDef => ({
  k,
  nome,
  tipo,
  col,
  dica: A_CONFIRMAR.has(k.split(".")[0] as keyof Regras) ? "A confirmar com a Sarto" : undefined,
});

const GRUPOS: GrupoDef[] = [
  {
    grupo: "Locação",
    campos: [
      c("locacaoMinimo", "Aluguel mínimo", "dinheiro"),
      c("taxaPadrao", "Taxa padrão (%)", "numero"),
      c("taxaReduzida", "Taxa reduzida (%)", "numero"),
      c("taxaReduzidaAcima", "Reduzida acima de", "dinheiro"),
      c("taxaReduzidaImoveis", "Ou com quantos imóveis", "numero"),
      c("prazoAnaliseHoras", "Prazo de análise (h)", "numero"),
      c("contratoParadoDias", "Lembrar do contrato parado no funil há (dias)", "numero"),
      c("prazoTitularidadeDias", "Prazo água e energia (dias)", "numero"),
      c("garantiaAvisoDias", "Acionar a garantia: conta atrasada há (dias)", "numero"),
      c("notificarDias", "Notificar o inquilino: aluguel atrasado há (dias)", "numero"),
      c("multaPadrao", "Multa por atraso (%)", "numero"),
      c("jurosPadrao", "Juros ao mês (%)", "numero"),
      c("parteSartoMulta", "Parte da Sarto na multa e juros (%)", "numero"),
    ],
  },
  {
    grupo: "Contrato de administração",
    campos: [
      c("taxaCaptacao", "1º aluguel que fica com a Sarto (%)", "numero"),
      c("taxaRenovacao", "Renovação (% de um aluguel)", "numero"),
      c("parteSartoRescisoria", "Parte da Sarto na multa rescisória (%)", "numero"),
      c("rescisoriaPct", "Multa rescisória padrão (% dos aluguéis que faltam)", "numero"),
      c("repasseDiasUteis", "Repasse em quantos dias úteis", "numero"),
      c("admMeses", "Vigência do contrato de administração (meses)", "numero"),
      c("admAvisoDias", "Aviso para não renovar (dias)", "numero"),
    ],
  },
  {
    grupo: "Faturas e e-mails",
    descricao: "Quando a fatura do aluguel sai e o que o painel faz sozinho, todo dia às 8h.",
    campos: [
      { k: "faturaDiasAntes", nome: "Emitir a fatura quantos dias antes do vencimento", tipo: "numero", col: 3 },
      { k: "taxaBancaria", nome: "Taxa bancária descontada do repasse", tipo: "dinheiro", col: 3, dica: "Por repasse. Zero: a Sarto paga a tarifa" },
      { k: "faturaAuto", nome: "Gerar as faturas sozinho", tipo: "sim", col: 3, dica: "Desligado, alguém gera em Cobranças e repasses" },
      { k: "emailAuto", nome: "Mandar os avisos de vencimento sozinho", tipo: "sim", col: 3, dica: "Vai para o inquilino com e-mail no contrato" },
    ],
  },
  {
    grupo: "Venda e jurídico",
    campos: [
      c("comissaoVenda", "Comissão (%)", "numero"),
      c("splitGestor", "Gestão comercial (% da comissão)", "numero"),
      c("splitImobiliaria", "Sarto (% da comissão)", "numero"),
      c("prazoMinutaHoras", "Prazo da minuta (h)", "numero"),
      c("prazoPixHoras", "Prazo do Pix (h)", "numero"),
    ],
  },
  {
    grupo: "Nota fiscal",
    descricao: "O que vai em toda nota emitida pelo painel. Peça ao contador; o CNPJ vem do certificado digital.",
    campos: [
      { k: "nfseRegime", nome: "Regime tributário", tipo: "opcoes", col: 3, opcoes: [{ id: "", nome: "Escolha" }, ...REGIMES] },
      { k: "nfseInscricaoMunicipal", nome: "Inscrição municipal (opcional)", col: 3 },
      {
        k: "nfseCodigoLocacao",
        nome: "Código do serviço da Locação",
        col: 3,
        dica: "Código de tributação nacional, 6 dígitos: item, subitem e desdobro da lista de serviços",
      },
      { k: "nfseCodigoVenda", nome: "Código do serviço de Vendas", col: 3, dica: "O mesmo formato, para a comissão de venda" },
      {
        k: "nfseAliquota",
        nome: "Alíquota do ISS no Simples (%)",
        tipo: "numero",
        col: 3,
        dica: "Vai na nota quando o tomador retém o ISS. Muda com a faixa do Simples: confira com o contador todo mês",
      },
    ],
  },
  {
    grupo: "1º aluguel da locação (soma 100%)",
    campos: [
      c("primeiroCaptador", "Corretor captador (%)", "numero"),
      c("primeiroSarto", "Sarto (%)", "numero"),
      c("primeiroGestao", "Gestão da locação (%)", "numero"),
      c("primeiroAtendente", "Corretor atendente (%)", "numero"),
    ],
  },
  {
    grupo: "Saldo inicial das contas",
    campos: [
      c("saldosIniciais.Inter", "Inter", "dinheiro"),
      c("saldosIniciais.Sicoob", "Sicoob", "dinheiro"),
      c("saldosIniciais.Asaas", "Asaas", "dinheiro"),
      c("saldosIniciais.Caixa do escritório", "Caixa do escritório", "dinheiro"),
    ],
  },
  {
    grupo: "Mínimo de fotos",
    campos: [
      c("fotosMin.casa_rua", "Casa de rua", "numero", 1),
      c("fotosMin.condominio", "Condomínio", "numero", 1),
      c("fotosMin.apartamento", "Apartamento", "numero", 1),
      c("fotosMin.lote", "Lote", "numero", 1),
      c("fotosMin.comercial", "Comercial", "numero", 1),
    ],
  },
  {
    grupo: "Padrão Sarto para a varredura",
    campos: [
      c("padraoPrecoMin", "Preço mínimo (0 = sem limite)", "dinheiro", 3),
      c("padraoPrecoMax", "Preço máximo (0 = sem limite)", "dinheiro", 3),
      c("padraoCidade", "Cidade", "texto", 3),
      {
        ...c("padraoBairros", "Outros empreendimentos e bairros, separados por vírgula", "area", 6),
        linhas: 2,
        dica: "Somam à lista fixa, que aceita erro de escrita. Ver em Varredura.",
      },
    ],
  },
  {
    grupo: "Metas e limites",
    campos: [
      c("metaVgv", "VGV do mês", "dinheiro"),
      c("metaCaptacoes", "Captações", "numero"),
      c("metaLeads", "Leads", "numero"),
      c("limiteCustos", "Limite de custo do sistema", "dinheiro"),
      c("diaFornecedores", "Dia de pagar fornecedores", "numero"),
    ],
  },
];

export default function Config() {
  const { regras, perfil, dados, banco, sessao } = useSarto();
  const noBanco = banco === "ligado" || banco === "erro";
  const { setRegras, avisar, registrar, apagarTudo, importar } = acao();
  const [f, setF] = useState(regras);
  const [conf, setConf] = useState<"" | "zero" | "importar">("");
  const [arq, setArq] = useState<unknown>(null);
  const [q, setQ] = useBusca("/config");
  const historico = (q.trim() ? dados.logs.filter((l) => bate(q, l.quem, l.texto, l.area)) : dados.logs).slice(0, 80);
  const correio = useLigacao<LigacaoEmail>("/api/emails");
  const semEndereco = semEmail(dados.contratos, f).length;
  const mudou = JSON.stringify(f) !== JSON.stringify(regras);
  const backup = () => baixarArquivo(`backup-sarto-${hoje()}.json`, exportarTudo(), "application/json");

  const minhaConta = sessao && (
    <>
      <Cartao titulo="Minha senha" className="mb-6 max-w-md">
        <p className="mb-4 text-[13px] text-cinza">
          Entrou como {sessao.nome} ({sessao.email}). Trocar a senha encerra as outras sessões abertas.
        </p>
        <TrocarSenha />
      </Cartao>
      <ConexoesIa />
    </>
  );

  if (!gestor(perfil))
    return (
      <>
        <Cabecalho area="GESTÃO CONFIGURAÇÕES" titulo="Configurações" texto="A sua conta no painel." />
        {minhaConta ?? <p className="text-cinza">As regras do painel ficam com os gestores.</p>}
      </>
    );

  return (
    <>
      <Cabecalho area="GESTÃO CONFIGURAÇÕES" titulo="Configurações" texto="A sua senha, as regras que o painel usa nos cálculos e onde ficam os dados." />
      {minhaConta}
      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="min-w-0">
          <Formulario
            grupos={GRUPOS}
            valor={f}
            onMuda={setF}
            depois={{
              emailAuto: (
                <div className="space-y-3">
                  <EscolhaPassos legenda="Dias de aviso ao inquilino" passos={f.emailPassos} onMuda={(emailPassos) => setF({ ...f, emailPassos })} />
                  {correio && !correio.ligado && <Nota>O envio de e-mail ainda não está ligado: falta a chave do provedor nas variáveis da Vercel.</Nota>}
                  {semEndereco > 0 && (
                    <p className="text-[13px] text-cinza">
                      {semEndereco} {semEndereco === 1 ? "contrato está" : "contratos estão"} sem o e-mail do inquilino e não {semEndereco === 1 ? "recebe" : "recebem"} aviso.
                    </p>
                  )}
                </div>
              ),
            }}
          />
          <details className="mt-7">
            <summary className="text-[13px] font-semibold uppercase tracking-wide">Validade das certidões, em dias</summary>
            <p className="mt-2 text-[13px] text-cinza">Usada quando o PDF não informa a validade. A Gabi define o que ela aceita.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {TIPOS_CERT.map((t) => (
                <label key={t.id} className="flex items-center justify-between gap-3 text-[13px]">
                  <span>
                    {t.nome} <span className="text-cinza">{t.id.endsWith("_pj") ? "(empresa)" : ""}</span>
                  </span>
                  <input
                    type="number"
                    min={1}
                    className="campo w-20"
                    value={f.validadeCert[t.id] ?? t.dias}
                    onChange={(e) => setF({ ...f, validadeCert: { ...f.validadeCert, [t.id]: Number(e.target.value) || t.dias } })}
                  />
                </label>
              ))}
            </div>
          </details>
          <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] mt-7 lg:bottom-0 flex items-center gap-3 border-t border-linha bg-papel py-3">
            <Botao
              tom="cheio"
              disabled={!mudou || !pode(perfil, "regras")}
              onClick={() => {
                setRegras(f);
                registrar("Configurações", "mudou as regras");
                avisar("Regras salvas");
              }}
            >
              Salvar regras
            </Botao>
            {mudou && (
              <Botao tom="texto" onClick={() => setF(regras)} icone={Undo2}>
                Desfazer
              </Botao>
            )}
          </div>
        </div>

        <div className="space-y-5">
          <Cartao titulo={noBanco ? "Dados no banco da Sarto" : "Dados deste navegador"}>
            {noBanco ? (
              <p className="text-[13px] text-cinza">
                O que é cadastrado aqui fica no banco da Sarto e aparece para quem entra no painel. Leads ficam só neste aparelho até irem para o JetImob. Este navegador guarda uma
                cópia para abrir rápido.
              </p>
            ) : (
              <p className="text-[13px] text-cinza">
                Tudo fica salvo só neste navegador: outra pessoa não vê o que você cadastrou aqui. O banco da Sarto liga quando as variáveis do Supabase estiverem na Vercel.
              </p>
            )}
            {banco === "erro" && (
              <p className="mt-2 text-[13px] text-erro" role="status">
                Sem conexão com o banco agora. O que você mudar fica neste navegador e sobe quando voltar.
              </p>
            )}
            <div className="mt-4 flex flex-col gap-2">
              <Botao onClick={backup}>
                <Download size={16} /> Baixar backup
              </Botao>
              <label className={estiloBotao()}>
                <Upload size={16} /> Restaurar backup
                <input
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    try {
                      setArq(JSON.parse(await file.text()));
                      setConf("importar");
                    } catch {
                      avisar("Este arquivo não é um backup do painel", "erro");
                    }
                  }}
                />
              </label>
              <Botao tom="erro" onClick={() => setConf("zero")}>
                {noBanco ? "Limpar a cópia deste navegador" : "Apagar tudo deste navegador"}
              </Botao>
            </div>
            <p className="mt-3 text-[12px] text-cinza">PDFs e fotos não entram no backup.</p>
          </Cartao>

          <Cartao titulo="Proteção de dados" escuro>
            <ul className="space-y-2 text-[13px] text-papel/85">
              {noBanco ? (
                <li>Os cadastros ficam no banco da Sarto. Só o servidor do painel fala com ele; o navegador nunca recebe a chave do banco.</li>
              ) : (
                <li>O painel não envia cadastro para servidor. Saem daqui só as consultas que você aciona: CEP, índice, CNPJ, nome no DJEN, portais de certidão e WhatsApp.</li>
              )}
              <li>Guarde só o que o processo pede. Documento de cliente que não fechou negócio deve ser apagado.</li>
              {sessao ? (
                <li>Cada pessoa entra com o próprio e-mail. O perfil vem da conta e o servidor só entrega o que ele pode ver.</li>
              ) : (
                <li>Trocar de perfil no menu não é senha: serve para ver o painel de cada um e registrar quem fez.</li>
              )}
            </ul>
          </Cartao>

          <Cartao titulo="Histórico">
            {dados.logs.length === 0 ? (
              <p className="text-[13px] text-cinza">Vazio.</p>
            ) : (
              <>
                <div className="mb-3">
                  <Busca valor={q} onMuda={setQ} placeholder="Quem ou o quê" />
                </div>
                {historico.length === 0 && <p className="text-[13px] text-cinza">Nada com “{q}” no histórico.</p>}
                <ul className="max-h-72 space-y-1.5 overflow-y-auto text-[13px]">
                  {historico.map((l) => (
                    <li key={l.id}>
                      <span className="tabular-nums text-cinza">{brHora(l.em)}</span> {l.quem} {l.texto}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Cartao>
        </div>
      </div>
      <Confirmar
        aberta={!!conf}
        titulo={conf === "zero" ? (noBanco ? "Limpar a cópia deste navegador?" : "Apagar tudo?") : "Restaurar este backup?"}
        texto={
          noBanco
            ? conf === "zero"
              ? "O banco não é apagado: o painel lê tudo de novo de lá. Leads que ainda não foram para o JetImob saem deste aparelho."
              : "Os itens do backup substituem os do banco com o mesmo código. O que não está no backup continua."
            : "O que está neste navegador será substituído. Baixe um backup antes, se precisar."
        }
        sim={conf === "zero" ? (noBanco ? "Limpar a cópia" : "Apagar tudo") : "Restaurar"}
        onNao={() => setConf("")}
        onSim={() => {
          if (conf === "zero") apagarTudo();
          if (conf === "importar" && !importar(arq)) avisar("Este arquivo não é um backup do painel", "erro");
          else avisar("Pronto");
          setF(useSarto.getState().regras);
          setConf("");
        }}
      />
    </>
  );
}
