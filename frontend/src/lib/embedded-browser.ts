// Google blocks OAuth inside embedded webviews ("disallowed_useragent"), which
// is what opens when someone taps a link inside WhatsApp, Instagram, Facebook,
// LinkedIn, X/Twitter, TikTok, Snapchat or Telegram. Detect those before
// starting Google sign-in, so we can tell the user to open a real browser.
const EMBEDDED_PATTERNS = [
  /FBAN|FBAV|FB_IAB|FBIOS/i, // Facebook / Messenger
  /Instagram/i,
  /WhatsApp/i,
  /LinkedInApp/i,
  /Twitter|TwitterAndroid/i,
  /musical_ly|TikTok|BytedanceWebview/i,
  /Snapchat/i,
  /Telegram/i,
  /\bLine\//i,
  /; wv\)/i, // generic Android WebView
];

export function isEmbeddedBrowser(userAgent: string = typeof navigator !== "undefined" ? navigator.userAgent : ""): boolean {
  return EMBEDDED_PATTERNS.some((re) => re.test(userAgent));
}

export const EMBEDDED_BROWSER_MESSAGE =
  "Google sign-in doesn't work inside in-app browsers (WhatsApp, Instagram, LinkedIn…). " +
  "Open this page in Chrome or Safari — tap ⋮ or the share icon and choose \"Open in browser\" — or sign in with email.";
