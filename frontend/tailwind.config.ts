import type { Config } from "tailwindcss";
import palette from "tailwindcss/colors";

// ── Text colours that stay readable in both themes ──────────────────────────
// text-red-500, text-emerald-600, text-accent … are used across the app as "the red
// one", "the green one". One fixed shade can't pass WCAG AA (4.5:1) on both white and
// navy, so for TEXT (and the icons that take its colour) the 400–600 shades resolve
// to a dark shade on light and a light shade on dark. Backgrounds, borders and
// charts keep the exact shade they ask for.
const HUES = ["red", "orange", "amber", "yellow", "green", "emerald", "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "pink", "rose"] as const;
const triplet = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(" ");
const textHues = Object.fromEntries(HUES.map((h) => {
  const v = `rgb(var(--text-${h}) / <alpha-value>)`;
  return [h, { 400: v, 500: v, 600: v }];
}));
// Yellows and greens are the lightest hues: they need 800 to pass on tinted chips.
const LIGHT_800 = new Set<string>(["orange", "amber", "yellow", "green", "emerald"]);
const textVars = (dark: boolean) => Object.fromEntries(HUES.map((h) =>
  [`--text-${h}`, triplet(palette[h][dark ? 400 : LIGHT_800.has(h) ? 800 : 700])]));

export default {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: { "2xl": "1400px" },
    },
    extend: {
      textColor: {
        ...textHues,
        accent: { DEFAULT: "hsl(var(--accent-text) / <alpha-value>)", foreground: "hsl(var(--accent-foreground))" },
        brand: { DEFAULT: "hsl(var(--accent-text) / <alpha-value>)", 400: "hsl(var(--accent-text) / <alpha-value>)", 500: "hsl(var(--accent-text) / <alpha-value>)", 600: "hsl(var(--accent-text) / <alpha-value>)" },
      },
      fontFamily: {
        // DM Sans — body and UI text
        sans: ['"DM Sans"', "system-ui", "-apple-system", "sans-serif"],
        // Bricolage Grotesque — headings (h1–h3 by default, or font-display)
        display: ['"Bricolage Grotesque"', '"DM Sans"', "system-ui", "sans-serif"],
        // Monospace for data/numbers only
        mono: ['"Roboto Mono"', "monospace"],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        // Semantic explicit tokens for direct use
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        info: {
          DEFAULT: "hsl(var(--info))",
          foreground: "hsl(var(--info-foreground))",
        },
        surface: {
          base: "hsl(var(--surface-base))",
          raised: "hsl(var(--surface-raised))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        // Brand Green #7ED957 — replaces Institutional Yellow / amber
        brand: {
          50:  "#f3fde8",
          100: "#e4fac9",
          200: "#cbf595",
          300: "#a8eb57",
          400: "#7ED957",  // primary brand green (logo V color)
          500: "#65c93a",
          600: "#4da828",
          700: "#3a821e",
          800: "#2d661a",
          900: "#255518",
          950: "#102c09",
          DEFAULT: "#7ED957",
          // Semantic brand tokens: names for the colours already in use (index.css),
          // not new colours. brand-dark is the logo's near-black navy (#0F1419).
          primary: "hsl(var(--primary))",
          accent: "hsl(var(--accent))",
          dark: "hsl(210 25% 8%)",
          background: "hsl(var(--background))",
          surface: "hsl(var(--card))",
          border: "hsl(var(--border))",
          text: "hsl(var(--foreground))",
          muted: "hsl(var(--muted-foreground))",
          success: "hsl(var(--success))",
          warning: "hsl(var(--warning))",
          error: "hsl(var(--destructive))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        // Strict border radius enforcement (4px, 6px, 8px, 50px pill)
        pill: "50px",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
      },
      animation: {
        "fade-in": "fade-in 0.2s ease-in-out",
      },
    },
  },
  plugins: [
    require("tailwindcss-animate"),
    ({ addBase }: { addBase: (r: Record<string, Record<string, string>>) => void }) => addBase({ ":root": textVars(false), ".dark": textVars(true) }),
  ],
} satisfies Config;
