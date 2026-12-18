"use client";
import { useRascunho } from "@/componentes/rascunho";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FichaRH, fichaVazia, usePosso } from "@/componentes/ficha";
import { Formulario, type GrupoDef, obrigatoriosVazios } from "@/componentes/formulario";
import { DocumentosDaPessoa } from "@/componentes/documentos";
import { Abas, Botao, Busca, Cabecalho, Confirmar, Gaveta, Nota, Selo, Vazio } from "@/componentes/ui";
import { useBusca } from "@/componentes/busca";
import { documentosDaPessoa } from "@/lib/documentos";
import { apagarAnexos } from "@/lib/arquivos";
import { hoje } from "@/lib/datas";
import { mascaraDoc, mascaraTel, novoId, semAcento } from "@/lib/formato";
import { administraUsuarios } from "@/lib/permissao";
import { ABAS_PESSOAS, type AbaPessoa, juntarPessoas, type LinhaPessoa, mesmoDocumento, pessoaNova, TIPOS_PESSOA } from "@/lib/pessoas";
import { acao, useSarto } from "@/lib/store";
import type { Ficha, PessoaSarto, TipoPessoa } from "@/lib/tipos";
import { bate } from "@/lib/busca";

const interno = (v: Record<string, unknown>) => ((v.tipos as TipoPessoa[] | undefined) ?? []).includes("interno");
const GRUPOS: GrupoDef[] = [
  {
    grupo: "Cadastro",
    campos: [
      { k: "nome", nome: "Nome ou razão social", col: 6, obrigatorio: true },
      { k: "funcao", nome: "Função ou o que fornece", col: 3, dica: "Na equipe: o cargo. Fornecedor: o serviço." },
      { k: "doc", nome: "CPF ou CNPJ", tipo: "doc", col: 3, se: (v) => !interno(v) },
      { k: "tel", nome: "Telefone", tipo: "tel", col: 3 },
      { k: "email", nome: "E-mail", tipo: "email", col: 3 },
      { k: "nascimento", nome: "Nascimento", tipo: "data", col: 2 },
      { k: "endereco", nome: "Endereço", col: 4, se: (v) => !interno(v) },
      { k: "obs", nome: "Observações", tipo: "area", col: 6, linhas: 3 },
    ],
  },
];
const DOCS = [
  { id: "identidade", nome: "Documento com foto (RG ou CNH)" },
  { id: "comprovante", nome: "Comprovante de endereço" },
  { id: "contrato", nome: "Contrato ou contrato social" },
  { id: "outro", nome: "Outro documento" },
];
const VAZIO: Record<AbaPessoa, string> = {
  corretor: "Nenhum corretor. Eles entram pela tela Corretores, com o checklist de entrada.",
  interno: "Ninguém da equipe interna. Use Nova pessoa e marque Equipe interna.",
  fornecedor: "Nenhum fornecedor. Use Nova pessoa e marque Fornecedor: as contas a pagar usam esta lista.",
  proprietario: "Nenhum proprietário. Eles aparecem sozinhos quando entram num contrato, captação ou venda.",
  inquilino: "Nenhum inquilino. Eles aparecem sozinhos quando entram num contrato de locação.",
  comprador: "Nenhum comprador. Eles aparecem sozinhos quando entram numa venda do pós-venda.",
  cliente: "Nenhum cliente. Os leads do comercial aparecem aqui.",
};

/** E-mails com conta no painel: só quem administra usuários lê a lista */
function useContas() {
  const pode = useSarto((s) => !!s.sessao && administraUsuarios(s.perfil));
  const [emails, setEmails] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!pode) return;
    let vivo = true;
    fetch("/api/conta/usuarios", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { contas?: { email: string }[] } | null) => {
        if (vivo && j?.contas) setEmails(new Set(j.contas.map((c) => c.email.toLowerCase())));
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [pode]);
  return emails;
}

export default function Pessoas() {
  const { dados } = useSarto();
  const { salvar, remover, avisar, registrar } = acao();
  const grava = usePosso("pessoas", true);
  const veRH = usePosso("fichas", true);
  const contas = useContas();
  const [aba, setAba] = useState<AbaPessoa>("interno");
  const [busca, setBusca] = useBusca("/pessoas");
  const [ver, setVer] = useState<LinhaPessoa | null>(null);
  const [ed, setEd] = useState<PessoaSarto | null>(null);
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [apaga, setApaga] = useState(false);

  const todas = juntarPessoas(dados);
  const termo = semAcento(busca.trim());
  const daAba = todas.filter((l) => l.tipos.includes(aba));
  // com busca, procura em todas as abas: quem procura um nome não sabe em que aba a pessoa está
  const lista = termo ? todas.filter((l) => bate(busca, l.nome, l.email, l.funcao, l.doc, l.tel)) : daAba;

  const editar = (p: PessoaSarto) => {
    setVer(null);
    setEd(p);
    setFicha(veRH ? (dados.fichas.find((f) => f.id === p.id) ?? fichaVazia(p.id)) : null);
  };
  const abrir = (l: LinhaPessoa) => {
    const p = l.pessoaId && dados.pessoas.find((x) => x.id === l.pessoaId);
    if (p) editar(p);
    else setVer(l);
  };
  const fechar = () => {
    setEd(null);
    setVer(null);
    setFicha(null);
  };
  const linhaDe = (p: PessoaSarto) => todas.find((l) => l.pessoaId === p.id);
  const temConta = (l: LinhaPessoa) => (contas && l.email && (l.tipos.includes("interno") || l.tipos.includes("corretor")) ? contas.has(l.email.toLowerCase()) : null);

  const avisoRascunho = useRascunho("pessoa", ed, setEd, dados.pessoas);
  return (
    <>
      <Cabecalho
        area="GESTÃO PESSOAS"
        titulo="Cadastro de pessoas"
        texto="Todos os envolvidos com a Sarto. Quem já está num contrato, venda, captação ou lead aparece sozinho, uma vez só."
      >
        {grava && (
          <Botao tom="cheio" onClick={() => editar({ ...pessoaNova(aba === "corretor" ? [] : [aba], hoje()), id: novoId() })}>
            <Plus size={16} /> Nova pessoa
          </Botao>
        )}
      </Cabecalho>
      <Abas atual={aba} onMuda={setAba} itens={ABAS_PESSOAS.map((a) => ({ ...a, n: todas.filter((l) => l.tipos.includes(a.id)).length }))} />
      <div className="mb-4">
        <Busca valor={busca} onMuda={setBusca} placeholder="Buscar por nome, CPF ou e-mail" />
      </div>
      {lista.length === 0 ? (
        <Vazio>{busca ? `Ninguém com “${busca}”.` : VAZIO[aba]}</Vazio>
      ) : (
        <ul className="divide-y divide-linha border-y border-linha">
          {lista.map((l) => {
            const conta = temConta(l);
            return (
              <li key={l.chave}>
                <button
                  type="button"
                  onClick={() => abrir(l)}
                  className="flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-left hover:bg-linho"
                >
                  <span className="min-w-0">
                    <span className="block font-medium">{l.nome}</span>
                    <span className="block break-words text-[13px] text-cinza">
                      {[
                        l.funcao,
                        l.doc && mascaraDoc(l.doc),
                        l.tel && mascaraTel(l.tel),
                        l.origens.length > 0 &&
                          l.origens
                            .map((o) => o.rotulo)
                            .slice(0, 2)
                            .join(", ") + (l.origens.length > 2 ? ` e mais ${l.origens.length - 2}` : ""),
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Sem dados de contato"}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {l.tipos
                      .filter((t) => t !== aba)
                      .map((t) => (
                        <Selo key={t}>{ABAS_PESSOAS.find((a) => a.id === t)?.um}</Selo>
                      ))}
                    {conta !== null && <Selo tom={conta ? "ok" : "neutro"}>{conta ? "Tem conta no painel" : "Sem conta no painel"}</Selo>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Gaveta
        aberta={!!ver}
        titulo={ver?.nome ?? ""}
        sub={ver?.tipos.map((t) => ABAS_PESSOAS.find((a) => a.id === t)?.um).join(", ")}
        onFecha={fechar}
        rodape={
          ver &&
          grava &&
          !ver.pessoaId &&
          ver.tipos.some((t) => t !== "corretor") && (
            <Botao
              tom="cheio"
              onClick={() =>
                editar({
                  ...pessoaNova(
                    ver.tipos.filter((t): t is TipoPessoa => t !== "corretor"),
                    hoje(),
                  ),
                  id: novoId(),
                  nome: ver.nome,
                  doc: ver.doc,
                  tel: ver.tel,
                  email: ver.email,
                })
              }
            >
              Completar cadastro
            </Botao>
          )
        }
      >
        {ver && (
          <div className="space-y-5">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[14px]">
              <dt className="text-cinza">CPF ou CNPJ</dt>
              <dd>{ver.doc ? mascaraDoc(ver.doc) : "Não informado"}</dd>
              <dt className="text-cinza">Telefone</dt>
              <dd>{ver.tel ? mascaraTel(ver.tel) : "Não informado"}</dd>
              <dt className="text-cinza">E-mail</dt>
              <dd className="break-all">{ver.email || "Não informado"}</dd>
            </dl>
            <Origens linha={ver} />
            <DocumentosDaPessoa docs={documentosDaPessoa(ver, dados.documentos)} />
            {!ver.pessoaId && <Nota>Estes dados vêm de onde a pessoa aparece. Completar o cadastro guarda função, endereço, observações e, para o RH, banco e documentos.</Nota>}
          </div>
        )}
      </Gaveta>

      <Gaveta
        aberta={!!ed}
        titulo={ed?.nome || "Nova pessoa"}
        onFecha={fechar}
        rodape={
          ed && (
            <>
              {grava && dados.pessoas.some((p) => p.id === ed.id) && (
                <Botao tom="texto" onClick={() => setApaga(true)} icone={Trash2}>
                  Excluir
                </Botao>
              )}
              {grava && (
                <Botao
                  tom="cheio"
                  onClick={() => {
                    const falta = obrigatoriosVazios(GRUPOS[0].campos, ed);
                    if (falta.length) return avisar(`Falta: ${falta.join(", ")}`, "erro");
                    if (!ed.tipos.length) return avisar("Marque pelo menos um tipo", "erro");
                    const outra = !interno(ed as unknown as Record<string, unknown>) && mesmoDocumento(ed, dados.pessoas);
                    if (outra) return avisar(`${outra.nome} já está cadastrado com este CPF ou CNPJ. Abra o cadastro dele e marque o tipo que falta.`, "erro");
                    const novo = !dados.pessoas.some((p) => p.id === ed.id);
                    // equipe interna: CPF e endereço ficam só na ficha de RH
                    salvar("pessoas", interno(ed as unknown as Record<string, unknown>) ? { ...ed, doc: "", endereco: "" } : ed);
                    if (ficha && veRH && interno(ed as unknown as Record<string, unknown>)) salvar("fichas", ficha);
                    if (novo) registrar("Pessoas", `cadastrou ${ed.nome}`);
                    avisar("Cadastro salvo");
                    fechar();
                  }}
                >
                  Salvar
                </Botao>
              )}
            </>
          )
        }
      >
        {avisoRascunho && <div className="mb-5">{avisoRascunho}</div>}
        {ed && (
          <div className="space-y-6">
            <fieldset>
              <legend className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Tipo</legend>
              <div className="flex flex-wrap gap-x-5">
                {TIPOS_PESSOA.map((t) => (
                  <label key={t.id} className="flex min-h-11 cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-[18px] accent-carvao"
                      checked={ed.tipos.includes(t.id)}
                      disabled={!grava}
                      onChange={(e) => setEd({ ...ed, tipos: e.target.checked ? [...ed.tipos, t.id] : ed.tipos.filter((x) => x !== t.id) })}
                    />
                    {t.um}
                  </label>
                ))}
              </div>
            </fieldset>
            <Formulario grupos={GRUPOS} valor={ed} onMuda={setEd} />
            {interno(ed as unknown as Record<string, unknown>) && !ficha && <Nota>CPF, endereço, banco e documentos da equipe ficam na ficha de RH, que você não vê.</Nota>}
            {/* a ficha de RH é só da equipe interna; para os outros, CPF e endereço ficam no cadastro */}
            {ficha && interno(ed as unknown as Record<string, unknown>) && <FichaRH valor={ficha} onMuda={setFicha} docs={DOCS} />}
            {linhaDe(ed) && <Origens linha={linhaDe(ed) as LinhaPessoa} />}
            {!interno(ed as unknown as Record<string, unknown>) && <DocumentosDaPessoa docs={documentosDaPessoa(ed, dados.documentos)} />}
          </div>
        )}
      </Gaveta>
      <Confirmar
        aberta={apaga}
        titulo="Excluir este cadastro?"
        texto="Sai o cadastro, a ficha de RH e os arquivos dela. Contratos, vendas e leads em que a pessoa aparece continuam como estão."
        sim="Excluir cadastro"
        onNao={() => setApaga(false)}
        onSim={() => {
          if (ed) {
            remover("pessoas", ed.id);
            const f = dados.fichas.find((x) => x.id === ed.id);
            if (f && veRH) {
              apagarAnexos(f.anexos);
              remover("fichas", f.id);
            }
            registrar("Pessoas", `excluiu o cadastro de ${ed.nome}`);
          }
          setApaga(false);
          fechar();
        }}
      />
    </>
  );
}

function Origens({ linha }: { linha: LinhaPessoa }) {
  if (!linha.origens.length) return null;
  return (
    <section>
      <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">Onde aparece</h3>
      <ul className="divide-y divide-linha">
        {linha.origens.map((o) => (
          <li key={o.rotulo}>
            <Link href={o.href} className="flex min-h-11 items-center justify-between gap-3 underline-offset-4 hover:underline">
              {o.rotulo}
              <span className="text-[13px] text-cinza">Abrir</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
