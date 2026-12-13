import { assertEquals } from "jsr:@std/assert@1";
import { squash, unspace } from "./text-clean.ts";

Deno.test("letter-spaced deck headings are joined into their words", () => {
  assertEquals(unspace("T R A C T I O N : S I G N E D C U S T O M E R S $201,600 a year"), "TRACTION : SIGNED CUSTOMERS $201,600 a year");
  assertEquals(unspace("U N I T E C O N O M I C S : O N E F L I G H T Every route"), "UNIT ECONOMICS : ONE FLIGHT Every route");
  assertEquals(unspace("express courier PA R T N E R S H I P A G R E E M E N T JKIA"), "express courier PARTNERSHIP AGREEMENT JKIA");
  // normal text is left alone
  assertEquals(unspace("Hub 1 on 4 aircraft. I am a CEO. A I is"), "Hub 1 on 4 aircraft. I am a CEO. A I is");
  // a run whose words Gee doesn't know stays joined (still searchable)
  assertEquals(unspace("Q W X Z V B"), "QWXZVB");
  assertEquals(squash("SIGNED  Customers!"), "signedcustomers");
});
