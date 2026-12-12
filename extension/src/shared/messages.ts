// Messages between the side panel, the service worker and the content script.
export type ContentRequest =
  | { type: "gee:snapshot" }
  | { type: "gee:insert"; field_id: string; text: string }
  | { type: "gee:choose"; field_id: string; values: string[] }
  | { type: "gee:options"; field_id: string }
  | { type: "gee:highlight"; field_id: string }
  | { type: "gee:active" }
  | { type: "gee:pick" }
  | { type: "gee:watch"; on: boolean }
  | { type: "gee:ping" };

export type RuntimeEvent =
  | { type: "gee:fields-changed"; count: number }
  | { type: "gee:field-chosen"; tabId: number; frameId: number };
