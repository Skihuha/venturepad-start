/** The first thing Tab reaches: jumps past the menus to the page itself. */
export function SkipLink() {
  return (
    <a href="#main"
      onClick={(e) => {
        const m = document.getElementById("main");
        if (!m) return;
        e.preventDefault(); // keep the address and Back button as they are
        m.focus();
        m.scrollIntoView({ block: "start" });
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-primary-foreground">
      Skip to content
    </a>
  );
}
