// Monochrome space glyphs (Solar Linear icons), tinted with the space colour.
// Imported icon names (and a few emoji) map onto this set; the names are
// stored with spaces, so keep them when changing an icon. `IconPicker` picks
// one for a space or folder. A space can show a picture of the user's own
// instead (`SpaceIcon`).
import type { ComponentType } from "react";
import type { IconProps } from "@solar-icons/react";
import * as S from "@solar-icons/react/linear";
import { iconUrl } from "./backgrounds";
import { pageZoom } from "./bridge";
import { useDismiss } from "./dismiss";
import { t } from "./i18n";

/** Solar has no plain triangle: one drawn on its grid (24 viewBox, 1.5 stroke, round joins). */
function TriangleIcon({ size, ...p }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" aria-hidden="true" {...p}>
      <path d="M12 4.5 20.5 19h-17z" />
    </svg>
  );
}

const ICONS = {
  bolt: S.BoltIcon,
  home: S.HomeIcon,
  briefcase: S.CaseIcon,
  book: S.BookIcon,
  code: S.CodeIcon,
  globe: S.GlobeIcon,
  heart: S.HeartIcon,
  star: S.StarIcon,
  music: S.MusicNoteIcon,
  cart: S.CartIcon,
  camera: S.CameraIcon,
  flask: S.FlaskIcon,
  leaf: S.LeafIcon,
  flame: S.FireIcon,
  chat: S.ChatRoundIcon,
  wrench: S.WrenchIcon,
  compass: S.CompassIcon,
  folder: S.FolderIcon,
  plane: S.AirplaneIcon,
  gamepad: S.GamepadIcon,
  shield: S.ShieldIcon,
  medical: S.ShieldPlusIcon,
  github: S.GitBranchIcon,
  diamond: S.DiamondIcon,
  circle: S.CircleIcon,
  square: S.StopIcon,
  triangle: TriangleIcon,
} satisfies Record<string, ComponentType<IconProps>>;

/** A glyph's name, as stored with spaces and folders; `sidebar.glyphs.<name>` is what it shows as. */
export type GlyphName = keyof typeof ICONS;

export const GLYPH_NAMES = Object.keys(ICONS) as GlyphName[];

const EMOJI_TO_GLYPH: Record<string, string> = { "⚡": "bolt", "🏠": "home", "💼": "briefcase", "📚": "book", "🎨": "flame", "🎧": "music", "🛠️": "wrench", "🧪": "flask", "🌍": "globe", "🛒": "cart", "💬": "chat", "📷": "camera", "🎮": "gamepad", "✈️": "plane", "🌿": "leaf", "🔥": "flame", "💡": "bolt", "🧭": "compass", "🗂️": "folder", "✦": "star", "◆": "diamond", "●": "circle", "▲": "triangle", "■": "square", "🏥": "medical", "🐙": "github", "❤️": "heart", "⭐": "star" };
const NAME_ALIASES: Record<string, string> = { flash: "bolt", work: "briefcase", terminal: "code", gamecontroller: "gamepad", paintbrush: "flame", graduationcap: "book", film: "camera", airplane: "plane" };

/**
 * `map[key]`, but only for a name the map has itself. An icon value can come
 * from outside (an import, sync, a shared link), and "constructor" must not
 * find what every object inherits.
 */
function own<T>(map: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined;
}

/** Resolve an icon value (glyph name, an imported icon name or emoji) to a glyph name. */
export function glyphFor(icon?: string): string | null {
  if (!icon) return null;
  if (own(ICONS, icon)) return icon;
  const lower = icon.toLowerCase();
  return own(NAME_ALIASES, lower) ?? (own(ICONS, lower) ? lower : (own(EMOJI_TO_GLYPH, icon) ?? null));
}

export function Glyph({ name, size = 14, ...rest }: { name: string; size?: number } & IconProps) {
  const Icon = own(ICONS, name) ?? S.CircleIcon;
  return <Icon size={size} {...rest} />;
}

/** A space's icon: glyph when known, otherwise its initial. Always one colour. */
export function SpaceGlyph({ icon, title, size = 14 }: { icon?: string; title: string; size?: number }) {
  const g = glyphFor(icon);
  if (g) return <Glyph name={g} size={size} />;
  return <span style={{ fontSize: size - 2, fontWeight: 600, lineHeight: 1 }}>{(icon && [...icon].length <= 2 ? icon : title.charAt(0)).toUpperCase()}</span>;
}

/** A space's icon: the user's own picture where the space has one (`icon_image`), else its glyph. */
export function SpaceIcon({ space, size = 14 }: { space: { icon?: string; icon_image?: string | null; title: string }; size?: number }) {
  if (!space.icon_image) return <SpaceGlyph icon={space.icon} title={space.title} size={size} />;
  return <img src={iconUrl(space.icon_image)} alt="" width={size} height={size} draggable={false} style={{ width: size, height: size, objectFit: "contain" }} />;
}

/** Every glyph to choose a space's icon from, `current` marked (the space dialog, Settings → Appearance). */
export function GlyphGrid({ current, onPick }: { current: string | null; onPick: (glyph: string) => void }) {
  return (
    <div className="space-glyphs">
      {GLYPH_NAMES.map((g) => (
        <button key={g} type="button" title={t(`sidebar.glyphs.${g}`)} aria-label={t(`sidebar.glyphs.${g}`)} data-on={g === current || undefined} onClick={() => onPick(g)}>
          <Glyph name={g} size={15} />
        </button>
      ))}
    </div>
  );
}

/**
 * Grid of glyphs for a space or folder icon; `allowDefault` adds a button
 * that brings the default icon back. Closes on Esc, a click outside or a
 * click into the page.
 */
export function IconPicker({ at, current, allowDefault, onPick, onClose }: { at: { x: number; y: number }; current?: string; allowDefault?: boolean; onPick: (glyph: string | null) => void; onClose: () => void }) {
  useDismiss(onClose);
  // `at` and the window in the picker's own px (see `pageZoom`).
  const zoom = pageZoom();
  const left = Math.max(0, Math.min(at.x / zoom, window.innerWidth / zoom - 232));
  const top = Math.min(at.y / zoom, window.innerHeight / zoom - 150);
  return (
    <div className="cmdbar-backdrop" onMouseDown={onClose}>
      <div className="menu no-drag" style={{ left, top, minWidth: 0, maxWidth: "none", width: 232 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="grid grid-cols-8 gap-0.5">
          {GLYPH_NAMES.map((g) => (
            <button key={g} className="justify-center rounded-md hover:bg-white/10" style={{ padding: 0, height: 28, width: 26, color: g === current ? "var(--space)" : "var(--secondary)" }} title={t(`sidebar.glyphs.${g}`)} onClick={() => onPick(g)}><Glyph name={g} size={15} /></button>
          ))}
        </div>
        {allowDefault && current && (
          <>
            <hr />
            <button className="w-full text-left" onClick={() => onPick(null)}>{t("sidebar.icon_picker.default")}</button>
          </>
        )}
      </div>
    </div>
  );
}
