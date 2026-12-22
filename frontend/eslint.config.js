import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
      // CI blocks on errors (`eslint . --quiet`), so errors are kept for likely bugs. About 490
      // older `any`s stay visible as warnings; don't add new ones.
      "@typescript-eslint/no-explicit-any": "warn",
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-useless-escape": "warn",
      "@typescript-eslint/no-empty-object-type": "warn",
      "@typescript-eslint/no-unused-expressions": ["error", { allowTernary: true }],
    },
  },
  {
    // Matches control characters on purpose (Google Slides' line break, a file's byte-order mark).
    files: ["src/lib/gslides.ts", "src/lib/crm-csv.ts"],
    rules: { "no-control-regex": "off", "no-irregular-whitespace": "off" },
  },
  {
    files: ["tailwind.config.ts"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // Nothing opens this screen any more; the frontend audit's branch deletes it.
    files: ["src/components/market-intel/InvestorDetailDialog.tsx"],
    rules: { "react-hooks/rules-of-hooks": "warn" },
  },
);
