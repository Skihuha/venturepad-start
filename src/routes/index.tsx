import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "VenturePrep" },
      { name: "description", content: "VenturePrep" },
      { property: "og:title", content: "VenturePrep" },
      { property: "og:description", content: "VenturePrep" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <h1 className="text-2xl font-semibold tracking-tight text-muted-foreground">
        VenturePrep
      </h1>
    </div>
  );
}
