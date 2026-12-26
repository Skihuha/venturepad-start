// ── When a screen breaks, only that screen breaks ────────────────────────────
// React removes the whole app when a render throws, which left people on a blank
// page. These boundaries keep the header and menus, say what happened in plain
// words and offer a way on. Two kinds of failure:
//   • the page's code didn't download (a new release replaced it, or the network
//     dropped): reload once by itself (lib/chunk-error.ts), then offer a button;
//   • a bug in the page: "Try again" re-renders it, "Go to Home" leaves it.
import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { isChunkError, reloadOnce } from "@/lib/chunk-error";

interface Props {
  children: ReactNode;
  /** The error clears when this changes (the current path). */
  resetKey?: string;
  /** Fill the screen (used outside the app shell). */
  full?: boolean;
}
interface State { error: unknown; failed: boolean; key?: string }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error, failed: true };
  }
  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey === state.key) return null;
    return { key: props.resetKey, failed: false, error: null };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (isChunkError(error) && reloadOnce()) return;
    console.error("Screen failed to render:", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const chunk = isChunkError(this.state.error);
    return (
      <div role="alert" data-testid="screen-error"
        className={`${this.props.full ? "min-h-screen" : "min-h-[60vh]"} grid place-items-center px-4 bg-background text-foreground`}>
        <div className="max-w-md w-full rounded-lg border bg-card p-6 text-center">
          <AlertTriangle className="h-8 w-8 mx-auto text-muted-foreground" aria-hidden />
          <h1 className="mt-3 text-xl font-semibold">{chunk ? "This page didn't load" : "Something went wrong on this page"}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {chunk
              ? "The connection dropped, or we've just released a new version. Reloading usually fixes it."
              : "The rest of VenturePrep still works, and everything you saved is safe. Try this page again, or go back to Home."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button onClick={() => (chunk ? window.location.reload() : this.setState({ failed: false, error: null }))}>
              {chunk ? "Reload" : "Try again"}
            </Button>
            {/* A full page load on purpose: it also clears whatever state broke the page. */}
            <Button variant="outline" onClick={() => window.location.assign("/dashboard")}>Go to Home</Button>
          </div>
        </div>
      </div>
    );
  }
}
