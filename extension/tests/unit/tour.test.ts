import { describe, expect, it } from "vitest";
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { STOP_S, TOUR, tourFill } from "../../src/panel/views/TourVideo";

describe("MyGee's tour on the welcome tab", () => {
  it("fills six stops in order and shows the button before the end", () => {
    expect(tourFill(0, 0)).toBe(0); expect(tourFill(STOP_S, 0)).toBe(1); expect(tourFill(STOP_S, 1)).toBe(0); expect(tourFill(TOUR.seconds, 5)).toBe(1);
    expect(TOUR.buttonAt).toBeLessThan(TOUR.seconds - 3);
  });
  it("ships the video in the extension, and keeps it small", () => {
    const f = resolve(__dirname, "../../public/tour/walkthrough.mp4");
    expect(existsSync(f)).toBe(true); expect(statSync(f).size).toBeLessThan(2.5 * 1024 * 1024);
  });
});
