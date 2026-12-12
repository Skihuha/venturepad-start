import React, { useState } from "react";
import { createRoot } from "react-dom/client";
function App() {
  const [problem, setProblem] = useState("");
  const [submits, setSubmits] = useState(0);
  return (
    <form onSubmit={(e) => { e.preventDefault(); setSubmits(submits + 1); }}>
      <label htmlFor="rp">What problem do you solve?</label>
      <textarea id="rp" value={problem} onChange={(e) => setProblem(e.target.value)} />
      <p>React state length: <output id="state">{problem.length}</output></p>
      <p>Submits: <output id="submits">{submits}</output></p>
      <button type="submit">Submit</button>
    </form>
  );
}
createRoot(document.getElementById("root")).render(<App />);
