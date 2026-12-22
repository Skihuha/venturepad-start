// ── EmojiIcon: shows a Flaticon icon where the data still carries an emoji ────
// Founder DNA's questions, stages and founder types come from the server
// (supabase/functions/_shared/dna-core.ts) with an emoji each, and the
// simulator's mood labels have one too. The site doesn't show emojis: this maps
// each one to the icon that means the same thing. Unknown emojis show nothing.
import type { IconProps, Icon } from "./make-icon";
import * as core from "./glyphs-core";
import * as rest from "./glyphs";

const I = { ...core, ...rest };

const MAP: Record<string, Icon> = {
  "⌨": I.Keyboard, "⏱": I.Timer, "⏸": I.Pause, "⚡": I.Activity, "❌": I.XCircle, "🌙": I.Moon, "🌱": I.Seedling,
  "🎯": I.Target, "🎲": I.Dice, "🐛": I.Bug, "💅": I.PaintBrush, "💡": I.Lightbulb, "💸": I.MoneyWings, "💻": I.Laptop,
  "📇": I.AddressBook, "📈": I.ChartLineUp, "📊": I.BarChart3, "📐": I.Ruler, "📞": I.Phone, "📣": I.Megaphone,
  "📧": I.Mail, "📱": I.Smartphone, "🔍": I.Search, "🔒": I.Lock, "🔥": I.Flame, "🔮": I.CrystalBall, "🖥": I.Monitor,
  "🗣": I.Comments, "😅": I.FaceSweat, "😎": I.FaceCool, "😏": I.FaceSmirk, "😐": I.Meh, "😴": I.FaceSleep,
  "🙂": I.Smile, "🙃": I.FaceUpsideDown, "🙏": I.Pray, "🚀": I.Rocket, "🚢": I.Ship, "🚪": I.DoorOpen, "🛠": I.Tools,
  "🛵": I.Moped, "🤑": I.FaceMoney, "🤗": I.FaceHug, "🤝": I.Handshake, "🤨": I.FaceEyebrow, "🤷": I.FaceShrug,
  "🧪": I.Flask, "🧬": I.Dna, "🧮": I.Calculator, "🧱": I.Brick, "🧾": I.Receipt, "🪚": I.Hammer, "🫠": I.FaceMelt,
  "🫶": I.HandsHeart, "👋": I.HandWave, "🎉": I.PartyHorn, "💎": I.Diamond, "⭐": I.Star, "✅": I.CheckCircle2,
  "⚠": I.AlertTriangle, "📦": I.Package, "💰": I.Banknote, "💳": I.CreditCard, "⏳": I.Hourglass,
};

export function emojiIcon(emoji: string | null | undefined): Icon | null {
  if (!emoji) return null;
  return MAP[emoji.replace(/️/g, "").trim()] ?? null;
}

export function EmojiIcon({ emoji, fallback, ...props }: IconProps & { emoji?: string | null; fallback?: Icon }) {
  const C = emojiIcon(emoji) ?? fallback ?? null;
  return C ? <C {...props} /> : null;
}
