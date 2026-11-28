// The UI's icons: Solar (solar-icons.dev; MIT package, icons CC BY 4.0 by
// 480 Design), bundled with the app. Line icons are Solar's Linear style at
// its own 1.5 stroke; media controls are its Bold style, filled as before.
// Call sites use these names; to change an icon, change the mapping here.
import type { ComponentType } from "react";
import type { IconProps } from "@solar-icons/react";
import * as S from "@solar-icons/react/linear";
import * as B from "@solar-icons/react/bold";

/** Props of every icon of this file. */
export type { IconProps };
/** Any icon of this file, for props and tables that take one. */
export type IconComponent = ComponentType<IconProps>;

/**
 * `Solar` at 16 px. Solar sizes an icon by `size` alone and drops `width`
 * and `height`, so those, as call sites pass them, become its size.
 */
function icon(Solar: ComponentType<IconProps>) {
  return ({ width, height, size, ...p }: IconProps) => <Solar size={size ?? width ?? height ?? 16} {...p} />;
}

export const Back = icon(S.AltArrowLeftIcon);
export const Forward = icon(S.AltArrowRightIcon);
/** The arrow on a pinned tab that has left its page (Rows.tsx). */
export const HomeArrow = icon(S.ArrowLeftIcon);
export const Reload = icon(S.RestartIcon);
export const Reset = icon(S.UndoLeftRoundIcon);
export const SidebarIcon = icon(S.SidebarMinimalisticIcon);
export const Close = icon(S.CloseIcon);
/** The private space. */
export const MaskIcon = icon(S.IncognitoIcon);
/** The top bar's maximize button (Linux). */
export const Maximize = icon(S.MaximizeSquareMinimalisticIcon);
export const ChevronDown = icon(S.AltArrowDownIcon);
export const Plus = icon(S.AddIcon);
export const BookmarkIcon = icon(S.BookmarkIcon);
/** A page that is in the space's bookmarks (the top bar's bookmark button). */
export const BookmarkSaved = icon(B.BookmarkIcon);
export const KeepActiveIcon = icon(S.BoltIcon);
export const Minus = icon(S.MinusIcon);
export const Check = icon(S.CheckIcon);
export const Archive = icon(S.ArchiveIcon);
export const HistoryIcon = icon(S.HistoryIcon);
export const DownloadIcon = icon(S.DownloadMinimalisticIcon);
export const FileIcon = icon(S.FileIcon);
export const Reveal = icon(S.FolderSearchIcon);
export const Search = icon(S.MagnifierIcon);
export const Arrow = icon(S.ArrowRightUpIcon);
export const Command = icon(S.CommandIcon);
export const Dots = icon(S.MenuDotsIcon);
export const Pin = icon(S.PinIcon);
// Media controls read better filled at this size.
export const Play = icon(B.PlayIcon);
export const Pause = icon(B.PauseIcon);
export const SkipBack = icon(B.SkipPreviousIcon);
export const SkipForward = icon(B.SkipNextIcon);
export const Speaker = icon(S.VolumeLoudIcon);
export const ScreenShareIcon = icon(S.ScreenShareIcon);
export const SpeakerOff = icon(S.VolumeCrossIcon);
export const PictureInPicture = icon(S.PipIcon);
// Isolation levels: shared, separate, private.
export const SharedIcon = icon(S.BlendIcon);
export const SeparateIcon = icon(S.CopyIcon);
export const PrivateIcon = icon(S.EyeClosedIcon);
// Address row: site controls, link, connection problem.
export const SiteIcon = icon(S.Tuning2Icon);
export const LinkIcon = icon(S.LinkIcon);
export const LockAlert = icon(S.ShieldWarningIcon);
// "+" menu: new space, split, capture, new tab, smart folder.
export const SpacePlus = icon(S.WidgetAddIcon);
export const SplitIcon = icon(S.Columns2Icon);
export const ShareIcon = icon(S.ShareIcon);
export const SettingsIcon = icon(S.SettingsIcon);
export const PaletteIcon = icon(S.PaletteIcon);
export const CookieIcon = icon(S.CookieIcon);
export const PuzzleIcon = icon(S.PuzzleIcon);
export const DevicesIcon = icon(S.DevicesIcon);
export const PhoneIcon = icon(S.SmartphoneIcon);
export const PrivacyIcon = icon(S.ShieldCheckIcon);
export const AdblockIcon = icon(S.ShieldCrossIcon);
export const VideoIcon = icon(S.VideoFramePlayHorizontalIcon);
export const InfoIcon = icon(S.InfoCircleIcon);
export const GlobeIcon = icon(S.GlobeIcon);
export const NotesIcon = icon(S.NotesIcon);
export const BugIcon = icon(S.BugIcon);
export const CodeIcon = icon(S.CodeSquareIcon);
export const BracesIcon = icon(S.Code2Icon);
// The developer bar (DevBar.tsx).
export const PickerIcon = icon(S.CursorSquareIcon);
export const ConsoleIcon = icon(S.ProgrammingIcon);
export const RequestsIcon = icon(S.SortVerticalIcon);
export const EmulateIcon = icon(S.ContrastIcon);
/** Clear a local page's site data and load it again. */
export const ClearDataIcon = icon(S.EraserIcon);
export const TimezoneIcon = icon(S.GlobeIcon);
export const ResponsiveIcon = icon(S.MonitorSmartphoneIcon);
export const CaptureSetIcon = icon(S.GalleryIcon);
export const RecordIcon = icon(S.VideocameraIcon);
export const StopIcon = icon(B.StopIcon);
export const CaptureIcon = icon(S.ScannerIcon);
export const TabPlus = icon(S.AddSquareIcon);
export const SmartFolderIcon = icon(S.FolderSyncIcon);
// Smart folders: refresh, problem, open elsewhere, account key.
export const RefreshIcon = icon(S.RefreshIcon);
export const WarningIcon = icon(S.DangerTriangleIcon);
export const ExternalIcon = icon(S.SquareArrowRightUpIcon);
export const KeyIcon = icon(S.KeyIcon);
// Smart folder items: put away until later, and bring back.
export const SnoozeIcon = icon(S.AlarmSleepIcon);
export const WakeIcon = icon(S.AlarmTurnOffIcon);
// What a site asks for in a permission prompt (Notifications.tsx).
export const BellIcon = icon(S.BellIcon);
export const CameraIcon = icon(S.CameraIcon);
export const CameraMoveIcon = icon(S.Move3dIcon);
export const MicIcon = icon(S.MicrophoneIcon);
export const LocationIcon = icon(S.MapPointIcon);
export const ClipboardIcon = icon(S.ClipboardIcon);
export const MidiIcon = icon(S.MusicNotesIcon);
export const FontIcon = icon(S.TextSquareIcon);
export const IdleIcon = icon(S.HourglassIcon);
export const WindowsIcon = icon(S.WindowFrameIcon);
export const NetworkIcon = icon(S.ServerIcon);
export const SensorIcon = icon(S.CompassIcon);
export const KeyboardIcon = icon(S.KeyboardIcon);
export const PointerIcon = icon(S.CursorIcon);
export const QuestionIcon = icon(S.QuestionCircleIcon);

const FolderClosed = icon(S.FolderIcon);
const FolderOpen = icon(S.FolderOpenIcon);
export const FolderIcon = ({ open, ...p }: IconProps & { open?: boolean }) => (open ? <FolderOpen {...p} /> : <FolderClosed {...p} />);
/** The space menu and the sidebar's menu (App.tsx). */
export const PenIcon = icon(S.PenIcon);
export const WindowIcon = icon(S.WindowFrameIcon);
export const PowerIcon = icon(S.PowerIcon);
export const ChatIcon = icon(S.ChatLineIcon);
export const TrashIcon = icon(S.TrashBinMinimalisticIcon);
export const FoldIcon = icon(S.DoubleAltArrowUpIcon);
export const ChevronUp = icon(S.AltArrowUpIcon);
export const NewFolderIcon = icon(S.AddFolderIcon);
export const LockIcon = icon(S.LockKeyholeMinimalisticIcon);
