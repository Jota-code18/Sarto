"use client";
import { ExternalLink, FileUp, Pencil, Plus, Printer, Trash2 } from "lucide-react";
import { useState } from "react";
import { BarraDaEscolha } from "./escolhas";
import { EscolherCertidoes } from "./escolherCertidoes";
import { usePosso } from "./ficha";
import { Formulario, type GrupoDef } from "./formulario";
import { Botao, Confirmar, Copiar, cx, estiloBotao, Fita, Gaveta, Nota, Selo, type Tom } from "./ui";
import { abrir, apagar, conferir, guardar, pegar, textoDoPdf } from "@/lib/arquivos";
import {
  certidoesPadrao,
  certidoesPorEscolher,
  comLeitura,
  conferirLeitura,
  diasValidade,
  foraDoDossie,
  type Leitura,
  lerCertidao,
  NOME_RESULTADO,
  nomeCertidao,
  resumoDossie,
  type SituacaoCert,
  situacaoCert,
  TIPOS_CERT,
  tipoCert,
} from "@/lib/certidoes";
import { br, brHora, maisDias } from "@/lib/datas";
import { mascaraDoc, novoId, soDigitos } from "@/lib/formato";
import { pode, podeParecer, quemPode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { Certidao, Checklist, Dossie, Parte } from "@/lib/tipos";

const SIT: Record<SituacaoCert, { nome: string; tom: Tom }> = {
  pendente: { nome: "A emitir", tom: "neutro" },
  solicitada: { nome: "Solicitada", tom: "alerta" },
  a_conferir: { nome: "Sem data", tom: "alerta" },
  valida: { nome: "Válida", tom: "ok" },
  vencendo: { nome: "A vencer", tom: "alerta" },
  vencida: { nome: "Vencida", tom: "erro" },
  dispensada: { nome: "Dispensada", tom: "neutro" },
};
export const RISCO: Record<Dossie["risco"], { nome: string; tom: Tom }> = {
  a_analisar: { nome: "A analisar", tom: "alerta" },
  liberado: { nome: "Liberado", tom: "ok" },
  com_ressalva: { nome: "Com ressalva", tom: "alerta" },
  travado: { nome: "Travado", tom: "erro" },
};
const PAPEIS = ["Vendedor", "Cônjuge do vendedor", "Vendedor (empresa)", "Sócio da empresa", "Comprador", "Proprietário", "Coproprietário", "Inquilino", "Fiador", "Imóvel"];

const partePara = (papel: string): Parte => ({
  id: novoId(),
  papel,
  tipo: papel === "Imóvel" ? "IMOVEL" : papel === "Vendedor (empresa)" ? "PJ" : "PF",
  nome: "",
  doc: "",
  nascimento: "",
  mae: "",
  matricula: "",
  inscricao: "",
});

const gParte: GrupoDef[] = [
  {
    grupo: "",
    campos: [
      { k: "papel", nome: "Papel", tipo: "opcoes", opcoes: PAPEIS, col: 3 },
      {
        k: "tipo",
        nome: "Tipo",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "PF", nome: "Pessoa física" },
          { id: "PJ", nome: "Empresa" },
          { id: "IMOVEL", nome: "Imóvel" },
        ],
      },
      { k: "nome", nome: "Nome ou descrição", col: 6, obrigatorio: true },
      { k: "doc", nome: "CPF ou CNPJ", tipo: "doc", col: 3, se: (v) => v.tipo !== "IMOVEL" },
      { k: "nascimento", nome: "Nascimento", tipo: "data", col: 3, se: (v) => v.tipo === "PF", dica: "Pedido pela Receita e pelo TJGO" },
      { k: "mae", nome: "Nome da mãe", col: 6, se: (v) => v.tipo === "PF", dica: "Pedido pelo TJGO" },
      { k: "matricula", nome: "Matrícula", col: 3, se: (v) => v.tipo === "IMOVEL" },
      { k: "inscricao", nome: "Inscrição municipal", col: 3, se: (v) => v.tipo === "IMOVEL" },
    ],
  },
];

const ROTULO_PEDE: Record<string, string> = { doc: "CPF/CNPJ", nome: "Nome", nascimento: "Nascimento", mae: "Nome da mãe", matricula: "Matrícula", inscricao: "Inscrição" };
const valorPede = (p: Parte, k: string) =>
  k === "doc"
    ? soDigitos(p.doc)
    : k === "nascimento"
      ? p.nascimento
        ? br(p.nascimento)
        : ""
      : k === "nome"
        ? p.nome
        : k === "mae"
          ? p.mae
          : k === "matricula"
            ? p.matricula
            : p.inscricao;

/** SEFAZ-GO: formulário público sem captcha, enviado pelo próprio usuário em nova aba */
function SefazDireto({ p }: { p: Parte }) {
  const d = soDigitos(p.doc);
  const pj = d.length === 14;
  return (
    <form method="post" action="https://www.sefaz.go.gov.br/certidao/emissao/certidao.asp" target="_blank" rel="noreferrer">
      <input type="hidden" name="Certidao.Tipo" value="01" />
      <input type="hidden" name="Certidao.TipoDocumento" value={pj ? "2" : "1"} />
      <input type="hidden" name="Certidao.NumeroDocumento" value={d} />
      <input type="hidden" name={pj ? "Certidao.NumeroDocumentoCNPJ" : "Certidao.NumeroDocumentoCPF"} value={mascaraDoc(d)} />
      <input type="hidden" name="Certidao.Espolio" value="N" />
      <Botao type="submit" tom="cheio" pequeno falta={!d && `Falta o CPF ou CNPJ de ${p.nome || "quem é desta parte"}.`}>
        Abrir preenchida
      </Botao>
    </form>
  );
}

function FichaCert({ ds, c, onFecha }: { ds: Dossie; c: Certidao; onFecha: () => void }) {
  const { regras } = useSarto();
  const { salvar, avisar, registrar, feito } = acao();
  const [f, setF] = useState<Certidao>(c);
  // o tipo e a parte podem ser corrigidos aqui mesmo: valem os da ficha, não os que chegaram
  const p = (ds.partes.find((x) => x.id === f.parteId) ?? ds.partes[0]) as Parte;
  const t = tipoCert(f.tipo);
  const [lendo, setLendo] = useState(false);
  const [l, setL] = useState<Leitura | null>(null);
  const [visto, setVisto] = useState(false);
  const alertas = l ? conferirLeitura(l, f, p) : (f.alertas ?? []);

  const gravar = (n: Certidao) => salvar("dossies", { ...ds, certidoes: ds.certidoes.map((x) => (x.id === n.id ? n : x)) });

  const preencher = async (pdf: Blob, arquivo: Pick<Certidao, "arquivo" | "arquivoNome">) => {
    let leitura: Leitura = lerCertidao("");
    try {
      leitura = lerCertidao(await textoDoPdf(pdf));
    } catch {
      avisar("Não consegui ler o PDF. Preencha na mão.", "erro");
    }
    setL(leitura);
    setF(comLeitura({ ...f, ...arquivo }, leitura, p, regras));
  };
  const ler = async (arq?: File) => {
    if (!arq) return;
    const motivo = await conferir(arq, ["pdf"]);
    if (motivo) return avisar(motivo, "erro");
    setLendo(true);
    setVisto(false);
    try {
      await preencher(arq, { arquivo: await guardar(arq, "cert"), arquivoNome: arq.name });
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Não consegui guardar o arquivo. Tente de novo.", "erro");
    } finally {
      setLendo(false);
    }
  };
  /** A certidão que veio dos documentos já tem o arquivo, mas ninguém leu a data nem o resultado */
  const lerGuardado = async () => {
    setLendo(true);
    try {
      const b = await pegar(f.arquivo as string);
      if (!b) return avisar("O arquivo está em outro navegador", "erro");
      if (await conferir(b, ["pdf"])) return avisar("Este arquivo não é PDF. Abra e preencha na mão.", "erro");
      await preencher(b, {});
    } finally {
      setLendo(false);
    }
  };

  return (
    <Gaveta
      aberta
      titulo={nomeCertidao(c)}
      sub={`${t?.orgao}. ${p.papel}: ${p.nome}`}
      onFecha={onFecha}
      rodape={
        <>
          {t?.soPedida && !f.arquivo ? (
            <Botao
              tom="texto"
              onClick={() => {
                salvar("dossies", { ...ds, certidoes: ds.certidoes.filter((x) => x.id !== c.id) });
                onFecha();
              }}
            >
              Tirar do dossiê
            </Botao>
          ) : (
            <Botao
              tom="texto"
              onClick={() => {
                gravar({ ...f, status: f.status === "dispensada" ? (f.arquivo ? "emitida" : "pendente") : "dispensada" });
                onFecha();
              }}
            >
              {f.status === "dispensada" ? "Voltar a exigir" : "Dispensar"}
            </Botao>
          )}
          <Botao
            onClick={() => {
              gravar({ ...f, alertas });
              onFecha();
            }}
          >
            Salvar sem conferir
          </Botao>
          <Botao
            tom="cheio"
            falta={[!f.emitidaEm && "emitida em", !f.resultado && "resultado", !visto && "marcar que abriu e leu o documento"]}
            onClick={() => {
              gravar({ ...f, status: "emitida", alertas, conferida: feito() });
              registrar("Certidões", `conferiu ${t?.nome} de ${p.nome}: ${f.resultado && NOME_RESULTADO[f.resultado].toLowerCase()}`);
              avisar("Certidão conferida");
              onFecha();
            }}
          >
            Conferida
          </Botao>
        </>
      }
    >
      <div className="space-y-6">
        <section className="rounded-[var(--radius-cartao)] bg-linho p-4">
          <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">1. Emitir</h3>
          <p className="text-[13px]">{t?.como}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {t?.pede.map((k) => {
              const v = valorPede(p, k);
              return (
                <Copiar key={k} texto={v}>
                  {ROTULO_PEDE[k]}: {v ? (v.length > 22 ? `${v.slice(0, 20)}…` : v) : "falta"}
                </Copiar>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {t?.direto && <SefazDireto p={p} />}
            {t?.url && (
              <a
                className={estiloBotao(t.direto ? "linha" : "cheio", true)}
                href={t.url}
                target="_blank"
                rel="noreferrer"
                onClick={() => f.status === "pendente" && setF({ ...f, status: "solicitada" })}
              >
                <ExternalLink size={14} /> Abrir {t.orgao}
              </a>
            )}
            <Selo tom={t?.custo === "paga" ? "alerta" : "neutro"}>{t?.custo === "paga" ? "Paga" : "Gratuita"}</Selo>
          </div>
          {t?.pede.some((k) => !valorPede(p, k)) && <p className="mt-2 text-[13px] text-alerta">Falta dado desta parte. Complete em Editar parte.</p>}
        </section>

        <section>
          <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">2. Anexar o PDF</h3>
          <label className={cx("flex cursor-pointer items-center justify-center gap-2 border border-dashed border-nevoa px-4 py-5 hover:border-carvao", lendo && "opacity-50")}>
            <FileUp size={18} />
            {lendo ? "Lendo…" : f.arquivoNome ? `Trocar ${f.arquivoNome}` : "Escolher PDF da certidão"}
            <input type="file" accept="application/pdf" className="sr-only" disabled={lendo} onChange={(e) => ler(e.target.files?.[0])} />
          </label>
          <p className="mt-1.5 text-[12px] text-cinza">A leitura é feita neste navegador, por regra fixa, sem IA e sem enviar o documento para fora.</p>
          {f.arquivo && (
            <div className="mt-2 flex flex-wrap gap-2">
              <Botao pequeno onClick={async () => !(await abrir(f.arquivo as string, f.arquivoNome)) && avisar("O arquivo está em outro navegador", "erro")}>
                Abrir PDF
              </Botao>
              {!f.emitidaEm && (
                <Botao pequeno disabled={lendo} onClick={lerGuardado}>
                  Preencher com o que está no PDF
                </Botao>
              )}
            </div>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">3. Conferir</h3>
          {l && (
            <p className="mb-3 text-[13px] text-cinza">
              Leitura {l.confianca === "alta" ? "completa" : l.confianca === "media" ? "parcial" : "insuficiente"}: {l.tipo ? tipoCert(l.tipo)?.nome : "órgão não reconhecido"}
              {l.docs.length > 0 && `, documento ${l.docs.map(mascaraDoc).join(", ")}`}.
            </p>
          )}
          {alertas.length > 0 && (
            <div className="mb-4">
              <Nota tom="erro">
                {alertas.map((a) => (
                  <p key={a}>{a}</p>
                ))}
              </Nota>
            </div>
          )}
          <Formulario
            grupos={[
              {
                grupo: "",
                campos: [
                  {
                    k: "tipo",
                    nome: "Qual certidão",
                    tipo: "opcoes",
                    col: 3,
                    opcoes: TIPOS_CERT.filter((x) => x.para.includes(p.tipo) || x.id === f.tipo).map((x) => ({ id: x.id, nome: x.nome })),
                  },
                  { k: "parteId", nome: "De quem", tipo: "opcoes", col: 3, opcoes: ds.partes.map((x) => ({ id: x.id, nome: `${x.papel}: ${x.nome || "sem nome"}` })) },
                  {
                    k: "resultado",
                    nome: "Resultado",
                    tipo: "opcoes",
                    col: 6,
                    opcoes: [{ id: "", nome: "Escolha" }, ...Object.entries(NOME_RESULTADO).map(([id, nome]) => ({ id, nome }))],
                  },
                  { k: "emitidaEm", nome: "Emitida em", tipo: "data", col: 2 },
                  { k: "validade", nome: "Válida até", tipo: "data", col: 2 },
                  { k: "numero", nome: "Número ou código", col: 2 },
                  {
                    k: "obs",
                    nome: "Observação",
                    tipo: "area",
                    col: 6,
                    linhas: 2,
                    ...(f.tipo === "outra" ? { dica: "Diga qual é a certidão: é o nome que aparece no dossiê" } : {}),
                  },
                ],
              },
            ]}
            valor={f}
            onMuda={(n) => {
              const x = n as Certidao;
              // data de emissão nova sem validade: calcula pela regra
              if (x.emitidaEm && x.emitidaEm !== f.emitidaEm && !x.validade) x.validade = maisDias(x.emitidaEm, diasValidade(x.tipo, regras));
              setF({ ...x, status: x.emitidaEm && x.resultado ? "emitida" : x.status, conferida: undefined });
            }}
          />
          <label className="mt-4 flex cursor-pointer items-center gap-3">
            <input type="checkbox" className="size-[18px] accent-carvao" checked={visto} onChange={(e) => setVisto(e.target.checked)} />
            Abri o documento e conferi nome, número e resultado.
          </label>
          {f.conferida && (
            <p className="mt-2 text-[13px] text-cinza">
              Última conferência: {f.conferida.por}, {brHora(f.conferida.em)}
            </p>
          )}
        </section>
      </div>
    </Gaveta>
  );
}

/** Quem cada tipo de negócio costuma pôr no dossiê */
const PAPEIS_DA_ORIGEM: Record<Dossie["origem"], string[]> = {
  locacao: ["Inquilino", "Fiador", "Proprietário", "Coproprietário", "Imóvel"],
  venda: ["Vendedor", "Cônjuge do vendedor", "Vendedor (empresa)", "Comprador", "Imóvel"],
  captacao: ["Proprietário", "Imóvel"],
  avulso: ["Vendedor", "Comprador", "Proprietário", "Inquilino", "Imóvel"],
};

export const SEM_CERTIDAO = "Marque ao menos uma certidão. Se este negócio não precisa de nenhuma, exclua o dossiê.";
/** Quais certidões este dossiê precisa, parte por parte. Cada marca vai direto para o dossiê. */
function EscolhaDasCertidoes({ ds, onConcluir }: { ds: Dossie; onConcluir: () => void }) {
  const { salvar, avisar } = acao();
  const aEmitir = resumoDossie(ds.certidoes).pendentes;
  return (
    <div>
      <div className="mb-4">
        <h3 className="text-[16px] font-semibold">Quais certidões este dossiê precisa?</h3>
        <p className="mt-1 text-[13px] text-cinza">Já vêm marcadas as de uso comum. Desmarque o que não vai pedir. O que ficar de fora aparece no dossiê para quem dá o parecer.</p>
      </div>
      <EscolherCertidoes ds={ds} onMuda={(d) => salvar("dossies", d)} />
      <BarraDaEscolha>
        <Botao tom="cheio" className="max-sm:flex-1" onClick={() => (ds.certidoes.length ? onConcluir() : avisar(SEM_CERTIDAO, "erro"))}>
          Concluir: {aEmitir} a emitir
        </Botao>
      </BarraDaEscolha>
    </div>
  );
}

/**
 * O dossiê de certidões de um negócio: partes, certidões, PDF e parecer. Fica dentro do card do
 * funil e do contrato; a tela Certidões do jurídico mostra o mesmo dossiê só para consulta.
 */
function PainelDossie({ ds, leitura, onExcluido }: { ds: Dossie; leitura?: boolean; onExcluido?: () => void }) {
  const { perfil } = useSarto();
  const { salvar, remover, avisar, registrar, feito, mudar } = acao();
  const vendas = useSarto((s) => s.dados.vendas);
  const [ce, setCe] = useState<string | null>(null);
  const [pt, setPt] = useState<Parte | null>(null);
  const [apaga, setApaga] = useState(false);
  const [parecer, setParecer] = useState(ds.parecer);
  const [mudando, setMudando] = useState(false);
  const porEscolher = certidoesPorEscolher(ds);
  const r = resumoDossie(ds.certidoes);
  const c = leitura ? undefined : ds.certidoes.find((x) => x.id === ce);
  const pronto = r.pendentes === 0 && r.vencidas === 0 && r.semConferencia === 0;
  const { regras } = useSarto();
  const [lendo, setLendo] = useState(false);
  const semData = ds.certidoes.filter((x) => x.arquivo && situacaoCert(x) === "a_conferir");

  const pedir = (p: Parte, tipo: string) => {
    if (!tipo) return;
    const nova: Certidao = { id: novoId(), parteId: p.id, tipo, status: "pendente" };
    salvar("dossies", { ...ds, certidoes: [...ds.certidoes, nova] });
    setCe(nova.id);
  };

  /** Lê neste navegador os PDFs guardados sem data; o que não der para ler fica como está */
  const lerTodas = async () => {
    setLendo(true);
    const lidas = new Map<string, Certidao>();
    try {
      for (const x of semData) {
        const p = ds.partes.find((y) => y.id === x.parteId);
        try {
          const b = p && (await pegar(x.arquivo as string));
          if (!p || !b || (await conferir(b, ["pdf"]))) continue;
          const l = lerCertidao(await textoDoPdf(b));
          if (l.emitidaEm || l.resultado) lidas.set(x.id, comLeitura(x, l, p, regras));
        } catch {
          // PDF protegido ou só com imagem: segue para o próximo
        }
      }
      // o dossiê de agora: alguém pode ter mexido nele durante a leitura
      const atual = useSarto.getState().dados.dossies.find((d) => d.id === ds.id);
      if (atual && lidas.size) salvar("dossies", { ...atual, certidoes: atual.certidoes.map((x) => (situacaoCert(x) === "a_conferir" ? (lidas.get(x.id) ?? x) : x)) });
      const resto = semData.length - lidas.size;
      avisar(
        `${lidas.size} de ${semData.length} preenchidas.${resto ? " As outras são imagem ou não trazem a data: abra e preencha." : ""} Falta conferir.`,
        lidas.size ? "ok" : "erro",
      );
    } finally {
      setLendo(false);
    }
  };

  const salvarParte = () => {
    if (!pt) return;
    const antes = ds.partes.find((x) => x.id === pt.id);
    const partes = antes ? ds.partes.map((x) => (x.id === pt.id ? pt : x)) : [...ds.partes, pt];
    let certidoes = ds.certidoes;
    if (!antes || antes.tipo !== pt.tipo) {
      // trocou de PF para PJ: sai o que não se aplica e ainda não foi emitido
      certidoes = certidoes.filter((x) => x.parteId !== pt.id || x.status === "emitida" || tipoCert(x.tipo)?.para.includes(pt.tipo));
      const tem = new Set(certidoes.filter((x) => x.parteId === pt.id).map((x) => x.tipo));
      certidoes = [
        ...certidoes,
        ...certidoesPadrao(pt.tipo, true)
          .filter((tipo) => !tem.has(tipo))
          .map((tipo): Certidao => ({ id: novoId(), parteId: pt.id, tipo, status: "pendente" })),
      ];
    }
    // parte nova, ou de outro tipo: a equipe escolhe o que pedir dela
    const mudou = certidoes !== ds.certidoes;
    salvar("dossies", { ...ds, partes, certidoes, ...(mudou ? { selecao: {} } : {}) });
    setPt(null);
  };

  /** Liberar exige tudo em dia, conferido e sem positiva; os outros exigem texto */
  const faltaPara = (risco: Dossie["risco"]) => {
    if (risco !== "liberado") return parecer.trim() ? "" : "Escreva o parecer antes: com ressalva e travado exigem texto.";
    if (!pronto) return "Há certidão pendente, vencida ou sem conferência.";
    return r.positivas > 0 ? "Há certidão positiva: use com ressalva ou travado, com o parecer escrito." : "";
  };
  const decidir = (risco: Dossie["risco"]) => {
    const f = feito();
    salvar("dossies", { ...ds, parecer, risco, revisao: f });
    const v = ds.origem === "venda" ? vendas.find((x) => x.id === ds.origemId) : undefined;
    if (v && risco !== "a_analisar") {
      const check: Checklist = { ...v.checklist, parecer: f };
      if (pronto) check.certidoes = f;
      mudar("vendas", v.id, { checklist: check });
    }
    registrar("Certidões", `deu parecer "${RISCO[risco].nome.toLowerCase()}" em ${ds.titulo}`);
    avisar(`Parecer: ${RISCO[risco].nome.toLowerCase()}`);
  };

  const linha = (x: Certidao) => {
    const s = situacaoCert(x);
    const t = tipoCert(x.tipo);
    return (
      <>
        <span className="min-w-52 flex-1">
          <span className="block font-medium">{nomeCertidao(x)}</span>
          <span className="block text-[13px] text-cinza">{t?.orgao}</span>
        </span>
        {x.resultado && <Selo tom={x.resultado === "positiva" ? "erro" : x.resultado === "positiva_efeito_negativa" ? "alerta" : "ok"}>{NOME_RESULTADO[x.resultado]}</Selo>}
        {x.status === "emitida" && !x.conferida && <Selo tom="alerta">Sem conferência</Selo>}
        <span className="flex w-full items-center gap-2 sm:block sm:w-32 sm:text-right">
          <Selo tom={SIT[s].tom}>{SIT[s].nome}</Selo>
          {x.validade && x.status === "emitida" && <span className="text-[12px] text-cinza sm:block">até {br(x.validade)}</span>}
        </span>
      </>
    );
  };

  if (!leitura && (porEscolher || mudando))
    return (
      <EscolhaDasCertidoes
        ds={ds}
        onConcluir={() => {
          salvar("dossies", { ...ds, selecao: { feita: feito() } });
          setMudando(false);
        }}
      />
    );
  return (
    <>
      <div className="space-y-7">
        <div>
          <Fita parte={r.prontas} total={r.total} rotulo="Certidões em dia" />
          <div className="mt-2 flex flex-wrap items-center gap-x-3">
            {!leitura && ds.partes.length > 0 && (
              <Botao pequeno onClick={() => setMudando(true)}>
                {ds.selecao ? "Mudar a seleção" : "Escolher certidões"}
              </Botao>
            )}
            {ds.selecao && (
              <span className="text-[12px] text-cinza">
                {ds.selecao.feita ? `Escolhidas por ${ds.selecao.feita.por}, ${brHora(ds.selecao.feita.em)}` : "A escolha das certidões ainda não foi concluída."}
              </span>
            )}
          </div>
        </div>
        {!leitura && semData.length > 0 && (
          <Nota>
            {semData.length === 1 ? "1 certidão está guardada" : `${semData.length} certidões estão guardadas`} sem data de emissão nem resultado.{" "}
            <Botao className="mt-2" pequeno disabled={lendo} onClick={lerTodas}>
              {lendo ? "Lendo os PDFs…" : "Preencher com o que está nos PDFs"}
            </Botao>
          </Nota>
        )}
        {ds.partes.map((p) => (
          <section key={p.id}>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <h3>
                <span className="text-[12px] uppercase text-cinza">{p.papel}</span>
                <span className="block text-[16px] font-semibold">{p.nome || "Sem nome"}</span>
                <span className="text-[13px] text-cinza">
                  {p.tipo === "IMOVEL"
                    ? [p.matricula && `matrícula ${p.matricula}`, p.inscricao && `inscrição ${p.inscricao}`].filter(Boolean).join(", ")
                    : mascaraDoc(p.doc) || "sem documento"}
                </span>
              </h3>
              {!leitura && (
                <span className="flex gap-2">
                  <Botao pequeno onClick={() => setPt(p)} icone={Pencil}>
                    Editar parte
                  </Botao>
                  <button
                    type="button"
                    aria-label={`Remover ${p.nome || p.papel}`}
                    className="grid size-11 place-items-center hover:bg-linho"
                    onClick={() => {
                      salvar("dossies", { ...ds, partes: ds.partes.filter((x) => x.id !== p.id), certidoes: ds.certidoes.filter((x) => x.parteId !== p.id) });
                      avisar(`${p.papel} fora do dossiê, com as certidões`, "ok", () => salvar("dossies", ds));
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </span>
              )}
            </div>
            <ul className="divide-y divide-linha border-y border-linha">
              {ds.certidoes
                .filter((x) => x.parteId === p.id)
                .map((x) => (
                  <li key={x.id}>
                    {leitura ? (
                      <div className={cx("flex w-full flex-wrap items-center gap-x-4 gap-y-1 py-2.5", situacaoCert(x) === "dispensada" && "opacity-50")}>
                        {linha(x)}
                        {x.arquivo && (
                          <Botao pequeno onClick={async () => !(await abrir(x.arquivo as string, x.arquivoNome)) && avisar("O arquivo está em outro navegador", "erro")}>
                            Abrir PDF
                          </Botao>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCe(x.id)}
                        className={cx("flex w-full flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-left hover:bg-linho", situacaoCert(x) === "dispensada" && "opacity-50")}
                      >
                        {linha(x)}
                      </button>
                    )}
                  </li>
                ))}
            </ul>
            {foraDoDossie(ds, p).length > 0 && <p className="mt-1.5 text-[12px] text-cinza">Fora deste dossiê: {foraDoDossie(ds, p).join(", ")}.</p>}
            {!leitura && (
              <select className="campo mt-2 max-w-72 text-[13px]" aria-label={`Pedir outra certidão de ${p.nome || p.papel}`} value="" onChange={(e) => pedir(p, e.target.value)}>
                <option value="">Pedir outra certidão</option>
                {TIPOS_CERT.filter((x) => x.para.includes(p.tipo)).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nome}
                  </option>
                ))}
              </select>
            )}
          </section>
        ))}
        {!leitura && (
          <div className="flex flex-wrap gap-2">
            {PAPEIS_DA_ORIGEM[ds.origem].map((x) => (
              <Botao key={x} pequeno onClick={() => setPt(partePara(x))}>
                <Plus size={14} /> {x}
              </Botao>
            ))}
          </div>
        )}

        <section className="escuro bg-carvao p-5 text-papel">
          <h3 className="text-[13px] font-semibold uppercase tracking-wide">Parecer da Gabi</h3>
          {leitura ? (
            <>
              <p className="mt-2 whitespace-pre-line text-[14px]">{ds.parecer || "Sem parecer ainda."}</p>
              <p className="mt-2 text-[13px] text-nevoa">
                {RISCO[ds.risco].nome}
                {ds.revisao && ` por ${ds.revisao.por}, ${brHora(ds.revisao.em)}`}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 text-[13px] text-nevoa">
                O painel organiza e aponta. Quem decide é a Gabi.
                {podeParecer(perfil, ds.origem) && !pode(perfil, "parecer") && " Registre aqui o parecer recebido dela: ficam o seu nome e a hora."}
              </p>
              <textarea
                className="campo mt-3 text-carvao"
                rows={4}
                aria-label="Parecer"
                value={parecer}
                onChange={(e) => setParecer(e.target.value)}
                placeholder="O que foi analisado, riscos e condições"
                disabled={!podeParecer(perfil, ds.origem)}
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {(["liberado", "com_ressalva", "travado"] as const).map((x) => (
                  <button
                    key={x}
                    type="button"
                    disabled={!podeParecer(perfil, ds.origem)}
                    title={podeParecer(perfil, ds.origem) ? undefined : `Quem decide: ${quemPode("parecer")}`}
                    className={cx("min-h-11 border px-3 disabled:opacity-40", ds.risco === x ? "border-papel bg-papel text-carvao" : "border-nevoa hover:bg-tecido")}
                    onClick={() => (faltaPara(x) ? avisar(faltaPara(x), "erro") : decidir(x))}
                  >
                    {RISCO[x].nome}
                  </button>
                ))}
                {ds.revisao && (
                  <span className="text-[13px] text-nevoa">
                    {RISCO[ds.risco].nome} por {ds.revisao.por}, {brHora(ds.revisao.em)}
                  </span>
                )}
              </div>
              <p className="mt-2 text-[12px] text-nevoa">Liberar exige tudo em dia, conferido e sem positiva. Com ressalva e travado exigem texto.</p>
            </>
          )}
        </section>
        <div className="flex flex-wrap gap-2">
          <a className={estiloBotao("linha", true)} href={`/imprimir?tipo=dossie&id=${encodeURIComponent(ds.id)}`} target="_blank" rel="noreferrer">
            <Printer size={14} /> Dossiê para a Gabi
          </a>
          {!leitura && (
            <Botao pequeno tom="texto" onClick={() => setApaga(true)} icone={Trash2}>
              Excluir dossiê
            </Botao>
          )}
        </div>
      </div>
      {c && <FichaCert key={c.id} ds={ds} c={c} onFecha={() => setCe(null)} />}
      <Gaveta
        aberta={!!pt}
        titulo={pt?.nome || pt?.papel || ""}
        onFecha={() => setPt(null)}
        rodape={
          <Botao tom="cheio" falta={[!pt?.nome && "nome"]} onClick={salvarParte}>
            Salvar parte
          </Botao>
        }
      >
        {pt && <Formulario grupos={gParte} valor={pt} onMuda={setPt} />}
      </Gaveta>
      <Confirmar
        aberta={apaga}
        titulo="Excluir este dossiê?"
        texto="As certidões e os PDFs guardados serão apagados."
        sim="Excluir dossiê"
        onNao={() => setApaga(false)}
        onSim={() => {
          for (const x of ds.certidoes) if (x.arquivo) void apagar(x.arquivo).catch(() => undefined);
          remover("dossies", ds.id);
          setApaga(false);
          onExcluido?.();
        }}
      />
    </>
  );
}

/** O dossiê numa gaveta: na consulta do jurídico e onde o negócio não tem aba para ele */
export function GavetaDossie({ ds, onFecha, leitura, onde }: { ds: Dossie; onFecha: () => void; leitura?: boolean; onde?: string }) {
  const r = resumoDossie(ds.certidoes);
  return (
    <Gaveta larga aberta titulo={ds.titulo} sub={`${r.prontas} de ${r.total} certidões em dia`} onFecha={onFecha}>
      {leitura && (
        <div className="mb-5">
          <Nota>
            Só consulta.{" "}
            {ds.origem === "avulso" ? "Para anexar, ligue este dossiê a um card ou contrato, na aba Dossiê dele." : "As certidões são anexadas no dossiê do card ou do contrato."}{" "}
            {onde && (
              <a className="underline underline-offset-4" href={onde}>
                Abrir onde anexar
              </a>
            )}
          </Nota>
        </div>
      )}
      <PainelDossie ds={ds} leitura={leitura} onExcluido={onFecha} />
    </Gaveta>
  );
}

/**
 * A aba Dossiê de um card ou contrato: o dossiê dele ou, sem nenhum, o botão que abre um com as
 * partes do negócio. Um dossiê avulso antigo pode ser ligado aqui.
 */
export function AbaDossie({ ds, podeAbrir, aviso, onAbrir, onLigar }: { ds?: Dossie; podeAbrir: boolean; aviso?: string; onAbrir: () => void; onLigar: (d: Dossie) => void }) {
  const le = usePosso("dossies");
  // o seletor devolve a lista do store (estável); filtrar dentro dele criaria uma lista nova a cada leitura
  const dossies = useSarto((s) => s.dados.dossies);
  const avulsos = dossies.filter((d) => d.origem === "avulso");
  const [ligar, setLigar] = useState("");
  if (!le) return <Nota>As certidões ficam com o comercial, o jurídico, a locação e os sócios. O seu perfil não abre o dossiê.</Nota>;
  if (ds) return <PainelDossie ds={ds} />;
  return (
    <div className="space-y-4">
      <p className="text-[14px]">Nenhum dossiê de certidões aberto. Ele nasce com as partes do negócio, e você escolhe quais certidões cada uma precisa.</p>
      <Botao tom="cheio" falta={!podeAbrir && (aviso || "Ainda não dá para abrir o dossiê.")} onClick={onAbrir}>
        <Plus size={16} /> Abrir dossiê
      </Botao>
      {!podeAbrir && aviso && <p className="text-[13px] text-cinza">{aviso}</p>}
      {avulsos.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-[12px] font-medium">
            Ou ligue um dossiê avulso
            <select className="campo mt-1" value={ligar} onChange={(e) => setLigar(e.target.value)}>
              <option value="">Escolha</option>
              {avulsos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.titulo}
                </option>
              ))}
            </select>
          </label>
          <Botao
            falta={[!ligar && "o dossiê avulso"]}
            onClick={() => {
              const d = avulsos.find((x) => x.id === ligar);
              if (d) onLigar(d);
            }}
          >
            Ligar
          </Botao>
        </div>
      )}
    </div>
  );
}
