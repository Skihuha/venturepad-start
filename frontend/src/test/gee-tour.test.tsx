import { beforeAll, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GeePointer, walkWithGee } from "@/components/g/GeePointer";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// jsdom lays nothing out: give every element a size so MyGee finds the stops
beforeAll(() => {
  Element.prototype.getBoundingClientRect = function () { return { x: 10, y: 10, top: 10, left: 10, right: 110, bottom: 50, width: 100, height: 40, toJSON() {} } as DOMRect; };
});

describe("Show me around: 1/3, Next, Back, Skip", () => {
  it("counts the stops, goes back and forward, and skips", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <div data-tour="nav-dashboard">Home</div>
          <div data-tour="nav-agents">Agents</div>
          <div data-tour="venture-chat">Chat</div>
          <GeePointer />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    act(() => walkWithGee({ id: "t", stops: [
      { keys: ["nav-dashboard"], text: "Home is where you start each visit." },
      { keys: ["nav-agents"], text: "The tools that do the work live here." },
      { keys: ["venture-chat"], text: "Ask MyGee anything from this button." },
    ] }));
    await act(() => wait(250));
    expect(screen.getByText("1/3")).toBeTruthy();
    expect(screen.queryByTestId("gee-walk-back")).toBeNull();
    fireEvent.click(screen.getByTestId("gee-walk-next"));
    await act(() => wait(250));
    expect(screen.getByText("2/3")).toBeTruthy();
    fireEvent.click(screen.getByTestId("gee-walk-back"));
    await act(() => wait(250));
    expect(screen.getByText("1/3")).toBeTruthy();
    fireEvent.click(screen.getByText("Skip"));
    await act(() => wait(50));
    expect(screen.queryByTestId("gee-walk")).toBeNull();
  });
});
