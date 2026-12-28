import { type NextRequest, NextResponse } from "next/server";
import { COOKIE, passeVale } from "@/lib/acesso";
import { AUTORIZACAO } from "@/lib/autorizacaoIa";
import { politica } from "@/lib/protecao";
import { COOKIE_ACESSO, COOKIE_RENOVA, COOKIE_RENOVA_IDADE, expiraEm, loginLigado, opcoesCookie, origemDeEnvio, renovar, type Tokens } from "@/lib/sessao";

/**
 * Abrem sem login: a entrada, o "esqueci minha senha" e o envio de erros. A chamada semanal e a diária da
 * Vercel, o robô do Canal Pro e os avisos do ClickSign e do provedor de e-mail conferem o próprio segredo.
 * A porta das IAs (/api/mcp) confere o token de cada pessoa, e o endereço .well-known só diz onde pegar um.
 */
const LIVRES =
  /^\/(entrar|esqueci|nova-senha|api\/conta\/nova-senha|api\/agendada|api\/rotina|api\/canalpro|api\/clicksign\/webhook|api\/emails\/webhook|api\/mcp|\.well-known\/oauth-protected-resource|monitor)(\/|$)/;

function barrar(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/api/")) return Response.json({ erro: "Entre de novo no painel" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/entrar";
  // quem veio autorizar uma IA volta para lá depois de entrar
  const pedido = req.nextUrl.pathname === "/autorizar" ? req.nextUrl.searchParams.get("authorization_id") : null;
  url.search = pedido && AUTORIZACAO.test(pedido) ? `?autorizar=${pedido}` : "";
  return NextResponse.redirect(url);
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const headers = new Headers(req.headers);
  let novos: Tokens | null = null;

  if (!LIVRES.test(pathname)) {
    if (await loginLigado()) {
      // login por pessoa: token curto válido, ou renova com o de renovação
      const acesso = req.cookies.get(COOKIE_ACESSO)?.value ?? "";
      if (expiraEm(acesso) < Date.now() + 30_000) {
        novos = await renovar(req.cookies.get(COOKIE_RENOVA)?.value ?? "");
        if (!novos) return barrar(req);
        // a rota desta mesma requisição já recebe o token novo
        const resto = (req.headers.get("cookie") ?? "").replace(new RegExp(`(^|;\\s*)${COOKIE_ACESSO}=[^;]*`), "");
        headers.set("cookie", `${resto ? `${resto}; ` : ""}${COOKIE_ACESSO}=${novos.acesso}`);
      }
    } else {
      // sem contas cadastradas: a senha única, se houver, como antes
      const senha = process.env.PAINEL_SENHA;
      if (senha && !(await passeVale(senha, req.cookies.get(COOKIE)?.value ?? ""))) return barrar(req);
    }
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = politica(nonce, process.env.NODE_ENV === "development", origemDeEnvio());
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const r = NextResponse.next({ request: { headers } });
  r.headers.set("Content-Security-Policy", csp);
  if (novos) {
    r.cookies.set(COOKIE_ACESSO, novos.acesso, opcoesCookie(COOKIE_RENOVA_IDADE));
    r.cookies.set(COOKIE_RENOVA, novos.renova, opcoesCookie(COOKIE_RENOVA_IDADE));
  }
  return r;
}

// tudo passa por aqui, menos a marca e os arquivos do Next
export const config = { matcher: ["/((?!_next/static|_next/image|icon.svg|marca/).*)"] };
