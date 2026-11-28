// An AI provider's logo (the command menu's Ask, Settings → Providers):
// LobeHub's icons (MIT, `@lobehub/icons-static-svg`), inlined so the
// one-colour ones take the text colour. Known by the built-in provider's id
// or by the site its chat address opens; any other provider gets the first
// letter of its name on a tile.
import openai from "@lobehub/icons-static-svg/icons/openai.svg?raw";
import claude from "@lobehub/icons-static-svg/icons/claude-color.svg?raw";
import gemini from "@lobehub/icons-static-svg/icons/gemini-color.svg?raw";
import perplexity from "@lobehub/icons-static-svg/icons/perplexity-color.svg?raw";
import grok from "@lobehub/icons-static-svg/icons/grok.svg?raw";
import mistral from "@lobehub/icons-static-svg/icons/mistral-color.svg?raw";
import { hostOf, type AiProvider } from "./bridge";

const LOGOS: [id: string, host: RegExp, svg: string][] = [
  ["chatgpt", /(^|\.)(chatgpt\.com|openai\.com)$/, openai],
  ["claude", /(^|\.)claude\.ai$/, claude],
  ["gemini", /(^|\.)gemini\.google\.com$/, gemini],
  ["perplexity", /(^|\.)perplexity\.ai$/, perplexity],
  ["grok", /(^|\.)(grok\.com|x\.ai)$/, grok],
  ["mistral", /(^|\.)mistral\.ai$/, mistral],
];

/** The provider's logo as SVG markup, or null for one Magnetite does not know. */
export function logoOf(p: Pick<AiProvider, "id" | "template">): string | null {
  const host = hostOf(p.template.replace("%s", ""));
  return LOGOS.find(([id, re]) => id === p.id || re.test(host))?.[2] ?? null;
}

export function ProviderLogo({ provider, size = 16 }: { provider: Pick<AiProvider, "id" | "name" | "template">; size?: number }) {
  const svg = logoOf(provider);
  if (!svg) {
    return <span className="provider-logo" data-letter style={{ width: size, height: size, fontSize: size * 0.6 }} aria-hidden>{provider.name[0]?.toUpperCase() ?? "?"}</span>;
  }
  // Markup from a pinned package, read at build time: no page input in it.
  return <span className="provider-logo" style={{ width: size, height: size }} aria-hidden dangerouslySetInnerHTML={{ __html: svg }} />;
}
