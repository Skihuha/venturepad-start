// ── Microphone permission for MyGee (opened from "Say it" the first time) ─────
// The recorder runs in an offscreen page, which can't show Chrome's question.
// This tab asks once for MyGee's own address; after that "Say it" works on every site.
import "./styles.css";

const msg = document.getElementById("msg")!;
const go = document.getElementById("go") as HTMLButtonElement;

async function ask() {
  go.disabled = true;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    msg.textContent = "Done. Go back to the form and press \"Say it\" again.";
    go.remove();
    setTimeout(() => window.close(), 1800);
  } catch (e) {
    const name = (e as DOMException)?.name;
    msg.textContent = name === "NotFoundError"
      ? "Chrome can't find a microphone. Plug one in, or check your computer's sound settings, then try again."
      : "Chrome didn't allow the microphone. Click the icon at the right of the address bar to allow it, then try again.";
    go.disabled = false;
  }
}
go.addEventListener("click", ask);
