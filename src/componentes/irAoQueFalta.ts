import { semAcento } from "@/lib/formato";

const limpo = (s: string | null | undefined) =>
  semAcento(s ?? "")
    .replace(/[^a-z0-9%]+/g, " ")
    .trim();
type Campo = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const ehCampo = (c: Element | null): c is Campo => c instanceof HTMLInputElement || c instanceof HTMLSelectElement || c instanceof HTMLTextAreaElement;
const vazio = (c: Campo) => !c.disabled && !c.value.trim();

/**
 * Leva ao que falta no formulário: o primeiro campo obrigatório vazio; sem nenhum, o campo com o nome do
 * que falta; por fim, o primeiro aviso de falta ou campo vazio. Espera a aba certa aparecer.
 * `perto` é o botão clicado: procura primeiro em volta dele.
 */
export function irAoQueFalta(nomes: string[] = [], perto?: Element | null) {
  const acha = (onde: Element): HTMLElement | null => {
    const campos = [...onde.querySelectorAll<HTMLElement>("label, textarea[aria-label]")].flatMap((x) => {
      const c = x instanceof HTMLLabelElement ? x.control : x;
      return ehCampo(c) ? [{ c, rotulo: limpo(x === c ? x.ariaLabel : x.textContent), obrigatorio: !!x.querySelector("[data-obrigatorio]") }] : [];
    });
    const obrigatorio = campos.find((x) => x.obrigatorio && vazio(x.c));
    if (obrigatorio) return obrigatorio.c;
    for (const nome of nomes.map(limpo)) {
      const doNome = campos.filter(({ rotulo }) => !!rotulo && (rotulo.startsWith(nome) || nome.startsWith(`${rotulo} `)));
      const alvo = doNome.find((x) => x.rotulo === nome && vazio(x.c)) ?? doNome.find((x) => vazio(x.c)) ?? doNome[0];
      if (alvo) return alvo.c;
    }
    const aviso = onde.querySelector<HTMLElement>("[data-falta]");
    // sem rótulo com esse nome, só dentro de um formulário dá para arriscar o primeiro campo vazio
    return aviso ?? (nomes.length && onde.tagName === "FORM" ? (campos.find((x) => vazio(x.c))?.c ?? null) : null);
  };
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const lugares = [perto?.closest("form"), perto?.closest("section"), perto?.closest("dialog"), document.querySelector("dialog[open]"), document.querySelector("main")];
      for (const onde of lugares) {
        const alvo = onde && acha(onde);
        if (!alvo) continue;
        if (ehCampo(alvo)) alvo.focus({ preventScroll: true });
        return alvo.scrollIntoView({ block: "center" });
      }
    }),
  );
}
