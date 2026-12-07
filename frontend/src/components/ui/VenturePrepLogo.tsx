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

const HEIGHT_CLASSES = {
  sm: "h-7 sm:h-8",
  md: "h-8 sm:h-10 md:h-11",
  lg: "h-10 sm:h-12 md:h-14",
};

export function VenturePrepLogo({ size = "md", className = "" }: Props) {
  const cls = cn("w-auto object-contain select-none shrink-0", HEIGHT_CLASSES[size], className);
  // Cropped to the mark (no empty margin); the dark-theme copy has light lettering.
  return (
    <>
      <img src="/ventureprep-logo.png" alt="VenturePrep" width={343} height={212} className={cn(cls, "dark:hidden")} />
      <img src="/ventureprep-logo-dark.png" alt="VenturePrep" width={343} height={212} className={cn(cls, "hidden dark:block")} />
    </>
  );
}
