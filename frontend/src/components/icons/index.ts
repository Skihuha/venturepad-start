// ── Icons ─────────────────────────────────────────────────────────────────────
// Flaticon UIcons (regular rounded), drawn as inline SVG. Import from here,
// never from lucide-react. Names are the old lucide names so existing code
// reads the same; the glyph behind each name is chosen in scripts/icons/map.py.
export * from "./glyphs";
export { makeIcon, type Icon, type IconProps, type Glyph } from "./make-icon";
export { EmojiIcon, emojiIcon } from "./emoji-icon";
/** Old names some components use for the icon type. */
export type { Icon as LucideIcon, IconProps as LucideProps } from "./make-icon";
