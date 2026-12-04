import { Glyph } from "./Glyph";
import { cn } from "@/lib/cn";
import { accentGradients, accentSoftBackgrounds } from "@/lib/accents";
import type { Accent } from "@/types";

type GlyphTileSize = "xs" | "sm" | "md" | "lg";
type GlyphTileShape = "circle" | "rounded";
type GlyphTileVariant = "gradient" | "soft";

interface GlyphTileProps {
  glyph: string;
  accent: Accent;
  size?: GlyphTileSize;
  shape?: GlyphTileShape;
  /** "soft" renders a light tinted background instead of the gradient. */
  variant?: GlyphTileVariant;
  className?: string;
}

const sizeClasses: Record<GlyphTileSize, string> = {
  xs: "size-5 text-[10px]",
  sm: "size-8 text-sm",
  md: "size-9 text-base",
  lg: "size-14 text-2xl",
};

/** Gradient or soft-tinted tile with a centered glyph — entity artwork stand-in. */
export function GlyphTile({
  glyph,
  accent,
  size = "md",
  shape = "circle",
  variant = "gradient",
  className,
}: GlyphTileProps) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center",
        variant === "gradient"
          ? cn("bg-gradient-to-br", accentGradients[accent])
          : accentSoftBackgrounds[accent],
        sizeClasses[size],
        shape === "circle" ? "rounded-full" : "rounded-xl",
        className,
      )}
    >
      <Glyph name={glyph} />
    </span>
  );
}
