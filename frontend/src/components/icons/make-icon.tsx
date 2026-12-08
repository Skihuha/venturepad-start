// ── makeIcon: one Flaticon UIcon as a React component ─────────────────────────
// Same props as the lucide-react icons it replaced (className, size, color,
// style, aria-*, onClick…), so call sites didn't change. The glyph is a filled
// path in currentColor: text-* classes colour it, h-*/w-* classes size it.
import { forwardRef, type ComponentType, type SVGProps } from "react";

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "ref"> {
  size?: number | string;
  /** Accepted for compatibility with the old icon set; the glyphs are filled. */
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
}
/** The raw glyph, for drawing on a canvas (share images). */
export interface Glyph { d: string; w: number; h: number }
export type Icon = ComponentType<IconProps> & { glyph?: Glyph };

/** Space around the glyph, as a share of its size (the glyphs fill their box edge to edge). */
const PAD = 0.1;

export function makeIcon(name: string, glyph: string, w: number, h: number, d: string) {
  const C = forwardRef<SVGSVGElement, IconProps>(function UIcon(
    { size = 24, color = "currentColor", className, strokeWidth: _sw, absoluteStrokeWidth: _a, children, ...rest },
    ref,
  ) {
    const labelled = rest["aria-label"] != null || rest["aria-labelledby"] != null;
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`${-w * PAD} ${-h * PAD} ${w * (1 + 2 * PAD)} ${h * (1 + 2 * PAD)}`}
        width={size}
        height={size}
        fill={color}
        aria-hidden={labelled ? undefined : true}
        focusable="false"
        className={["vp-icon", `vp-icon-${glyph}`, className].filter(Boolean).join(" ")}
        {...rest}
      >
        <path d={d} />
        {children}
      </svg>
    );
  });
  C.displayName = name;
  return Object.assign(C, { glyph: { d, w, h } as Glyph });
}
