// ── How founders reach a human ───────────────────────────────────────────────
// Set VITE_WHATSAPP_NUMBER (digits, with country code) in the frontend's environment to
// open a WhatsApp chat with the team. Until it is set, "Talk to a human" opens the
// VenturePrep WhatsApp channel — never a placeholder number.
import { WHATSAPP_CHANNEL } from "@/lib/this-week";

const NUMBER = ((import.meta.env.VITE_WHATSAPP_NUMBER as string | undefined) ?? "").replace(/\D/g, "");

export const HUMAN_CHAT_READY = NUMBER.length >= 9;
export const HUMAN_LINK = HUMAN_CHAT_READY
  ? `https://wa.me/${NUMBER}?text=${encodeURIComponent("Hi VenturePrep! I need help getting investor-ready.")}`
  : WHATSAPP_CHANNEL;
export const HUMAN_LABEL = HUMAN_CHAT_READY ? "Talk to a human on WhatsApp" : "VenturePrep on WhatsApp";
