/** Contratos de arquitetura: quem pode importar quem. Ver AGENTS.md */
const proibido = (name, comment, from, to) => ({ name, comment, severity: "error", from, to });
export default {
  forbidden: [
    proibido("sem-ciclo", "Dependência circular", {}, { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } }),
    proibido("regra-sem-tela", "src/lib não conhece tela", { path: "^src/lib" }, { path: "^src/(app|componentes)" }),
    proibido("regra-sem-react", "Regra de negócio não usa React nem Next", { path: "^src/lib" }, { path: "^node_modules/(react|react-dom|next)/" }),
    proibido("peca-sem-tela", "Componente não importa tela", { path: "^src/componentes" }, { path: "^src/app" }),
    proibido("tela-isolada", "Uma tela não importa outra", { path: "^src/app/[(]painel[)]/(.+)/page" }, { path: "^src/app/[(]painel[)]/", pathNot: "^src/app/[(]painel[)]/$1/" }),
    proibido(
      "segredo-so-no-servidor",
      "Só rota de servidor fala com a Apify",
      { path: "^src", pathNot: "^src/(app/api|lib/apify|.*[.]test[.]ts$)" },
      { path: "^src/lib/apify[.]ts$" },
    ),
    proibido(
      "clicksign-so-no-servidor",
      "Só rota de servidor fala com o ClickSign (a chave fica na Vercel)",
      { path: "^src", pathNot: "^src/(app/api|lib/clicksign|.*[.]test[.]ts$)" },
      { path: "^src/lib/clicksign[.]ts$" },
    ),
    proibido(
      "clickup-so-no-servidor",
      "Só rota de servidor fala com o ClickUp (a chave fica na Vercel)",
      { path: "^src", pathNot: "^src/(app/api|lib/clickup[.]ts|.*[.]test[.]ts$)" },
      { path: "^src/lib/clickup[.]ts$" },
    ),
    proibido(
      "nfse-so-no-servidor",
      "Só rota de servidor assina e envia a nota fiscal (o certificado fica na Vercel)",
      // o Sicoob entra com o mesmo certificado
      { path: "^src", pathNot: "^src/(app/api|lib/(nfseNacional|sicoob)[.]ts|.*[.]test[.]ts$)" },
      { path: "^src/lib/nfseNacional[.]ts$" },
    ),
    proibido(
      "banco-so-no-servidor",
      "Só rota de servidor fala com o banco da Sarto",
      { path: "^src", pathNot: "^src/(app/api|lib/(banco|correio[.]ts)|.*[.]test[.]ts$)" },
      { path: "^src/lib/banco[.]ts$" },
    ),
    proibido(
      "cobranca-so-no-servidor",
      "Só rota de servidor emite boleto, manda e-mail e assina a confirmação de senha (as chaves ficam na Vercel)",
      { path: "^src", pathNot: "^src/(app/api|.*[.]test[.]ts$)" },
      { path: "^src/lib/(sicoob|correio|confirmacao)[.]ts$" },
    ),
    proibido("rota-sem-loja", "Rota de servidor não usa o armazenamento do navegador", { path: "^src/app/api" }, { path: "^src/lib/store" }),
  ],
  options: { doNotFollow: { path: "node_modules" }, tsPreCompilationDeps: true, tsConfig: { fileName: "tsconfig.json" } },
};
