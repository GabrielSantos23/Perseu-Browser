// Settings → Assistant: how the command menu starts and where the new-tab
// key opens it. Ask itself goes to the providers (ProvidersSection).
import { Field } from "./fields";
import { t } from "../i18n";
import type { Assistant, Settings } from "../bridge";
import type { SettingsPatch } from "./types";

/** The command menu's start and place, saved as one part of the settings. */
function saveAssistant(settings: Settings, update: (patch: SettingsPatch) => void, part: Partial<Assistant>) {
  update({ assistant: { ...settings.assistant, ...part } });
}

export function AssistantSection({ settings, update, open }: { settings: Settings; update: (patch: SettingsPatch) => void; open: (id: string) => void }) {
  const assistant = settings.assistant;
  const provider = assistant.providers.find((p) => p.id === assistant.preferred) ?? assistant.providers[0];
  return (
    <>
      <Field side label={t("settings.assistant.channel.label")} hint={t("settings.assistant.channel.hint")}>
        <div className="seg">
          {([["search", t("settings.assistant.channel.search")], ["ask", t("settings.assistant.channel.ask")]] as const).map(([value, label]) => (
            <button key={value} data-on={assistant.channel === value || undefined} aria-pressed={assistant.channel === value} onClick={() => saveAssistant(settings, update, { channel: value })}>{label}</button>
          ))}
        </div>
      </Field>
      <Field side label={t("settings.assistant.place.label")} hint={t("settings.assistant.place.hint")}>
        <div className="seg">
          {([["centered", t("settings.assistant.place.centered")], ["page_input", t("settings.assistant.place.page_input")]] as const).map(([value, label]) => (
            <button key={value} data-on={assistant.opens === value || undefined} aria-pressed={assistant.opens === value} onClick={() => saveAssistant(settings, update, { opens: value })}>{label}</button>
          ))}
        </div>
      </Field>
      {assistant.opens === "page_input" && <p className="set-hint">{t("settings.assistant.place.page_input_hint")}</p>}
      <Field side label={t("settings.assistant.preferred.label")} hint={provider ? t("settings.providers.preferred_hint") : undefined}>
        <div className="flex items-center gap-2">
          <span className="text-[var(--secondary)]">{provider?.name}</span>
          <button className="btn" onClick={() => open("providers")}>{t("settings.assistant.open_providers")}</button>
        </div>
      </Field>
    </>
  );
}
