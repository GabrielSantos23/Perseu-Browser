// Settings → Providers: the AI providers Ask opens the chat of, and which
// one is preferred. Each opens its own chat page with the question typed in
// (`%s` in the address); the browser talks to no model itself. The
// providers that ship with the browser come back if a save loses them
// (`Assistant::sanitised` in crates/app/src/state/settings.rs).
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Close } from "../Icons";
import { ProviderLogo, logoOf } from "../ProviderLogo";
import { Group } from "./fields";
import { t } from "../i18n";
import type { AiProvider, Assistant, Settings } from "../bridge";
import type { SettingsPatch } from "./types";

/** The ids of the providers a new installation starts with: theirs is no remove button, and a save that loses them brings them back. */
const BUILTIN_IDS = new Set(["chatgpt", "claude", "gemini", "perplexity", "grok", "mistral"]);

/** The most providers kept (`MAX_AI_PROVIDERS` in the app). */
const MAX_PROVIDERS = 12;

/** A colour of the letter tile, steady for the provider's id. */
const AVATAR_COLOURS = ["#d7a665", "#8fb7d7", "#a9d78f", "#d78fb7", "#b78fd7", "#d7c58f", "#8fd7c5", "#d78f8f"];
const avatarColour = (id: string) => AVATAR_COLOURS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR_COLOURS.length]!;

/** Whether the address can be asked with: https, with `%s` for the question (`usable_search` in the app). */
const usableTemplate = (template: string) => template.trim().startsWith("https://") && template.includes("%s");

export function ProvidersSection({ settings, update }: { settings: Settings; update: (patch: SettingsPatch) => void }) {
  const saved = settings.assistant.providers;
  const [rows, setRows] = useState(saved);
  const [open, setOpen] = useState<string | null>(null);
  // What this editor knows to be saved. Saved providers that differ were
  // changed elsewhere: they replace the rows, drafts included.
  const known = useRef(JSON.stringify(saved));
  useEffect(() => {
    const now = JSON.stringify(saved);
    if (now === known.current) return;
    known.current = now;
    setRows(saved);
  }, [saved]);
  const commit = (next: AiProvider[]) => {
    const valid = next
      .filter((p) => p.name.trim() && usableTemplate(p.template))
      .map((p) => ({ ...p, name: p.name.trim(), model: p.model?.trim() || null, template: p.template.trim() }));
    if (JSON.stringify(valid) === JSON.stringify(saved)) return;
    known.current = JSON.stringify(valid);
    update({ assistant: { ...settings.assistant, providers: valid } });
  };
  const change = (i: number, patch: Partial<AiProvider>) => setRows((list) => list.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const saveAssistant = (part: Partial<Assistant>) => update({ assistant: { ...settings.assistant, ...part } });
  const preferred = settings.assistant.preferred;
  return (
    <Group title={t("settings.providers.preferred")} hint={t("settings.providers.preferred_hint")}>
      <div className="provider-list">
        {rows.map((p, i) => {
          const bad = p.template.trim() ? !usableTemplate(p.template) : false;
          return (
            <div key={p.id} className="provider-row" data-search-row data-preferred={p.id === preferred || undefined}>
              {logoOf(p) ? <span className="provider-avatar" data-logo><ProviderLogo provider={p} size={20} /></span> : <span className="provider-avatar" style={{ background: `${avatarColour(p.id)}22`, color: avatarColour(p.id) }}>{p.name[0]?.toUpperCase() ?? "?"}</span>}
              <span className="min-w-0 flex-1" data-search-name>
                <span className="provider-name">
                  {p.name}
                  {p.id === preferred && <span className="provider-tag">{t("settings.providers.is_preferred")}</span>}
                </span>
                <span className="provider-model">{p.model ?? ""}</span>
              </span>
              <span className="flex flex-none items-center gap-1">
                {p.id !== preferred && p.id && <button className="btn sm" onClick={() => p.id && saveAssistant({ preferred: p.id })}>{t("settings.providers.make_preferred")}</button>}
                <button className="ib" aria-expanded={open === p.id} aria-label={p.name} onClick={() => setOpen((o) => (o === p.id ? null : p.id))}>
                  <ChevronDown width={14} height={14} />
                </button>
              </span>
              {open === p.id && (
                <div className="provider-details">
                  <label className="set-row" data-search-row>
                    <span className="min-w-0 flex-1" data-search-name><span className="set-label">{t("settings.providers.name")}</span></span>
                    <input className="field" style={{ width: 180 }} value={p.name} onChange={(e) => change(i, { name: e.target.value })} onBlur={() => commit(rows)} aria-label={t("settings.providers.name")} spellCheck={false} />
                  </label>
                  <label className="set-row" data-search-row>
                    <span className="min-w-0 flex-1" data-search-name>
                      <span className="set-label">{t("settings.providers.model")}</span>
                      <span className="set-hint">{t("settings.providers.model_hint")}</span>
                    </span>
                    <input className="field" style={{ width: 180 }} value={p.model ?? ""} onChange={(e) => change(i, { model: e.target.value })} onBlur={() => commit(rows)} aria-label={t("settings.providers.model")} spellCheck={false} />
                  </label>
                  <label className="set-row" data-search-row>
                    <span className="min-w-0 flex-1" data-search-name>
                      <span className="set-label">{t("settings.providers.template")}</span>
                      <span className="set-hint">{t("settings.providers.template_hint")}</span>
                    </span>
                    <input className="field mono" style={{ width: 280 }} value={p.template} aria-invalid={bad || undefined} onChange={(e) => change(i, { template: e.target.value })} onBlur={() => commit(rows)} aria-label={t("settings.providers.template")} spellCheck={false} />
                  </label>
                  {bad && <p className="set-hint" style={{ color: "var(--danger)" }}>{t("settings.providers.template_invalid")}</p>}
                  {!BUILTIN_IDS.has(p.id) && (
                    <button className="btn" data-danger onClick={() => {
                      const next = rows.filter((_, j) => j !== i);
                      setRows(next);
                      commit(next);
                    }}>
                      <Close width={13} height={13} />
                      {t("settings.providers.remove", { name: p.name })}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <button className="btn" disabled={rows.length >= MAX_PROVIDERS} title={rows.length >= MAX_PROVIDERS ? t("settings.providers.max", { max: MAX_PROVIDERS }) : undefined} onClick={() => {
          const id = `provider-${Date.now().toString(36)}`;
          const next = [...rows, { id, name: "", model: null, template: "" }];
          setRows(next);
          setOpen(id);
        }}>
          {t("settings.providers.add")}
        </button>
        <p className="set-hint">{t("settings.providers.remove_hint")}</p>
      </div>
    </Group>
  );
}
