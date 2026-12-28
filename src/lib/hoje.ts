import { faltaAniversario } from "./agenda";
import { jaAssinado, ondeFicaODossie, resumoDossie } from "./certidoes";
import { CHECK_CORRETOR } from "./comercial";
import { lerCard } from "./cardDaLocacao";
import { atraso } from "./contratacao";
import { agora, br, competencia, diasEntre, hoje, maisComp, maisDias, prazo } from "./datas";
import { pendenciasDosCasos } from "./acordo";
import { paraNotificar, prazosAbertos } from "./despejo";
import { comDocsNoContrato } from "./docsNoChecklist";
import { mudouDepoisDeAprovar } from "./donos";
import { situacaoEmissao } from "./fatura";
import { aDescontar, DESCONTAR_DE, nomeConta } from "./financeiro";
import { brl } from "./formato";
import { dividirComissao, ETAPAS_VENDA, emContrato, horasAte, prazoPix } from "./juridico";
import { alertasContrato, gerarCobrancas, intermediacao, situacao, totalCobranca } from "./locacao";
import { avisosDoCard, escolhidosDa } from "./prazosEtapa";
import { colunaDoCard, colunasDe } from "./quadro";
import { pendenciasDosContratos } from "./contratoReserva";
import { pendenciasDasReservas } from "./reservas";
import type { Cobranca, Dados, EmailEnviado, Perfil, Regras } from "./tipos";
import { dentroPadrao } from "./varredura";

export interface Pend {
  id: string;
  area: string;
  texto: string;
  detalhe?: string;
  href: string;
  grave: boolean;
  /** espera um "sim" de alguém */
  aprovar?: boolean;
  /** quantos itens esta linha representa */
  qtd?: number;
  perfis: Perfil[];
}

/** Faturas que já podem sair e ninguém gerou: do mês de hoje até o mês que o prazo de emissão alcança */
function faturasAEmitir(d: Dados, r: Regras, h: string): Cobranca[] {
  const ate = competencia(maisDias(h, r.faturaDiasAntes));
  const novas: Cobranca[] = [];
  for (let comp = competencia(h); comp <= ate; comp = maisComp(comp, 1)) novas.push(...gerarCobrancas(d.contratos, d.cobrancas, comp, d.contasInquilino, r));
  return novas.filter((c) => situacaoEmissao(c.vencimento, r, h) === "emitir");
}

/** Tudo que espera alguém agora, calculado dos dados. Uma lista só para todos os setores. */
function pendencias(d: Dados, r: Regras): Pend[] {
  const h = hoje();
  const p: Pend[] = [];
  const add = (x: Pend) => p.push(x);
  const contrato = (id: string) => d.contratos.find((c) => c.id === id);
  const corretor = (id: string) => d.corretores.find((c) => c.id === id)?.nome ?? "";

  /* Aprovações */
  const reps = d.repasses.filter((x) => x.status === "calculado");
  if (reps.length) {
    const atras = reps.filter((x) => x.previsto < h).length;
    add({
      id: "repasses",
      area: "Locação",
      href: "/aprovacoes",
      grave: atras > 0,
      aprovar: true,
      qtd: reps.length,
      perfis: ["locacao", "socios"],
      texto:
        reps.length === 1
          ? `Repasse de ${brl(reps[0].liquido)} para ${contrato(reps[0].contratoId)?.proprietario.nome ?? "proprietário"}`
          : `${reps.length} repasses: ${brl(reps.reduce((a, x) => a + x.liquido, 0))}`,
      detalhe: atras ? `${atras} com data prevista vencida` : "dentro da data prevista",
    });
  }
  for (const x of d.multas.filter((x) => x.status === "proposta"))
    add({
      id: `mul${x.id}`,
      area: "Locação",
      texto: `Multa de ${brl(x.valor)} para ${contrato(x.contratoId)?.inquilino.nome ?? "inquilino"}`,
      detalhe: x.motivo,
      href: "/aprovacoes",
      grave: false,
      aprovar: true,
      perfis: ["locacao", "socios"],
    });
  for (const v of d.vendas.filter((v) => v.comissaoStatus === "enviada"))
    add({
      id: `com${v.id}`,
      area: "Comissão",
      texto: `Comissão de ${brl(dividirComissao(v, r, corretor(v.corretorId)).total)}`,
      detalhe: v.imovel,
      href: "/aprovacoes",
      grave: false,
      aprovar: true,
      perfis: ["socios"],
    });
  for (const m of d.minutas.filter((m) => m.status === "em_revisao")) {
    const hh = horasAte(m.prazo);
    add({
      id: `min${m.id}`,
      area: "Jurídico",
      texto: `Revisar minuta: ${m.titulo}`,
      detalhe: hh < 0 ? `prazo venceu há ${-hh}h` : `${hh}h de prazo`,
      href: "/minutas",
      grave: hh < 0,
      aprovar: true,
      perfis: ["juridico"],
    });
  }
  for (const c of d.captacoes.filter((c) => c.fotos.length >= r.fotosMin[c.tipo] && !c.fotosAprovadas))
    add({
      id: `fot${c.id}`,
      area: "Captação",
      texto: `Aprovar fotos: ${c.titulo || c.bairro}`,
      detalhe: `${c.fotos.length} fotos`,
      href: "/captacao",
      grave: false,
      aprovar: true,
      perfis: ["comercial"],
    });
  for (const x of d.posts.filter((x) => x.status === "aprovacao"))
    add({
      id: `pos${x.id}`,
      area: "Marketing",
      texto: `Aprovar post: ${x.titulo}`,
      detalhe: `sai ${prazo(x.data)}`,
      href: "/marketing",
      grave: x.data < h,
      aprovar: true,
      perfis: ["marketing"],
    });

  /* Locação */
  for (const k of d.contratos.filter((x) => !intermediacao(x)))
    for (const [i, a] of alertasContrato(comDocsNoContrato(k, d.documentos ?? []).k, d.cobrancas, d.contasInquilino, r).entries())
      if (a.cor === "vermelho")
        add({
          id: `loc${k.id}${i}`,
          area: "Locação",
          texto: a.texto,
          detalhe: [k.imovel, k.inquilino.nome].filter(Boolean).join(", "),
          href: `/locacao?c=${k.id}${a.tipo === "conta" ? "&aba=contas" : a.tipo === "checklist" ? "&aba=documentos" : ""}`,
          grave: a.tipo === "pagamento" || a.tipo === "conta",
          perfis: ["locacao", "socios"],
        });
  // repasse aprovado e com dia marcado: a transferência é feita por uma pessoa, e o painel lembra
  for (const x of d.repasses.filter((x) => x.status === "aprovado" && x.programado && x.programado.para <= h)) {
    const k = contrato(x.contratoId);
    const tarde = (x.programado?.para ?? h) < h;
    add({
      id: `rpg${x.id}`,
      area: "Locação",
      texto: `Transferir repasse de ${brl(x.liquido)} para ${k?.proprietario.nome ?? "proprietário"}`,
      detalhe: tarde ? `programado para ${br(x.programado?.para)}, ainda sem baixa` : "programado para hoje",
      href: `/locacao/cobrancas?aba=repasses&mes=${x.comp}`,
      grave: tarde,
      perfis: ["locacao", "socios"],
    });
  }
  for (const x of d.repasses.filter((x) => mudouDepoisDeAprovar(x, contrato(x.contratoId))))
    add({
      id: `rpx${x.id}`,
      area: "Locação",
      texto: `O Pix do repasse de ${contrato(x.contratoId)?.proprietario.nome ?? "proprietário"} mudou depois da aprovação`,
      detalhe: "confirme com o proprietário por telefone e aprove de novo",
      href: "/aprovacoes",
      grave: true,
      aprovar: true,
      perfis: ["locacao", "socios"],
    });
  // o banco recebeu e a fatura não mostra: alguém precisa conferir antes de cobrar de novo ou de repassar
  for (const b of (d.boletos ?? []).filter((x) => x.situacao === "pago" && x.ambiente === "producao")) {
    const c = d.cobrancas.find((x) => x.id === b.cobrancaId);
    const semBaixa = !c?.pagoEm;
    // com baixa de outro dia ou valor, pode ter sido pago duas vezes: avisa por 15 dias
    const outra = !!c?.pagoEm && !!b.erro && diasEntre(b.pagoEm ?? h, h) <= 15;
    if (!semBaixa && !outra) continue;
    add({
      id: `bol${b.id}`,
      area: "Locação",
      texto: `${semBaixa ? "Boleto pago com a fatura sem baixa" : "Boleto pago de fatura que já tinha baixa"}: ${contrato(b.contratoId)?.inquilino.nome ?? ""}`,
      detalhe: `o Sicoob recebeu ${brl(b.valorPago ?? b.valor)} em ${br(b.pagoEm)}. Confira`,
      href: c ? `/locacao/cobrancas?fatura=${c.id}` : `/locacao?c=${b.contratoId}`,
      grave: true,
      perfis: ["locacao", "socios"],
    });
  }
  const emitir = faturasAEmitir(d, r, h);
  if (emitir.length && !r.faturaAuto)
    add({
      id: "faturas",
      area: "Locação",
      texto: emitir.length === 1 ? "1 fatura para emitir" : `${emitir.length} faturas para emitir`,
      detalhe: `a primeira vence em ${br(emitir.map((c) => c.vencimento).sort()[0])}`,
      href: "/locacao/cobrancas?aba=agendadas",
      grave: false,
      qtd: emitir.length,
      perfis: ["locacao"],
    });
  // só o último e-mail de cada fatura ou repasse, e só enquanto ainda dá para fazer algo
  const ultimos = new Map<string, EmailEnviado>();
  for (const e of [...(d.emails ?? [])].sort((a, b) => a.em.localeCompare(b.em))) ultimos.set(e.cobrancaId ?? e.repasseId ?? e.id, e);
  for (const e of ultimos.values()) {
    if (e.situacao !== "devolvido" && e.situacao !== "spam") continue;
    if (diasEntre(e.em.slice(0, 10), h) > 15) continue;
    const k = contrato(e.contratoId);
    add({
      id: `eml${e.id}`,
      area: "Locação",
      texto: `E-mail ${e.situacao === "spam" ? "marcado como spam" : "devolvido"}: ${(e.tipo === "aviso" ? k?.inquilino.nome : k?.proprietario.nome) ?? ""}`,
      detalhe: "confira o endereço no contrato",
      href: `/locacao?c=${e.contratoId}`,
      grave: false,
      perfis: ["locacao"],
    });
  }
  for (const c of d.cobrancas.filter((c) => situacao(c) === "vence_hoje"))
    add({
      id: `vh${c.id}`,
      area: "Locação",
      texto: `Aluguel vence hoje: ${contrato(c.contratoId)?.inquilino.nome ?? ""}`,
      detalhe: brl(totalCobranca(c)),
      href: "/locacao/cobrancas",
      grave: false,
      perfis: ["locacao"],
    });
  const doFunil = colunasDe(d.quadros, "contratoLocacao");
  for (const c of d.contratacoes ?? []) {
    const nomeColuna = doFunil.find((x) => x.id === colunaDoCard(doFunil, c.coluna))?.nome;
    for (const a of avisosDoCard(c, lerCard(c, d, h).check, { horas: r.prazoAnaliseHoras, diasParado: r.contratoParadoDias, hoje: h, docs: d.documentos ?? [], nomeColuna }))
      add({
        id: a.tipo === "horas" ? `ctl${c.id}` : `ctl${c.id}:${a.tipo}:${a.etapa}`,
        area: "Locação",
        texto: `${a.texto}: ${c.imovel}`,
        detalhe: c.inquilino.nome,
        href: `/locacao/contratacao?c=${encodeURIComponent(c.id)}`,
        grave: a.grave,
        // o lembrete vai a quem cuida da etapa; o atraso chega também aos sócios
        perfis:
          a.tipo === "horas" && !escolhidosDa(c, a.etapa).length
            ? ["locacao", "juridico", "socios"]
            : [...new Set<Perfil>([...a.responsaveis, ...(a.grave ? (["socios"] as const) : [])])],
      });
  }
  for (const c of d.chamados.filter((c) => c.status === "aberto"))
    add({
      id: `cha${c.id}`,
      area: "Locação",
      texto: `Chamado aberto: ${c.titulo}`,
      detalhe: `${contrato(c.contratoId)?.imovel ?? ""}, ${prazo(c.abertoEm)}`,
      href: "/locacao/atendimento",
      grave: diasEntre(c.abertoEm, h) > 2,
      perfis: ["locacao"],
    });

  /* Jurídico */
  const atrasados = paraNotificar(d, r, h);
  for (const x of atrasados)
    if (x.enviada && x.caso)
      add({
        id: `dsp${x.caso.id}receb`,
        area: "Jurídico",
        texto: `Notificação de ${x.k.inquilino.nome || "inquilino"} sem confirmação de recebimento`,
        detalhe: `${x.k.imovel}, enviada em ${br(x.enviada)}`,
        href: `/despejos?caso=${encodeURIComponent(x.caso.id)}`,
        grave: diasEntre(x.enviada, h) > 7,
        perfis: ["juridico", "locacao", "socios"],
      });
  for (const x of pendenciasDosCasos(d, h))
    add({
      id: x.id,
      area: "Jurídico",
      texto: x.texto,
      detalhe: x.detalhe,
      href: `/despejos?caso=${encodeURIComponent(x.caso)}`,
      grave: x.grave,
      perfis: ["juridico", "locacao", "socios"],
    });
  const notificar = atrasados.filter((x) => !x.enviada);
  if (notificar.length)
    add({
      id: "notificar",
      area: "Jurídico",
      texto: notificar.length === 1 ? `Notificar ${notificar[0].k.inquilino.nome || "o inquilino"}: aluguel atrasado` : `${notificar.length} inquilinos para notificar`,
      detalhe: `${notificar.length === 1 ? notificar[0].k.imovel : "o mais antigo"}, ${notificar[0].dias} dias de atraso`,
      href: "/despejos",
      grave: true,
      qtd: notificar.length,
      perfis: ["juridico", "locacao", "socios"],
    });
  for (const x of d.despejos ?? [])
    for (const p of prazosAbertos(x)) {
      const n = diasEntre(h, p.em);
      if (n > 5) continue;
      const k = contrato(x.contratoId);
      add({
        id: `dsp${x.id}${p.id}`,
        area: "Jurídico",
        texto: `${p.nome}: ${n < 0 ? `venceu há ${-n} ${n === -1 ? "dia" : "dias"}` : prazo(p.em, h)}`,
        detalhe: [k?.imovel, k?.inquilino.nome].filter(Boolean).join(", "),
        href: `/despejos?caso=${encodeURIComponent(x.id)}`,
        grave: n <= 1,
        perfis: ["juridico", "locacao", "socios"],
      });
    }
  const colunasPos = colunasDe(d.quadros, "vendas");
  const colunasCon = colunasDe(d.quadros, "contratoVenda");
  for (const v of d.vendas.filter((v) => !v.finalizada)) {
    const naoContrato = !emContrato(v);
    const colunas = naoContrato ? colunasPos : colunasCon;
    const col = colunaDoCard(colunas, naoContrato ? v.coluna : v.colunaContrato);
    const href = `${naoContrato ? "/pos-venda" : "/pos-venda/contrato"}?v=${v.id}`;
    const h = naoContrato ? null : atraso({ coluna: col, entrouEm: v.entrouEm }, r.prazoAnaliseHoras, Date.now(), ETAPAS_VENDA);
    if (h !== null)
      add({
        id: `cvp${v.id}`,
        area: "Jurídico",
        texto: `${colunas.find((c) => c.id === col)?.nome ?? "Contrato de venda"} passou de ${r.prazoAnaliseHoras}h: ${v.imovel}`,
        detalhe: h ? `${h}h de atraso` : "venceu agora",
        href,
        grave: true,
        perfis: ["juridico", "comercial"],
      });
    const px = prazoPix(v, r);
    if (px && !v.pixEm)
      add({
        id: `pix${v.id}`,
        area: "Pós-venda",
        texto: px.vencido ? "Pix da comissão atrasado" : `Pix da comissão em ${px.horas}h`,
        detalhe: v.imovel,
        href,
        grave: px.vencido,
        perfis: ["socios", "comercial", "locacao"],
      });
    const parada = Math.round((Date.now() - new Date(v.desde).getTime()) / 864e5);
    if (parada >= 7)
      add({
        id: `par${v.id}`,
        area: "Pós-venda",
        texto: `Parada há ${parada} dias em ${colunas.find((c) => c.id === col)?.nome ?? ""}`,
        detalhe: v.imovel,
        href,
        grave: true,
        perfis: ["socios", "comercial", "juridico"],
      });
  }
  for (const ds of d.dossies) {
    const s = resumoDossie(ds.certidoes);
    if (s.vencidas && !jaAssinado(ds, d.contratos))
      add({
        id: `cev${ds.id}`,
        area: "Certidões",
        texto: `${s.vencidas} ${s.vencidas === 1 ? "certidão vencida" : "certidões vencidas"}`,
        detalhe: ds.titulo,
        href: ondeFicaODossie(ds, d.contratos),
        grave: true,
        perfis: ["juridico", "comercial"],
      });
    if (s.positivas && ds.risco === "a_analisar")
      add({
        id: `cep${ds.id}`,
        area: "Certidões",
        texto: `${s.positivas} ${s.positivas === 1 ? "certidão positiva" : "certidões positivas"} sem parecer`,
        detalhe: ds.titulo,
        href: ondeFicaODossie(ds, d.contratos),
        grave: true,
        perfis: ["juridico", "comercial", "socios"],
      });
    if (s.pendentes && ds.risco === "a_analisar")
      add({
        id: `cef${ds.id}`,
        area: "Certidões",
        texto: `${s.pendentes} ${s.pendentes === 1 ? "certidão a emitir" : "certidões a emitir"}`,
        detalhe: ds.titulo,
        href: ondeFicaODossie(ds, d.contratos),
        grave: false,
        perfis: ["comercial", "juridico"],
      });
  }

  /* Comercial */
  const semCorretor = d.leads.filter((l) => l.status === "novo" && !l.corretorId).length;
  if (semCorretor)
    add({ id: "leadsem", area: "Leads", texto: `${semCorretor} ${semCorretor === 1 ? "lead sem" : "leads sem"} corretor`, href: "/leads", grave: true, perfis: ["comercial"] });
  const parados = d.leads.filter((l) => l.status === "novo" && diasEntre(l.criadoEm, h) >= 2).length;
  if (parados)
    add({
      id: "leadpar",
      area: "Leads",
      texto: `${parados} ${parados === 1 ? "lead novo" : "leads novos"} há 2 dias ou mais sem atendimento`,
      href: "/leads",
      grave: true,
      perfis: ["comercial", "corretor"],
    });
  const foraJet = d.leads.filter((l) => !l.noJetimob && l.status !== "perdido").length;
  if (foraJet)
    add({ id: "leadjet", area: "Leads", texto: `${foraJet} ${foraJet === 1 ? "lead" : "leads"} ainda fora do JetImob`, href: "/leads", grave: false, perfis: ["comercial"] });
  for (const c of d.corretores.filter((c) => c.status === "entrando")) {
    const falta = CHECK_CORRETOR.flatMap((g) => g.itens).filter((i) => !c.checklist[i.id]);
    if (falta.length)
      add({
        id: `cor${c.id}`,
        area: "Corretores",
        texto: `${c.nome}: ${falta.length} ${falta.length === 1 ? "item" : "itens"} para concluir a entrada`,
        detalhe: falta
          .slice(0, 3)
          .map((i) => i.nome)
          .join(", "),
        href: "/corretores",
        grave: diasEntre(c.entrada, h) > 10,
        perfis: falta.some((i) => i.quem === "Yan") ? ["comercial", "marketing"] : ["comercial"],
      });
  }
  const abordar = d.anuncios.filter((a) => a.status === "abordar" && !/\bsarto\b/i.test(a.anunciante) && dentroPadrao(a, r));
  const novos = abordar.filter((a) => diasEntre(a.primeiraVez, h) < 7).length;
  if (abordar.length)
    add({
      id: "varr",
      area: "Varredura",
      texto: `${abordar.length} ${abordar.length === 1 ? "anúncio" : "anúncios"} no padrão para abordar`,
      detalhe: novos ? `${novos} ${novos === 1 ? "novo" : "novos"} na semana` : undefined,
      href: "/varredura",
      grave: false,
      perfis: ["comercial"],
    });
  const alertas = d.notas.filter((n) => n.motivo).length;
  if (alertas)
    add({
      id: "jetat",
      area: "Carteira",
      texto: `${alertas} ${alertas === 1 ? "anúncio requer" : "anúncios requerem"} atenção`,
      href: "/carteira?aba=atencao",
      grave: true,
      perfis: ["comercial", "marketing"],
    });

  /* Financeiro, rotina */
  const semSim = d.contasPagar.filter((c) => !c.pagoEm && c.tipo !== "receber" && !c.aprovada);
  if (semSim.length)
    add({
      id: "aprovar-contas",
      area: "Financeiro",
      texto: `${semSim.length} ${semSim.length === 1 ? "conta a pagar espera" : "contas a pagar esperam"} aprovação`,
      detalhe: brl(semSim.reduce((a, c) => a + c.valor, 0)),
      href: "/aprovacoes",
      grave: semSim.some((c) => c.vencimento < h),
      aprovar: true,
      qtd: semSim.length,
      perfis: ["socios", "administrativo", "locacao"],
    });
  for (const c of d.contasPagar.filter((c) => !c.pagoEm)) {
    const n = diasEntre(h, c.vencimento);
    const receber = c.tipo === "receber";
    if (n <= 5 && (receber || c.aprovada))
      add({
        id: `cp${c.id}`,
        area: "Financeiro",
        texto: `${receber ? "Receber" : "Pagar"} ${nomeConta(c)}: ${brl(c.valor)}`,
        detalhe: `vence ${prazo(c.vencimento)}`,
        href: "/financeiro",
        grave: n < 0,
        perfis: ["locacao", "socios", "administrativo"],
      });
  }
  // a Sarto pagou por alguém: lembra até ser descontado (ex.: matrícula do imóvel, do proprietário)
  for (const c of aDescontar(d.contasPagar)) {
    const de = DESCONTAR_DE.find((x) => x.id === c.descontar?.de)?.nome.toLowerCase() ?? "";
    add({
      id: `desc${c.id}`,
      area: "Financeiro",
      texto: `Descontar ${brl(c.baixa?.total ?? Math.abs(c.valor))} ${c.descontar?.nome ? `de ${c.descontar.nome}` : `do ${de}`}`,
      detalhe: `${nomeConta(c)} · ${de}${c.pagoEm ? `, paga ${prazo(c.pagoEm)}` : ", ainda não paga"}`,
      href: "/financeiro?f=descontar",
      grave: !!c.pagoEm && diasEntre(c.pagoEm, h) > 30,
      perfis: ["locacao", "socios", "administrativo"],
    });
  }
  for (const e of d.estoque.filter((e) => e.qtd < e.minimo))
    add({
      id: `est${e.id}`,
      area: "Estoque",
      texto: `Repor ${e.item.toLowerCase()}`,
      detalhe: `${e.qtd} de ${e.minimo} ${e.unidade}`,
      href: "/rotina",
      grave: false,
      perfis: ["locacao"],
    });
  const daReserva = [
    ...pendenciasDasReservas(d.empreendimentos ?? [], d.reservas ?? [], agora(), h),
    ...pendenciasDosContratos(d.empreendimentos ?? [], d.reservas ?? [], d.minutas, d.assinaturas ?? [], agora()),
  ];
  for (const x of daReserva)
    add({
      id: x.id,
      area: "Lançamentos",
      texto: x.texto,
      detalhe: x.detalhe,
      href: x.reserva ? `/lancamentos?r=${x.reserva}` : "/lancamentos",
      grave: x.grave,
      perfis: ["comercial", "socios"],
    });
  for (const a of d.aniversarios) {
    const n = faltaAniversario(a.dia, h);
    if (n === 0 && a.enviadoAno !== Number(h.slice(0, 4)))
      add({
        id: `ani${a.id}`,
        area: "Aniversário",
        texto: `Hoje é aniversário de ${a.nome}`,
        detalhe: a.tipo === "cliente" ? "Cliente" : "Equipe",
        href: "/rotina",
        grave: false,
        perfis: ["locacao", "comercial", "socios", "marketing"],
      });
  }
  return p.sort((a, b) => Number(b.grave) - Number(a.grave));
}

export const pendenciasDe = (perfil: Perfil, d: Dados, r: Regras) => pendencias(d, r).filter((x) => x.perfis.includes(perfil));

/** Indicadores dos gestores, só com o que existe no painel */
export function indicadores(d: Dados, comp = competencia(hoje())) {
  const doMes = (x?: string) => !!x && x.slice(0, 7) === comp;
  const porCanal = new Map<string, number>();
  for (const l of d.leads.filter((l) => doMes(l.criadoEm))) porCanal.set(l.canal || "Sem canal", (porCanal.get(l.canal || "Sem canal") ?? 0) + 1);
  const cob = d.cobrancas.filter((c) => c.comp === comp && !c.cancelada);
  const tot = (xs: typeof cob) => xs.reduce((a, c) => a + totalCobranca(c), 0);
  const lan = d.lancamentos.filter((l) => doMes(l.data));
  return {
    leads: d.leads.filter((l) => doMes(l.criadoEm)).length,
    porCanal: [...porCanal].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor),
    atendimentos: d.leads.filter((l) => l.status !== "novo" && l.status !== "perdido" && doMes(l.atualizadoEm)).length,
    vgv: d.vendas.filter((v) => doMes(v.criadaEm)).reduce((a, v) => a + v.valor, 0),
    vendas: d.vendas.filter((v) => doMes(v.criadaEm)).length,
    captacoes: d.captacoes.filter((c) => doMes(c.criadoEm)).length,
    captacoesVarredura: d.captacoes.filter((c) => doMes(c.criadoEm) && c.origem === "Varredura").length,
    posts: d.posts.filter((p) => p.status === "publicado" && doMes(p.data)).length,
    faturamentoLocacao: tot(cob),
    recebidoLocacao: tot(cob.filter((c) => c.pagoEm)),
    atrasados: d.cobrancas.filter((c) => situacao(c) === "atrasada"),
    repassesAbertos: d.repasses.filter((x) => x.status !== "pago").reduce((a, x) => a + x.liquido, 0),
    entradas: lan.filter((l) => l.valor > 0).reduce((a, l) => a + l.valor, 0),
    saidas: -lan.filter((l) => l.valor < 0).reduce((a, l) => a + l.valor, 0),
    aPagar: d.contasPagar.filter((c) => !c.pagoEm && c.tipo !== "receber").reduce((a, c) => a + c.valor, 0),
    custos: d.custos.filter((c) => c.comp === comp).reduce((a, c) => a + c.valor, 0),
  };
}
