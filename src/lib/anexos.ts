import type { Anexo, Arquivo } from "./tipos";

/**
 * Um item aceita vários arquivos. O primeiro fica no próprio anexo (os anexos antigos são assim) e
 * os outros vão em mais; quem só pergunta se o item tem anexo continua funcionando.
 */
export function arquivosDe(a?: Anexo): Arquivo[] {
  if (!a) return [];
  const { mais, obs: _obs, ...primeiro } = a;
  return [primeiro, ...(mais ?? [])];
}

/** Junta a lista de volta num anexo; lista vazia é anexo nenhum (a observação vai junto) */
export function juntarArquivos(lista: Arquivo[], obs?: string): Anexo | undefined {
  if (!lista.length) return undefined;
  const [primeiro, ...mais] = lista;
  const texto = obs?.trim();
  return { ...primeiro, ...(mais.length ? { mais } : {}), ...(texto ? { obs: texto } : {}) };
}
