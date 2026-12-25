import { cn } from "@/lib/utils";
import { getClassBackground, type ClassBackgroundId } from "@/lib/class-backgrounds";

const solidTones: Record<ClassBackgroundId, string> = {
  emerald: "#123c30",
  ocean: "#12364f",
  sunset: "#51262b",
  violet: "#2f2756",
  amber: "#47371b",
  slate: "#202a35",
};

/**
 * Decorative class background layer. A flat deep tone keeps white text clear
 * without gradients or glow. Put it inside a relatively positioned container
 * with `overflow-hidden`; content should sit above it with z-10.
 */
export default function ClassBackdrop({
  background,
  className,
  overlayClassName,
}: {
  background?: string | null;
  className?: string;
  overlayClassName?: string;
}) {
  const preset = getClassBackground(background);

  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        className,
        overlayClassName
      )}
      style={{ backgroundColor: solidTones[preset.id] }}
    />
  );
}
