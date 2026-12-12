import type { Entitlement } from "../../lib/types";
import { fmtDate, Notice, openSite } from "../ui";

/** What the server says this account may use. The panel never decides access itself. */
export function AccessBanner({ ent }: { ent: Entitlement }) {
  if (ent.state === "active") {
    const left = ent.uses?.remaining;
    if (left !== undefined && left <= 3) {
      return <div style={{ padding: "12px 14px 0" }}><Notice tone="warn">{left} Gee {left === 1 ? "use" : "uses"} left in your package{ent.package?.ends_at ? ` (until ${fmtDate(ent.package.ends_at)})` : ""}.</Notice></div>;
    }
    return null;
  }
  return (
    <div style={{ padding: "12px 14px 0" }}>
      <Notice tone="warn">
        <p>{ent.message}</p>
        <p className="small">You can still see your applications and saved answers{ent.state === "allowance_used" ? ", check answers and manage documents" : ""}.</p>
        <button className="btn primary" onClick={() => openSite("/credits")}>See VenturePrep packages</button>
      </Notice>
    </div>
  );
}

export const canUsePremium = (ent: Entitlement) => ent.state === "active" || ent.state === "allowance_used";
export const canUseAi = (ent: Entitlement) => ent.state === "active";
