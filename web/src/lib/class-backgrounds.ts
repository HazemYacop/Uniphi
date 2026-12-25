export type ClassBackgroundId =
  | "emerald"
  | "ocean"
  | "sunset"
  | "violet"
  | "amber"
  | "slate";

export type ClassBackgroundPreset = {
  id: ClassBackgroundId;
  label: string;
  gradient: string;
  orbA: string;
  orbB: string;
};

export const CLASS_BACKGROUNDS: ClassBackgroundPreset[] = [
  {
    id: "emerald",
    label: "Emerald",
    gradient: "linear-gradient(135deg, #0f3d2e 0%, #1f6f54 45%, #5cbf94 100%)",
    orbA: "#34d399",
    orbB: "#0ea5e9",
  },
  {
    id: "ocean",
    label: "Ocean",
    gradient: "linear-gradient(135deg, #0c2e4a 0%, #155e8a 45%, #52b6e8 100%)",
    orbA: "#38bdf8",
    orbB: "#6366f1",
  },
  {
    id: "sunset",
    label: "Sunset",
    gradient: "linear-gradient(135deg, #5a1e2a 0%, #b8483f 45%, #f2a65a 100%)",
    orbA: "#fb7185",
    orbB: "#facc15",
  },
  {
    id: "violet",
    label: "Violet",
    gradient: "linear-gradient(135deg, #2e1a52 0%, #5b34a8 45%, #a78bfa 100%)",
    orbA: "#c084fc",
    orbB: "#60a5fa",
  },
  {
    id: "amber",
    label: "Amber",
    gradient: "linear-gradient(135deg, #4a3008 0%, #a16207 45%, #f4c430 100%)",
    orbA: "#fbbf24",
    orbB: "#fb923c",
  },
  {
    id: "slate",
    label: "Slate",
    gradient: "linear-gradient(135deg, #1b2430 0%, #3c4b5e 45%, #8ba0b8 100%)",
    orbA: "#94a3b8",
    orbB: "#64748b",
  },
];

const BACKGROUND_BY_ID = new Map(
  CLASS_BACKGROUNDS.map((preset) => [preset.id, preset] as const)
);

export function isClassBackgroundId(value: string): value is ClassBackgroundId {
  return BACKGROUND_BY_ID.has(value as ClassBackgroundId);
}

export function getClassBackground(value: string | null | undefined) {
  const id = value && isClassBackgroundId(value) ? value : "emerald";
  return BACKGROUND_BY_ID.get(id) ?? CLASS_BACKGROUNDS[0];
}
