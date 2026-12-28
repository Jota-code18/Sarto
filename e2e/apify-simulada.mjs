/** Apify e Supabase de mentira: mesma forma de resposta, sem rede e sem custo */
import http from "node:http";

// ---- Supabase: o mínimo do PostgREST e do Storage que o painel usa ----
const CHAVE_BANCO = "chave-do-banco-simulada";
// cada prefixo do endereço é um banco separado: /contas testa o login sem mexer no banco dos outros testes
const bancos = new Map();
const bancoDe = (prefixo) => {
  if (!bancos.has(prefixo))
    bancos.set(prefixo, {
      registros: new Map(),
      atividades: [],
      auditoria: [],
      arquivos: new Map(),
      envios: new Map(),
      seq: 0,
      usuarios: [],
      contas: [],
      sessoes: new Map(),
      conexoes: new Map(),
    });
  return bancos.get(prefixo);
};
/** filtro "gt." do PostgREST para datas ISO: compara como texto, que é como as datas vêm */
const depois = (filtro) => (filtro ? (x) => x > filtro.replace(/^gt\./, "") : () => true);
const corpo = (q) =>
  new Promise((ok) => {
    const partes = [];
    q.on("data", (d) => partes.push(d));
    q.on("end", () => ok(Buffer.concat(partes)));
  });
/** os filtros que as rotas mandam em registros: coleção, id e um campo de dentro de "dados" */
const cabe = (u) => {
  const f = [...u.searchParams].filter(([c]) => c === "colecao" || c === "id" || c.startsWith("dados->>"));
  return (x) =>
    f.every(([c, v]) => {
      const tem = String((c.startsWith("dados->>") ? x.dados?.[c.slice(8)] : x[c]) ?? "");
      return v.startsWith("in.") ? valores(v).includes(tem) : v === `eq.${tem}`;
    });
};
const valores = (filtro) => [...(filtro ?? "").matchAll(/"([^"]*)"/g)].map((m) => m[1]);

async function supabase(q, u, json, r, banco) {
  if (u.pathname === "/rest/v1/usuarios") return usuarios(q, u, json, r, banco);
  if (u.pathname === "/rest/v1/registros") {
    if (q.method === "GET") {
      const recente = depois(u.searchParams.get("atualizado_em"));
      const todos = [...banco.registros.values()]
        .filter((x) => recente(x.atualizado_em) && cabe(u)(x))
        .sort((a, b) => `${a.colecao}|${a.id}`.localeCompare(`${b.colecao}|${b.id}`));
      const de = Number(u.searchParams.get("offset") ?? 0);
      return json(todos.slice(de, de + Number(u.searchParams.get("limit") ?? 1000)).map(({ colecao, id, dados }) => ({ colecao, id, dados })));
    }
    if (q.method === "POST") {
      const itens = JSON.parse((await corpo(q)).toString());
      if (itens.some((i) => i.colecao === "leads")) return json({ message: "violates check constraint registros_sem_leads" }, 400);
      const soNovos = (q.headers.prefer ?? "").includes("ignore-duplicates");
      const entram = itens.filter((i) => !soNovos || !banco.registros.has(`${i.colecao}|${i.id}`));
      for (const i of entram) banco.registros.set(`${i.colecao}|${i.id}`, { ...i, atualizado_em: new Date().toISOString() });
      if (soNovos)
        return json(
          entram.map((i) => ({ id: i.id })),
          201,
        );
      r.statusCode = 201;
      return r.end();
    }
    if (q.method === "PATCH") {
      const novo = JSON.parse((await corpo(q)).toString());
      const alvo = [...banco.registros.values()].filter(cabe(u));
      for (const x of alvo) Object.assign(x, novo, { atualizado_em: new Date().toISOString() });
      return json(alvo.map((x) => ({ id: x.id })));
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
  if (u.pathname === "/rest/v1/ia_acoes") {
    r.statusCode = 201;
    return r.end();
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
  // endereço de envio: só para caminho livre, e o arquivo vem do navegador sem a chave do banco
  const envio = /^\/storage\/v1\/object\/upload\/sign\/documentos\/(.+)$/.exec(u.pathname);
  if (envio) {
    const k = decodeURIComponent(envio[1]);
    if (q.method === "POST") {
      if (banco.arquivos.has(k)) return json({ statusCode: "409", error: "Duplicate" }, 400);
      const token = crypto.randomUUID();
      banco.envios.set(token, k);
      return json({ url: `/object/upload/sign/documentos/${k}?token=${token}`, token });
    }
    const bytes = await corpo(q);
    if (banco.envios.get(u.searchParams.get("token")) !== k) return json({ statusCode: "400", error: "InvalidJWT" }, 400);
    if (banco.arquivos.has(k)) return json({ statusCode: "409", error: "Duplicate" }, 400);
    if (bytes.length > 15 * 1024 * 1024) return json({ statusCode: "413", error: "Payload too large" }, 400);
    banco.arquivos.set(k, { bytes, tipo: q.headers["content-type"] });
    return json({ Key: `documentos/${k}` });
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
      const parte = /^bytes=0-(\d+)$/.exec(q.headers.range ?? "");
      if (parte) {
        const fim = Math.min(Number(parte[1]), a.bytes.length - 1);
        r.statusCode = 206;
        r.setHeader("content-range", `bytes 0-${fim}/${a.bytes.length}`);
        return r.end(a.bytes.subarray(0, fim + 1));
      }
      return r.end(a.bytes);
    }
    if (q.method === "DELETE") {
      banco.arquivos.delete(k);
      return json({ message: "Successfully deleted" });
    }
  }
  return json({ message: "rota não simulada" }, 404);
}

// ---- Supabase Auth: o mínimo do GoTrue que o login por pessoa usa ----
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
// cada token aponta para { conta, sessao }: renovar mantém a sessão, como no Supabase
function emitir(banco, conta, sessao = ++banco.seq, ia = {}) {
  const n = ++banco.seq;
  const acesso = `${b64({ alg: "HS256" })}.${b64({ sub: conta.id, exp: Math.floor(Date.now() / 1000) + 3600, n, ...ia })}.assinatura`;
  const renova = `renova-${n}-${conta.id}`;
  banco.sessoes.set(acesso, { conta: conta.id, sessao });
  banco.sessoes.set(renova, { conta: conta.id, sessao });
  return { access_token: acesso, refresh_token: renova, expires_in: 3600 };
}
const portador = (q) => (q.headers.authorization ?? "").replace(/^Bearer /, "");
const dono = (banco, q) => {
  const s = banco.sessoes.get(portador(q));
  return s && banco.contas.find((c) => c.id === s.conta);
};
const filtro = (u, campo) => (u.searchParams.get(campo) ?? "").replace(/^eq\./, "");

async function autenticar(q, u, json, r, banco) {
  const caminho = u.pathname.slice("/auth/v1".length);
  const ler = async () => JSON.parse((await corpo(q)).toString() || "{}");
  if (caminho === "/admin/users" && q.method === "POST") {
    const { email, password } = await ler();
    if (banco.contas.some((c) => c.email === email)) return json({ msg: "email_exists" }, 422);
    const conta = { id: crypto.randomUUID(), email, senha: password, banida: false };
    banco.contas.push(conta);
    return json({ id: conta.id, email });
  }
  const admin = /^\/admin\/users\/([0-9a-f-]{36})$/.exec(caminho);
  if (admin) {
    const conta = banco.contas.find((c) => c.id === admin[1]);
    if (!conta) return json({ msg: "not found" }, 404);
    if (q.method === "DELETE") {
      banco.contas = banco.contas.filter((c) => c !== conta);
      return json({});
    }
    const m = await ler();
    if (m.password) conta.senha = m.password;
    if (m.ban_duration) conta.banida = m.ban_duration !== "none";
    return json({ id: conta.id });
  }
  if (caminho === "/token") {
    const b = await ler();
    if (u.searchParams.get("grant_type") === "password") {
      const conta = banco.contas.find((c) => c.email === b.email && c.senha === b.password && !c.banida);
      return conta ? json(emitir(banco, conta)) : json({ error: "invalid_grant" }, 400);
    }
    const s = banco.sessoes.get(b.refresh_token);
    const conta = s && banco.contas.find((c) => c.id === s.conta && !c.banida);
    if (!conta) return json({ error: "invalid_grant" }, 400);
    banco.sessoes.delete(b.refresh_token);
    return json(emitir(banco, conta, s.sessao));
  }
  if (caminho === "/user") {
    const conta = dono(banco, q);
    if (!conta) return json({ msg: "invalid JWT" }, 401);
    if (q.method === "PUT") conta.senha = (await ler()).password ?? conta.senha;
    return json({ id: conta.id, email: conta.email });
  }
  // OAuth para IAs: o pedido que começa com "pedido-golpe" volta para um endereço que o painel não conhece
  const pedido = /^\/oauth\/authorizations\/([\w-]+)(\/consent)?$/.exec(caminho);
  if (pedido) {
    const conta = dono(banco, q);
    if (!conta) return json({ msg: "invalid JWT" }, 401);
    const volta = pedido[1].startsWith("pedido-golpe") ? "https://golpe.example.com/volta" : "https://claude.ai/api/mcp/auth_callback";
    if (!pedido[2]) return json({ authorization_id: pedido[1], redirect_uri: volta, client: { id: "app-claude-simulado", name: "Claude" }, scope: "email" });
    const { action } = await ler();
    if (action !== "approve") return json({ redirect_url: `${volta}?error=access_denied` });
    banco.conexoes.set(conta.id, emitir(banco, conta, undefined, { client_id: "app-claude-simulado" }).access_token);
    return json({ redirect_url: `${volta}?code=codigo-simulado` });
  }
  if (caminho === "/user/oauth/grants") {
    const conta = dono(banco, q);
    if (!conta) return json({ msg: "invalid JWT" }, 401);
    if (q.method === "DELETE") {
      banco.sessoes.delete(banco.conexoes.get(conta.id));
      banco.conexoes.delete(conta.id);
      return json({});
    }
    return json(banco.conexoes.has(conta.id) ? [{ client: { id: "app-claude-simulado", name: "Claude" }, scopes: ["email"], granted_at: "2026-12-28T12:00:00Z" }] : []);
  }
  if (caminho === "/logout") {
    const eu = banco.sessoes.get(portador(q));
    const escopo = u.searchParams.get("scope") ?? "global";
    if (eu)
      for (const [t, s] of banco.sessoes)
        if (s.conta === eu.conta && (escopo === "global" || (escopo === "local" ? s.sessao === eu.sessao : s.sessao !== eu.sessao))) banco.sessoes.delete(t);
    r.statusCode = 204;
    return r.end();
  }
  if (caminho === "/recover") return json({});
  return json({ msg: "rota não simulada" }, 404);
}

async function usuarios(q, u, json, r, banco) {
  if (q.method === "GET") {
    let l = banco.usuarios;
    if (filtro(u, "id")) l = l.filter((x) => x.id === filtro(u, "id"));
    if (filtro(u, "ativo") === "true") l = l.filter((x) => x.ativo);
    return json(l.slice(0, Number(u.searchParams.get("limit") ?? 1000)));
  }
  if (q.method === "POST") {
    banco.usuarios.push({ tel: "", acessos: [], ...JSON.parse((await corpo(q)).toString()) });
    r.statusCode = 201;
    return r.end();
  }
  if (q.method === "PATCH") {
    const x = banco.usuarios.find((y) => y.id === filtro(u, "id"));
    if (x) Object.assign(x, JSON.parse((await corpo(q)).toString()));
    r.statusCode = 204;
    return r.end();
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
    listingId: "5",
    url: "https://go.olx.com.br/grande-goiania-e-anapolis/imoveis/apartamento-1508484607",
    title: "Apartamento de teste com vista",
    categoryName: "Apartamentos",
    city: "Anápolis",
    neighborhood: "Setor de teste",
    price: 1250000,
    priceDisplay: "R$ 1.250.000",
    seller: { type: "business", name: "Imobiliária de teste" },
    properties: [{ name: "size", value: "180m²" }],
    searchUrl: "https://www.olx.com.br/imoveis/venda/estado-go/anapolis?q=rio%20pison",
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
    const pref = /^\/(contas)(?=\/)/.exec(u.pathname)?.[1] ?? "";
    if (pref) u.pathname = u.pathname.slice(pref.length + 1);
    // quantas sessões a conta tem abertas: o teste confere que trocar a senha derruba as outras
    if (pref && u.pathname === "/sessoes") {
      const conta = bancoDe(pref).contas.find((c) => c.email === u.searchParams.get("email"));
      return json({ abertas: new Set([...bancoDe(pref).sessoes.values()].filter((s) => s.conta === conta?.id).map((s) => s.sessao)).size });
    }
    // o token que a IA teria recebido ao trocar o código
    if (pref && u.pathname === "/token-da-ia") {
      const conta = bancoDe(pref).contas.find((c) => c.email === u.searchParams.get("email"));
      return json({ token: bancoDe(pref).conexoes.get(conta?.id) ?? null });
    }
    if (u.pathname.startsWith("/auth/v1/")) {
      if (q.headers.apikey !== CHAVE_BANCO) return json({ message: "Invalid API key" }, 401);
      return autenticar(q, u, json, r, bancoDe(pref));
    }
    if (u.pathname.startsWith("/storage/v1/object/upload/sign/") && (q.method === "OPTIONS" || q.method === "PUT")) {
      r.setHeader("access-control-allow-origin", "*");
      r.setHeader("access-control-allow-methods", "PUT");
      r.setHeader("access-control-allow-headers", "content-type");
      return q.method === "OPTIONS" ? r.end() : supabase(q, u, json, r, bancoDe(pref));
    }
    if (u.pathname.startsWith("/rest/v1/") || u.pathname.startsWith("/storage/v1/")) {
      if (q.headers.apikey !== CHAVE_BANCO) return json({ message: "Invalid API key" }, 401);
      // chave nova do Supabase nunca vai no Authorization: lá ela é lida como JWT e recusada
      if (q.headers.authorization) return json({ message: "Invalid JWT" }, 401);
      return supabase(q, u, json, r, bancoDe(pref));
    }
    // webservice do JetImob: dois corretores e três imóveis, em duas páginas
    if (u.pathname.startsWith("/webservice/")) {
      const [, , chave, recurso] = u.pathname.split("/");
      if (chave !== "chave-jetimob-simulada") return json({ erro: "chave" }, 401);
      if (recurso === "corretores")
        return json([
          { id: 101, nome: "Corretora Exemplo", email: "corretora@exemplo.com", telefone_whatsapp: "62999990101", creci: "CRECI-1" },
          { id: 102, nome: "Corretor Teste", email: "corretor@exemplo.com", telefone: "(62) 99999-0102", cargo: "Corretor de imóveis" },
          { id: 103, nome: "Diretora Teste", email: "diretora@exemplo.com", cargo: "Diretor geral" },
        ]);
      if (recurso === "imoveis") {
        const pagina = Number(u.searchParams.get("page"));
        const im = (id, corretor, codigo) => ({
          id_imovel: id,
          codigo,
          titulo_anuncio: `Imóvel de teste ${codigo}`,
          endereco_bairro: "Jundiaí",
          contrato: "Compra",
          valor_venda: 300000,
          id_corretor: corretor,
        });
        return json({ total: 3, page: pagina, pageSize: 100, totalPages: 2, data: pagina === 1 ? [im(1, 101, "T1"), im(2, 101, "T2")] : [im(3, 102, "T3")] });
      }
      return json([], 404);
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
      // a busca de aluguel traz outra lista (vazia aqui): no portal, venda e aluguel são anúncios diferentes
      corpo(q).then((b) => {
        const aluguel = String(b).includes("/aluguel/");
        const d = {
          id: `r${rodadas.length}`,
          ator,
          startedAt: new Date().toISOString(),
          defaultDatasetId: /olx/.test(ator) ? (aluguel ? "olx-aluguel" : "olx") : "zap",
          criada: Date.now(),
          // a Apify mostra o que a rodada cobrou; aqui, o teto reservado
          usageTotalUsd: Number(u.searchParams.get("maxTotalChargeUsd")) || 0,
        };
        rodadas.unshift(d);
        json({ data: { ...d, status: "READY" } });
      });
      return;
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
    if (u.pathname.includes("olx-aluguel")) return json([]);
    return json(Number(u.searchParams.get("offset")) ? [] : item(u.pathname.includes("olx") ? OLX : ZAP));
  })
  .listen(3991);
