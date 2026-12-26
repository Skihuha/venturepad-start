import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BAR_H, VIDEO, isWalkthroughDue, shouldAutoplay, spotFor, stopAt, stopFill, walkthroughDue, walkthroughSeen } from "@/lib/walkthrough";

vi.mock("@/lib/founder-path", () => ({ loadFounderPath: async () => ({ next: { key: "deck", label: "Deck", why: "", href: "/deck/review", cta: "Open Deck Doctor" } }) }));
const { WalkthroughVideo } = await import("@/components/walkthrough/WalkthroughVideo");

describe("where the video opens", () => {
  it("sits beside the cursor and is always whole on screen", () => {
    for (const [w, h] of [[1920, 1080], [1366, 657], [1024, 600], [768, 500]]) {
      for (const x of [0, w / 3, w / 2, w - 1]) for (const y of [0, h / 2, h - 1]) {
        const s = spotFor({ x, y }, { w, h });
        expect(s.left).toBeGreaterThanOrEqual(0); expect(s.top).toBeGreaterThanOrEqual(0);
        expect(s.left + s.width).toBeLessThanOrEqual(w); expect(s.top + s.width + BAR_H).toBeLessThanOrEqual(h);
      }
    }
    expect(spotFor({ x: 200, y: 200 }, { w: 1440, h: 900 })).toMatchObject({ left: 218, top: 218, width: 380 });
    // near the right edge it opens on the other side of the cursor, not under it
    const r = spotFor({ x: 1400, y: 200 }, { w: 1440, h: 900 });
    expect(r.left + r.width).toBeLessThan(1400);
  });
  it("opens somewhere sensible when the cursor hasn't moved", () => expect(spotFor(null, { w: 1440, h: 900 }).left).toBeGreaterThan(100));
});

describe("the files", () => {
  // Cheap and older phones decode H.264 only up to level 4.x; a higher one stutters or stays black there.
  it.each(["frontend/src/assets/walkthrough/computer.mp4", "frontend/src/assets/walkthrough/phone.mp4", "extension/public/tour/walkthrough.mp4"])("%s plays on ordinary phones, and starts before it has all arrived", (f) => {
    const b = readFileSync(resolve(__dirname, "../../..", f));
    const avcC = b.indexOf("avcC");
    expect(avcC).toBeGreaterThan(0);
    expect(b[avcC + 7]).toBeLessThanOrEqual(41); // level x 10
    expect(b.indexOf("moov")).toBeLessThan(b.indexOf("mdat"));
    expect(b.length).toBeLessThan(3.2 * 1024 * 1024);
  });
});

describe("progress", () => {
  it("fills eight stops in order and ends full", () => {
    expect(stopFill(0, 0)).toBe(0); expect(stopFill(VIDEO.seconds, 7)).toBe(1); expect(stopFill(10, 0)).toBe(1); expect(stopFill(10, 2)).toBe(0);
    expect(stopAt(0)).toBe(1); expect(stopAt(VIDEO.seconds)).toBe(8);
    expect(VIDEO.buttonAt).toBeLessThan(VIDEO.seconds - 3);
  });
});

describe("once per founder", () => {
  beforeEach(() => localStorage.clear());
  it("is due only after the goal questions, and never again once seen", () => {
    expect(isWalkthroughDue("a")).toBe(false);
    walkthroughDue("a"); expect(isWalkthroughDue("a")).toBe(true); expect(isWalkthroughDue("b")).toBe(false);
    walkthroughSeen("a"); walkthroughDue("a"); expect(isWalkthroughDue("a")).toBe(false);
  });
  it("waits for a tap when motion is reduced or data is being saved", () => {
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: /reduce/.test(q) })) as never;
    expect(shouldAutoplay()).toBe(false);
    window.matchMedia = (() => ({ matches: false })) as never;
    expect(shouldAutoplay()).toBe(true);
    Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
    expect(shouldAutoplay()).toBe(false);
    delete (navigator as { connection?: unknown }).connection;
    window.matchMedia = mm;
  });
});

describe("the player", () => {
  const play = vi.fn(async () => undefined);
  beforeEach(() => { play.mockClear(); HTMLMediaElement.prototype.play = play as never; HTMLMediaElement.prototype.pause = vi.fn(); });
  const Go = () => { const n = useNavigate(); return <button onClick={() => n("/other")}>go</button>; };
  const setup = () => {
    const onClose = vi.fn(), onFail = vi.fn();
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard"]}><Go />
      <WalkthroughVideo via="auto" cursor={{ x: 10, y: 10 }} onClose={onClose} onFail={onFail} />
      <Routes><Route path="/deck/review" element={<p>deck page</p>} /><Route path="*" element={null} /></Routes>
    </MemoryRouter></QueryClientProvider>);
    return { onClose, onFail, video: document.querySelector("video")! };
  };
  it("starts by itself without sound, and Escape or × closes it", async () => {
    const { onClose, video } = setup();
    expect(play).toHaveBeenCalled(); expect(video.muted).toBe(true);
    fireEvent.click(screen.getByLabelText("Turn sound on")); expect(video.muted).toBe(false);
    fireEvent.keyDown(document, { key: "Escape" }); expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText("Close the video")); expect(onClose).toHaveBeenCalledTimes(2);
  });
  it("ends on the founder's own next step", async () => {
    const { onClose, video } = setup();
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.queryByTestId("walkthrough-next")).toBeNull();
    video.currentTime = VIDEO.buttonAt + 0.1; fireEvent.timeUpdate(video);
    fireEvent.click(screen.getByText("Open Deck Doctor"));
    expect(onClose).toHaveBeenCalled(); expect(await screen.findByText("deck page")).toBeTruthy();
  });
  it("closes when they open another page, and hands over when the video can't load", () => {
    const { onClose, onFail, video } = setup();
    fireEvent.error(video); expect(onFail).toHaveBeenCalled();
    fireEvent.click(screen.getByText("go")); expect(onClose).toHaveBeenCalled();
  });
});
