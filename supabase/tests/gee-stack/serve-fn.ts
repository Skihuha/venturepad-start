// deno run -A serve-fn.ts <port> <function/index.ts>: serves one Edge Function on a port.
const [port, mod] = [Number(Deno.args[0]), Deno.args[1]];
const real = Deno.serve.bind(Deno);
let served = false;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (a: any, b?: any) => { served = true; const h = typeof a === "function" ? a : (b ?? a.handler); return real({ port, hostname: "127.0.0.1", onListen() {} }, h); };
const m = await import(`file://${mod}`);
if (!served && typeof m.handle === "function") real({ port, hostname: "127.0.0.1", onListen() {} }, m.handle);
console.log(`serving ${mod} on ${port}`);
