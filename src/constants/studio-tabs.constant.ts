export const editorTabs = ["material", "guion", "voz", "imagenes", "montaje"] as const;

export function editorTab(value?: string | null) {
  if (value === "revision_audio") return "voz";
  if (value === "assets") return "imagenes";
  if (value === "callouts" || value === "render") return "montaje";
  return editorTabs.find((tab) => tab === value) ?? "material";
}
