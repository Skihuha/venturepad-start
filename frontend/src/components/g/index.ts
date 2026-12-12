// Gee, the fundraising scout: reusable pieces. Copy in content/g-copy.ts,
// persona in config/g-persona.ts, timings in config/g-motion.ts.
export { GCharacter, type GPose, type GSize, type GAnimation, type GReactionMove } from "./GCharacter";
export { GAvatar } from "./GAvatar";
export { GSpeechBubble } from "./GSpeechBubble";
export { GLoading, loadingPhase } from "./GLoading";
export { GReaction, gMoveFor } from "./GReaction";
export { GGuidePanel, AskGButton, guideForPath } from "./GGuidePanel";
export { GContextualHelp } from "./GContextualHelp";
export { GEmptyState, GErrorState, GSuccessState } from "./GStates";
