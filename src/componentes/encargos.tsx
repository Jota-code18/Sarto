"use client";
import { ExternalLink, MessageCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { arquivosDe } from "@/lib/anexos";
import { conferir, pegar, textoDoPdf } from "@/lib/arquivos";
import { formatarLinha, lerConta, lerLinha } from "@/lib/boleto";
import { br, brComp, brCompLongo, hoje } from "@/lib/datas";
import {
  atualizarNoFinanceiro,
  avisoDaGarantia,
  CODIGO,
  cobrancaDesatualizada,
  comDetalhe,
  comPedido,
  contaDoMes,
  type Encargo,
  encargo,
  idNoFinanceiro,
  nomeConta,
  nomeNaFrase,
  paraContasPagar,
  quemManda,
  quemPaga,
  repasseDesatualizado,
  type SituacaoEncargo,
  segundaVia,
  textoPedido,
} from "@/lib/encargos";
import { brl, linkWhats, soDigitos } from "@/lib/formato";
import { tipoGarantia } from "@/lib/locacao";
import { apagarRascunho, chaveRascunho } from "@/lib/rascunho";
import { acao, useSarto } from "@/lib/store";
import type { Anexo, CodigosImovel, ContaDetalhe, ContaTipo, Contrato } from "@/lib/tipos";
import { usePosso } from "./ficha";
import { type CampoDef, Formulario } from "./formulario";
import { useRascunho } from "./rascunho";
import { Anexar, Botao, Copiar, cx, estiloBotao, Gaveta, Nota, Selo, type Tom } from "./ui";

export const SITUACAO: Record<SituacaoEncargo, { nome: string; tom: Tom }> = {
  paga: { nome: "Paga", tom: "ok" },
  atrasada: { nome: "Em atraso", tom: "erro" },
  a_vencer: { nome: "A vencer", tom: "neutro" },
  pedida: { nome: "Pedida", tom: "alerta" },
  sem: { nome: "Sem registro", tom: "neutro" },
  nao_tem: { nome: "Não tem", tom: "neutro" },
};

/** A conta de um mês numa célula: situação, valor e data; o toque abre o registro */
export function CelulaConta({ e, onAbrir, marcada }: { e: Encargo; onAbrir: () => void; marcada?: boolean }) {
  const s = SITUACAO[e.sit];
  const data = e.sit === "paga" ? e.det.pagoEm : e.det.vencimento;
  const linha2 = e.cotaUnica ? "cota única" : [e.det.valor ? brl(e.det.valor) : "", data ? br(data).slice(0, 5) : ""].filter(Boolean).join(" · ");
  const vazia = e.sit === "sem" || e.sit === "nao_tem";
  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-label={`${nomeConta(e.tipo)} de ${brComp(e.comp)}, ${e.k.imovel}: ${s.nome}`}
      aria-expanded={marcada}
      className={cx(
        "flex min-h-11 flex-col items-start justify-center gap-0.5 rounded-lg px-2 py-1 text-left transition-colors hover:bg-linho max-md:items-end max-md:text-right md:-mx-2",
        marcada && "bg-linho",
      )}
    >
      {vazia ? <span className="text-[13px] text-cinza underline decoration-nevoa underline-offset-4">{s.nome}</span> : <Selo tom={s.tom}>{s.nome}</Selo>}
      {linha2 && <span className="text-[12px] tabular-nums text-cinza">{linha2}</span>}
    </button>
  );
}

const LIMITE_LEITURA_MS = 20_000;

interface Edicao extends ContaDetalhe {
  id: string;
  codigo: string;
  administradora: string;
  administradoraSite: string;
  administradoraContato: string;
}

const camposDe = (tipo: ContaTipo, noFinanceiro: boolean): CampoDef[] => [
  { k: "linha", nome: "Linha digitável ou código de barras", col: 6, dica: "Cole a linha: o valor e o vencimento se preenchem" },
  { k: "valor", nome: "Valor", tipo: "dinheiro", col: 2 },
  { k: "vencimento", nome: "Vencimento", tipo: "data", col: 2 },
  { k: "pagoEm", nome: "Pago em", tipo: "data", col: 2, dica: "Vazio enquanto não foi pago", se: () => !noFinanceiro },
  { k: "doDono", nome: "Parte do proprietário", tipo: "dinheiro", col: 3, dica: "Obra, fundo de reserva ou taxa extra, se houver", se: () => tipo === "condominio" },
  { k: "anual", nome: "Cota única: vale para o ano todo", tipo: "sim", col: 6, se: () => tipo === "iptu" },
];

/** Mensagem pronta no WhatsApp do inquilino; ao abrir, o mês fica marcado como pedido */
export function PedirComprovantes({ es, nome }: { es: Encargo[]; nome: string }) {
  const contas = useSarto((s) => s.dados.contasInquilino);
  const { salvar, registrar } = acao();
  if (!es.length) return null;
  const { k, comp } = es[0];
  return (
    <a
      className={estiloBotao("linha", true)}
      href={linkWhats(quemManda(k, comp).tel, textoPedido(k, es))}
      target="_blank"
      rel="noreferrer"
      aria-label={`${nome} comprovantes de ${k.imovel} no WhatsApp`}
      onClick={() => {
        salvar("contasInquilino", comPedido(k, comp, contas, hoje()));
        registrar("Locação", `pediu os comprovantes de ${brComp(comp)} de ${k.imovel}`);
      }}
    >
      <MessageCircle size={15} aria-hidden /> {nome}
    </a>
  );
}

/** Qual conta está aberta: o contrato, o tipo e o mês */
export interface AlvoConta {
  contratoId: string;
  tipo: ContaTipo;
  comp: string;
}

/** A gaveta da conta: os botões do formulário ficam no rodapé dela */
export function GavetaConta({ alvo, onFecha, onContrato }: { alvo: AlvoConta | null; onFecha: () => void; onContrato?: (p: Partial<Contrato>) => void }) {
  const k = useSarto((s) => s.dados.contratos.find((x) => x.id === alvo?.contratoId));
  const [rodape, setRodape] = useState<HTMLElement | null>(null);
  return (
    <Gaveta
      aberta={!!alvo && !!k}
      titulo={alvo ? `${nomeConta(alvo.tipo)} de ${brCompLongo(alvo.comp)}` : ""}
      sub={k && `${k.imovel}, ${k.inquilino.nome}`}
      onFecha={onFecha}
      rodape={<div ref={setRodape} className="contents" />}
    >
      {alvo && k && (
        <FormConta key={`${alvo.contratoId}-${alvo.comp}-${alvo.tipo}`} k={k} tipo={alvo.tipo} comp={alvo.comp} onFecha={onFecha} onContrato={onContrato} rodape={rodape} />
      )}
    </Gaveta>
  );
}

/**
 * Registro de uma conta do imóvel: cola a linha ou anexa o PDF e o painel preenche valor e vencimento.
 * Mostra o código para achar a 2ª via, o que muda no boleto e no repasse e quando acionar a garantia.
 */
function FormConta({
  k,
  tipo,
  comp,
  onFecha,
  onContrato,
  rodape,
}: {
  k: Contrato;
  tipo: ContaTipo;
  comp: string;
  onFecha: () => void;
  /** a tela do contrato tem uma cópia em edição: recebe o que mudou nele */
  onContrato?: (p: Partial<Contrato>) => void;
  /** o rodapé da gaveta, onde ficam os botões */
  rodape: HTMLElement | null;
}) {
  const { dados, regras } = useSarto();
  const { salvar, mudar, avisar, registrar } = acao();
  const pagaContas = usePosso("contasPagar", true);
  const ci = contaDoMes(k.id, comp, dados.contasInquilino);
  const det = ci.detalhes?.[tipo];
  const id = `${ci.id}-${tipo}`;
  const cod = useMemo<CodigosImovel>(() => k.codigos ?? {}, [k.codigos]);
  const inicial = useMemo<Edicao>(
    () => ({
      id,
      ...det,
      linha: det?.linha ? formatarLinha(det.linha) : "",
      codigo: tipo === "condominio" ? "" : (cod[tipo] ?? ""),
      administradora: cod.administradora ?? "",
      administradoraSite: cod.administradoraSite ?? "",
      administradoraContato: cod.administradoraContato ?? "",
    }),
    [id, det, tipo, cod],
  );
  const [ed, setEd] = useState<Edicao>(inicial);
  const [lendo, setLendo] = useState(false);
  const [doPdf, setDoPdf] = useState("");
  const [ajustaCobranca, setAjustaCobranca] = useState(true);
  const [ajustaRepasse, setAjustaRepasse] = useState(true);
  const [manda, setManda] = useState(true);
  // o anexo se guarda na hora; o rascunho protege só o que foi digitado
  const semAnexos = useMemo(() => [{ ...inicial, boleto: undefined, comprovante: undefined }], [inicial]);
  const avisoRascunho = useRascunho("conta", ed, setEd, semAnexos);

  const digitos = soDigitos(ed.linha ?? "").length;
  const leitura = digitos ? lerLinha(ed.linha ?? "") : null;
  const outra = leitura?.ok && leitura.lida.conta && leitura.lida.conta !== tipo ? leitura.lida.conta : null;
  const mudarCampos = (n: Edicao) => {
    // linha nova e certa: valor e vencimento dela valem mais que o digitado antes
    if (n.linha !== ed.linha) {
      const l = lerLinha(n.linha ?? "");
      if (l.ok) return setEd({ ...n, linha: formatarLinha(l.lida.linha), valor: l.lida.valor ?? n.valor, vencimento: l.lida.vencimento ?? n.vencimento });
    }
    setEd(n);
  };

  const quem = quemPaga(k, tipo, comp);
  const limpo: ContaDetalhe = {
    valor: ed.valor,
    vencimento: ed.vencimento,
    linha: leitura?.ok ? leitura.lida.linha : undefined,
    pagoEm: ed.pagoEm,
    doDono: tipo === "condominio" ? Math.min(ed.doDono ?? 0, ed.valor ?? 0) : undefined,
    anual: tipo === "iptu" ? ed.anual : undefined,
    boleto: ed.boleto,
    comprovante: ed.comprovante,
  };
  const depois = comDetalhe(ci, tipo, limpo);
  const codigos: CodigosImovel =
    tipo === "condominio"
      ? { ...cod, administradora: ed.administradora.trim(), administradoraSite: ed.administradoraSite.trim(), administradoraContato: ed.administradoraContato.trim() }
      : { ...cod, [tipo]: ed.codigo.trim() };
  // com o que está na tela: a administradora digitada agora já vai para o contas a pagar
  const comCodigos = { ...k, codigos };
  const conta = encargo(comCodigos, tipo, comp, [depois]);
  const la = dados.contasPagar.find((c) => c.id === idNoFinanceiro(k.id, comp, tipo));
  const nova = pagaContas && !limpo.pagoEm ? paraContasPagar(conta) : null;
  const pagar = nova ? atualizarNoFinanceiro(nova, la) : null;
  const cobranca = tipo === "condominio" ? cobrancaDesatualizada(k, depois, dados.cobrancas) : null;
  const repasse = tipo === "condominio" ? repasseDesatualizado(k, depois, dados.repasses) : null;
  const garantia = conta.sit === "atrasada" && quem === "inquilino" ? avisoDaGarantia(k, tipoGarantia(k), conta.dias, regras) : null;
  const via = segundaVia(comCodigos, tipo);
  const erroLinha = leitura && !leitura.ok ? leitura.erro : outra ? `Esta linha é de ${nomeNaFrase(outra)}, não de ${nomeNaFrase(tipo)}.` : "";

  const anexar = async (campo: "boleto" | "comprovante", a: Anexo | undefined) => {
    const antes = new Set(arquivosDe(ed[campo]).map((x) => x.chave));
    setEd((v) => ({ ...v, [campo]: a, ...(campo === "comprovante" && a && !v.pagoEm && !la ? { pagoEm: hoje() } : {}) }));
    // a conta já salva guarda o anexo na hora: o arquivo não fica sem dono
    if (det) salvar("contasInquilino", comDetalhe(ci, tipo, { ...det, [campo]: a }));
    const novo = campo === "boleto" ? arquivosDe(a).find((x) => !antes.has(x.chave)) : undefined;
    if (!novo) return;
    setLendo(true);
    try {
      const b = await pegar(novo.chave);
      if (!b || (await conferir(b, ["pdf"]))) return setDoPdf("Em foto o painel não lê os números: cole a linha digitável ou preencha.");
      // PDF pesado ou internet lenta: passou do limite, libera o Salvar e pede para preencher
      const texto = await Promise.race([textoDoPdf(b), new Promise<never>((_, nao) => setTimeout(() => nao(new Error("demorou")), LIMITE_LEITURA_MS))]);
      const l = lerConta(texto);
      if (!l.linha && !l.valor && !l.vencimento) return setDoPdf("Não achei os dados neste PDF: cole a linha digitável ou preencha.");
      setEd((v) => ({ ...v, linha: l.linha ? formatarLinha(l.linha) : v.linha, valor: l.valor ?? v.valor, vencimento: l.vencimento ?? v.vencimento }));
      setDoPdf("Preenchido pelo PDF. Confira com a conta antes de salvar.");
    } catch {
      setDoPdf("Não consegui ler este PDF: cole a linha digitável ou preencha.");
    } finally {
      setLendo(false);
    }
  };

  const mudarContrato = (p: Partial<Contrato>) => {
    mudar("contratos", k.id, p);
    onContrato?.(p);
  };
  const guardar = () => {
    salvar("contasInquilino", depois);
    const chaves = Object.keys(codigos) as (keyof CodigosImovel)[];
    if (chaves.some((c) => (codigos[c] ?? "") !== (cod[c] ?? ""))) mudarContrato({ codigos });
    const feitos: string[] = [];
    if (cobranca && ajustaCobranca) {
      mudar("cobrancas", cobranca.cobranca.id, { encargos: cobranca.encargos });
      feitos.push("cobrança atualizada");
    }
    if (repasse?.muda && ajustaRepasse) {
      mudar("repasses", repasse.repasse.id, repasse.muda);
      feitos.push("repasse atualizado");
    }
    if (pagar && (la || manda)) {
      salvar("contasPagar", pagar);
      feitos.push(la ? "contas a pagar atualizada" : "lançada em contas a pagar");
    }
    apagarRascunho(localStorage, chaveRascunho("conta", id));
    registrar("Locação", `registrou ${nomeNaFrase(tipo)} de ${brComp(comp)} de ${k.imovel}${limpo.valor ? `: ${brl(limpo.valor)}` : ""}`);
    avisar(`Conta salva${feitos.length ? `, ${feitos.join(" e ")}` : ""}`);
    onFecha();
  };

  const naoTem = k.contas?.[tipo] === false;
  const link = via?.url && (
    <a className={estiloBotao("linha", true)} href={via.url} target="_blank" rel="noreferrer">
      <ExternalLink size={15} aria-hidden /> 2ª via: {via.nome}
    </a>
  );
  return (
    <div className="space-y-6">
      {avisoRascunho}
      {garantia && <Nota tom={garantia.acionar ? "erro" : "alerta"}>{garantia.texto}</Nota>}
      {naoTem && <Nota>Este imóvel está marcado como sem {nomeNaFrase(tipo)}. Ao registrar uma conta, ela aparece mesmo assim.</Nota>}

      {tipo !== "condominio" && (
        <section aria-label="Segunda via" className="space-y-3 rounded-xl border border-linha p-4">
          <Formulario grupos={[{ grupo: "", campos: [{ k: "codigo", nome: CODIGO[tipo].nome, col: 6, dica: `Fica ${CODIGO[tipo].onde}` }] }]} valor={ed} onMuda={setEd} />
          <div className="flex flex-wrap gap-2">
            {ed.codigo && <Copiar texto={ed.codigo}>Copiar código</Copiar>}
            {link}
          </div>
        </section>
      )}

      <div className="space-y-3">
        <Formulario grupos={[{ grupo: "", campos: camposDe(tipo, !!la) }]} valor={ed} onMuda={mudarCampos} />
        {erroLinha && <Nota tom={digitos < 44 ? "neutro" : "erro"}>{erroLinha}</Nota>}
        {leitura?.ok && !outra && !leitura.lida.vencimento && !ed.vencimento && <Nota>Esta linha traz o valor, mas não o vencimento: preencha a data.</Nota>}
        {leitura?.ok && !outra && <Copiar texto={leitura.lida.linha}>Copiar linha digitável</Copiar>}
      </div>

      <ul className="divide-y divide-linha border-y border-linha">
        <li className="flex flex-wrap items-center justify-between gap-2 py-3">
          <span>Conta ou boleto</span>
          <Anexar anexo={ed.boleto} pasta="contrato" rotulo="Conta ou boleto" onMuda={(a) => void anexar("boleto", a)} />
        </li>
        <li className="flex flex-wrap items-center justify-between gap-2 py-3">
          <span>Comprovante de pagamento</span>
          <Anexar anexo={ed.comprovante} pasta="contrato" rotulo="Comprovante de pagamento" onMuda={(a) => void anexar("comprovante", a)} />
        </li>
      </ul>
      <p aria-live="polite" className="text-[13px] text-cinza empty:hidden">
        {lendo ? "Lendo o PDF…" : doPdf}
      </p>

      {(quem === "sarto" || cobranca || repasse) && (
        <section aria-label="O que muda" className="space-y-2">
          {quem === "sarto" && (
            <p className="text-[13px] text-cinza">
              Quem paga é a Sarto{" "}
              {la?.pagoEm
                ? `e o financeiro pagou em ${br(la.pagoEm)}.`
                : la
                  ? `e a conta está em contas a pagar. Paga lá, fica paga aqui.`
                  : pagaContas
                    ? "(o contrato soma no boleto ou inclui no aluguel)."
                    : "(o contrato soma no boleto ou inclui no aluguel). O lançamento em contas a pagar é de quem cuida do financeiro."}
            </p>
          )}
          {pagar && !la && <Marcar valor={manda} onMuda={setManda} nome={`Lançar em contas a pagar: ${brl(pagar.valor)}, vence ${br(pagar.vencimento)}`} />}
          {cobranca && (
            <Marcar
              valor={ajustaCobranca}
              onMuda={setAjustaCobranca}
              nome={`Atualizar a cobrança de ${brComp(comp)}, ainda não paga: encargos de ${brl(cobranca.cobranca.encargos)} para ${brl(cobranca.encargos)}`}
            />
          )}
          {repasse?.muda && (
            <Marcar
              valor={ajustaRepasse}
              onMuda={setAjustaRepasse}
              nome={`Atualizar o repasse de ${brComp(comp)}, que espera aprovação: líquido de ${brl(repasse.repasse.liquido)} para ${brl(repasse.muda.liquido)}`}
            />
          )}
          {repasse && !repasse.muda && (
            <Nota tom="alerta">
              O repasse de {brComp(comp)} já foi aprovado com outro valor. Acerte {brl(Math.abs(repasse.diferenca))} {repasse.diferenca > 0 ? "a menos" : "a mais"} no próximo.
            </Nota>
          )}
        </section>
      )}

      {tipo === "condominio" && quem === "inquilino" && (limpo.doDono ?? 0) > 0 && (
        <Nota>O inquilino paga esta conta inteira. Os {brl(limpo.doDono)} do proprietário precisam voltar para ele e sair do repasse: lance como desconto na baixa.</Nota>
      )}

      {tipo === "condominio" && (
        <section aria-label="Segunda via" className="space-y-3">
          <Formulario
            grupos={[
              {
                grupo: "Administradora do condomínio",
                descricao: "De quem pedir a 2ª via. Fica guardada no contrato para os próximos meses.",
                campos: [
                  { k: "administradora", nome: "Nome da administradora", col: 3 },
                  { k: "administradoraContato", nome: "Telefone ou e-mail", col: 3 },
                  { k: "administradoraSite", nome: "Site da 2ª via", col: 6, dica: "Endereço completo, com https://" },
                ],
              },
            ]}
            valor={ed}
            onMuda={setEd}
          />
          {link}
        </section>
      )}

      {rodape &&
        createPortal(
          <Botao tom="cheio" className="max-sm:flex-auto" onClick={guardar} disabled={lendo} falta={erroLinha}>
            Salvar conta
          </Botao>,
          rodape,
        )}
      {!det && (
        <button
          type="button"
          className="min-h-11 text-[13px] text-cinza underline decoration-nevoa underline-offset-4 hover:text-tinta"
          onClick={() => {
            mudarContrato({ contas: { ...k.contas, [tipo]: naoTem } });
            avisar(naoTem ? "Conta de volta na lista deste imóvel" : `${k.imovel}: sem ${nomeNaFrase(tipo)}`);
            onFecha();
          }}
        >
          {naoTem ? "Este imóvel tem esta conta" : "Este imóvel não tem esta conta"}
        </button>
      )}
    </div>
  );
}

function Marcar({ valor, onMuda, nome }: { valor: boolean; onMuda: (v: boolean) => void; nome: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[13px]">
      <input type="checkbox" className="size-[18px] shrink-0 accent-carvao" checked={valor} onChange={(e) => onMuda(e.target.checked)} />
      <span>{nome}</span>
    </label>
  );
}
