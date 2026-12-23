import type { Entitlement, Me } from "../../lib/types";
import { compareVersions } from "../../lib/api";
import { VERSION } from "../../lib/config";
import { fmtDate, Notice, openSite } from "../ui";

/** What the server says this account may use. The panel never decides access itself. */
export function AccessBanner({ ent }: { ent: Entitlement }) {
  if (ent.state === "active") {
    const left = ent.uses?.remaining;
    if (left !== undefined && left <= 3) {
      return <div style={{ padding: "12px 14px 0" }}><Notice tone="warn">{left} MyGee {left === 1 ? "use" : "uses"} left in your package{ent.package?.ends_at ? ` (until ${fmtDate(ent.package.ends_at)})` : ""}.</Notice></div>;
    }
    return null;
  }
  if (ent.state === "free") {
    return <div style={{ padding: "12px 14px 0" }}><Notice tone="info">{ent.message ?? "You're on MyGee's free uses."} Reading forms, matching your files and your saved answers are always free.</Notice></div>;
  }
  return (
    <div style={{ padding: "12px 14px 0" }}>
      <Notice tone="warn">
        <p>{ent.message}</p>
        <p className="small">{ent.state === "suspended" ? "" : "Reading forms, matching your files, checking answers and your saved answers stay free."}</p>
        <button className="btn primary" onClick={() => openSite("/credits?need=gee")}>See VenturePrep packages</button>
      </Notice>
    </div>
  );
}

/** Non-AI features are free for every signed-in founder; AI needs free uses or a MyGee package. */
export const canUsePremium = (ent: Entitlement) => ent.state !== "suspended";
export const canUseAi = (ent: Entitlement) => ent.state === "active" || ent.state === "free";

/** A newer MyGee is out (or this one is too old for the server): say so, with the way to update. */
export function UpdateBanner({ me, required }: { me?: Me; required?: boolean }) {
  const v = me?.extension;
  const behind = !!v?.latest_version && compareVersions(VERSION, v.latest_version) < 0;
  if (!required && !behind) return null;
  return (
    <div style={{ padding: "12px 14px 0" }} data-testid="gee-update">
      <Notice tone={required ? "bad" : "info"}>
        <p>{required ? "This version of MyGee is too old for VenturePrep's server. Update MyGee to keep going." : `A newer MyGee (${v!.latest_version}) is out. You have ${VERSION}.`}</p>
        <p className="small">Chrome updates extensions by itself within a few hours. To update now, open chrome://extensions, turn on Developer mode and press Update.</p>
        {v?.update_url && <button className="btn" onClick={() => chrome.tabs.create({ url: v.update_url! })}>Open MyGee in the Web Store</button>}
      </Notice>
    </div>
  );
}
