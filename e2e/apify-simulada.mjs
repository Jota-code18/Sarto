/** Apify e Supabase de mentira: mesma forma de resposta, sem rede e sem custo */
import http from "node:http";

// ---- Supabase: o mínimo do PostgREST e do Storage que o painel usa ----
const CHAVE_BANCO = "chave-do-banco-simulada";
const banco = { registros: new Map(), atividades: [], auditoria: [], arquivos: new Map(), seq: 0 };
/** filtro "gt." do PostgREST para datas ISO: compara como texto, que é como as datas vêm */
const depois = (filtro) => (filtro ? (x) => x > filtro.replace(/^gt\./, "") : () => true);
const corpo = (q) =>
  new Promise((ok) => {
    const partes = [];
    q.on("data", (d) => partes.push(d));
    q.on("end", () => ok(Buffer.concat(partes)));
  });
const valores = (filtro) => [...(filtro ?? "").matchAll(/"([^"]*)"/g)].map((m) => m[1]);

async function supabase(q, u, json, r) {
  if (u.pathname === "/rest/v1/registros") {
    if (q.method === "GET") {
      const recente = depois(u.searchParams.get("atualizado_em"));
      const todos = [...banco.registros.values()].filter((x) => recente(x.atualizado_em)).sort((a, b) => `${a.colecao}|${a.id}`.localeCompare(`${b.colecao}|${b.id}`));
      const de = Number(u.searchParams.get("offset") ?? 0);
      return json(todos.slice(de, de + Number(u.searchParams.get("limit") ?? 1000)).map(({ colecao, id, dados }) => ({ colecao, id, dados })));
    }
    if (q.method === "POST") {
      const itens = JSON.parse((await corpo(q)).toString());
      if (itens.some((i) => i.colecao === "leads")) return json({ message: "violates check constraint registros_sem_leads" }, 400);
      for (const i of itens) banco.registros.set(`${i.colecao}|${i.id}`, { ...i, atualizado_em: new Date().toISOString() });
      r.statusCode = 201;
      return r.end();
    }
    if (q.method === "DELETE") {
      const colecao = (u.searchParams.get("colecao") ?? "").replace(/^eq\./, "");
      for (const id of valores(u.searchParams.get("id")))
        if (banco.registros.delete(`${colecao}|${id}`)) banco.auditoria.push({ em: new Date().toISOString(), colecao, registro: id, acao: "delete" });
      r.statusCode = 204;
      return r.end();
    }
  }
  if (u.pathname === "/rest/v1/auditoria" && q.method === "GET") {
    const recente = depois(u.searchParams.get("em"));
    return json(banco.auditoria.filter((a) => a.acao === "delete" && recente(a.em)).map(({ colecao, registro }) => ({ colecao, registro })));
  }
  if (u.pathname === "/rest/v1/atividades") {
    const recente = depois(u.searchParams.get("em"));
    if (q.method === "GET")
      return json(
        [...banco.atividades]
          .filter((a) => recente(a.em))
          .reverse()
          .slice(0, Number(u.searchParams.get("limit") ?? 400)),
      );
    if (q.method === "POST") {
      for (const a of JSON.parse((await corpo(q)).toString())) banco.atividades.push({ id: ++banco.seq, em: new Date().toISOString(), origem: "painel", ...a });
      r.statusCode = 201;
      return r.end();
    }
  }
  const arq = /^\/storage\/v1\/object\/(authenticated\/)?documentos\/(.+)$/.exec(u.pathname);
  if (arq) {
    const k = decodeURIComponent(arq[2]);
    if (q.method === "POST") {
      banco.arquivos.set(k, { bytes: await corpo(q), tipo: q.headers["content-type"] });
      return json({ Key: `documentos/${k}` });
    }
    if (q.method === "GET") {
      const a = banco.arquivos.get(k);
      if (!a) return json({ statusCode: "404", error: "not_found" }, 400);
      r.setHeader("content-type", a.tipo);
      return r.end(a.bytes);
    }
    if (q.method === "DELETE") {
      banco.arquivos.delete(k);
      return json({ message: "Successfully deleted" });
    }
  }
  return json({ message: "rota não simulada" }, 404);
}

let rodadas = [];
let anotado = {};
const registros = {};
const PRONTA_EM = 600;
const item = (o) => JSON.parse(JSON.stringify(o));
const OLX = [
  {
    listingId: "1",
    url: "https://go.olx.com.br/grande-goiania-e-anapolis/imoveis/sobrado-1508484603",
    title: "Sobrado de teste no Anavile",
    description: "Falar com o dono 62 9 9999-0000",
    categoryName: "Casas",
    city: "Anápolis",
    neighborhood: "Setor de teste",
    price: 1733000,
    priceDisplay: "R$ 1.733.000",
    seller: { type: "private", name: "Dono de teste", id: "9", phoneAvailable: true },
    isBusiness: false,
    postedAt: "2026-11-20T10:00:00+00:00",
    properties: [
      { name: "real_estate_type", value: "Venda - casa em rua pública" },
      { name: "size", value: "377m²" },
      { name: "rooms", value: "4" },
    ],
  },
  {
    listingId: "4",
    url: "https://go.olx.com.br/grande-goiania-e-anapolis/imoveis/casa-1508484606",
    title: "Casa de teste no Belas Artes",
    categoryName: "Casas",
    city: "Anápolis",
    price: 2100000,
    priceDisplay: "R$ 2.100.000",
    seller: { type: "private", name: "Dono de teste", id: "9" },
    properties: [{ name: "size", value: "300m²" }],
  },
  {
    listingId: "3",
    url: "https://go.olx.com.br/grande-goiania-e-anapolis/terrenos/lote-1508484605",
    title: "Lote no Alphavile, só o ágio",
    categoryName: "Terrenos, sítios e fazendas",
    city: "Anápolis",
    price: 40000,
    priceDisplay: "R$ 40.000",
    seller: { type: "business" },
    properties: [{ name: "size", value: "450m²" }],
  },
  {
    listingId: "2",
    url: "https://go.olx.com.br/goiania/imoveis/casa-1508484604",
    title: "Casa de teste em Goiânia",
    categoryName: "Casas",
    city: "Goiânia",
    price: 1500000,
    priceDisplay: "R$",
    seller: { type: "private" },
    properties: [],
  },
];
const ZAP = [
  {
    identity: { external_id: "T1" },
    source_context: { url: "https://www.zapimoveis.com.br/imovel/casa-teste-id-2891363600/" },
    content: { title: "Casa de teste em condomínio", description: "No Grand Trianom. Texto que não pode sair do servidor" },
    pricing: { amount: 2200000 },
    location: { neighborhood: "Jundiaí", city: "Anápolis" },
    attributes: { area: { usable_area: 200 }, rooms: { bedrooms: 3 }, unit_types: ["HOME"] },
    entities: { seller: { name: "Imobiliária de teste", license_number: "1" } },
    contact: { phones: ["6233000000"] },
  },
];

http
  .createServer((q, r) => {
    const u = new URL(q.url, "http://x");
    const json = (o, s = 200) => {
      r.statusCode = s;
      r.setHeader("content-type", "application/json");
      r.end(JSON.stringify(o));
    };
    if (u.pathname === "/") return json({ ok: true });
    if (u.pathname.startsWith("/rest/v1/") || u.pathname.startsWith("/storage/v1/")) {
      if (q.headers.apikey !== CHAVE_BANCO) return json({ message: "Invalid API key" }, 401);
      // chave nova do Supabase nunca vai no Authorization: lá ela é lida como JWT e recusada
      if (q.headers.authorization) return json({ message: "Invalid JWT" }, 401);
      return supabase(q, u, json, r);
    }
    if (u.pathname === "/zerar") {
      rodadas = [];
      anotado = {};
      return json({});
    }
    if (q.headers.authorization !== "Bearer simulado") return json({}, 401);
    if (u.pathname === "/key-value-stores" && q.method === "POST") return json({ data: { id: "loja" } });
    if (u.pathname.startsWith("/key-value-stores/loja/records/") && u.pathname !== "/key-value-stores/loja/records/buscas") {
      const chave = u.pathname.split("/").pop();
      if (q.method === "PUT") {
        let b = "";
        q.on("data", (d) => (b += d));
        q.on("end", () => {
          registros[chave] = JSON.parse(b);
          json({});
        });
        return;
      }
      return registros[chave] ? json(registros[chave]) : json({}, 404);
    }
    if (u.pathname === "/key-value-stores/loja/records/buscas") {
      if (q.method === "PUT") {
        let b = "";
        q.on("data", (d) => (b += d));
        q.on("end", () => {
          anotado = JSON.parse(b);
          json({});
        });
        return;
      }
      return json(anotado);
    }
    const ator = u.pathname.split("/")[2];
    if (q.method === "POST") {
      const d = { id: `r${rodadas.length}`, ator, startedAt: new Date().toISOString(), defaultDatasetId: /olx/.test(ator) ? "olx" : "zap", criada: Date.now() };
      rodadas.unshift(d);
      return json({ data: { ...d, status: "READY" } });
    }
    if (u.pathname.startsWith("/acts/"))
      return json({
        data: {
          items: rodadas
            .filter((x) => x.ator === ator)
            .map((x) => ({ ...x, status: Date.now() - x.criada < PRONTA_EM ? "RUNNING" : /zap/.test(x.ator) ? "TIMED-OUT" : "SUCCEEDED" })),
        },
      });
    if (u.pathname === "/users/me/limits") return json({ data: { current: { monthlyUsageUsd: rodadas.length * 0.1 } } });
    return json(Number(u.searchParams.get("offset")) ? [] : item(u.pathname.includes("olx") ? OLX : ZAP));
  })
  .listen(3991);
