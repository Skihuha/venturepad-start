/**
 * VenturePrepLogo
 *
 * Renders the VenturePrep brand image logo (with giraffe).
 *
 * Usage:
 *   <VenturePrepLogo />              — default size
 *   <VenturePrepLogo size="lg" />    — larger (nav headings, auth)
 *   <VenturePrepLogo size="sm" />    — smaller (compact bars)
 */

import { cn } from "@/lib/utils";

interface Props {
  /** "sm" | "md" (default) | "lg" */
  size?: "sm" | "md" | "lg";
  className?: string;
}

// Bigger than before (was 32-44px in the bars): the giraffe makes the image tall,
// so the wordmark itself is only about half the height shown here.
const HEIGHT_CLASSES = {
  sm: "h-10",
  md: "h-14",
  lg: "h-20 sm:h-24",
};

export function VenturePrepLogo({ size = "md", className = "" }: Props) {
  const cls = cn("w-auto object-contain select-none shrink-0", HEIGHT_CLASSES[size], className);
  // Cropped to the mark (no empty margin); the dark-theme copy has light lettering.
  return (
    <>
      <img src="/ventureprep-logo.png" alt="VenturePrep" width={331} height={200} className={cn(cls, "dark:hidden")} />
      <img src="/ventureprep-logo-dark.png" alt="VenturePrep" width={331} height={200} className={cn(cls, "hidden dark:block")} />
    </>
  );
}
