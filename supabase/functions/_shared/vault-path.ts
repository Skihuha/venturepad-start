// ── Vault file paths ─────────────────────────────────────────────────────────
// Files live in the private "vault" bucket under "<owner id>/…". Functions sign and read
// them with the service role, which skips storage rules, so every path that came from a
// row a browser can write is checked against the row's owner first (the database refuses
// other folders too: vault_path_guard).
export function ownVaultPath(owner: string | null | undefined, path: unknown): path is string {
  if (!owner || typeof path !== "string" || !path.startsWith(`${owner}/`) || path.length > 1024) return false;
  if (/[\\%]/.test(path) || path.includes("//")) return false;
  return !path.split("/").some((p) => p === "." || p === "..");
}
