import type { ScopePreset } from "@/app/api/scopePresetsApi";

/**
 * The scope namespace the backend derives from the application name
 * (services.SlugForApp): lowercase, spaces and dashes to underscores, other
 * symbols dropped, at most 32 characters.
 */
export function slugForApp(name: string): string {
  let out = "";
  for (const ch of name.toLowerCase()) {
    if (/[\p{L}\p{N}]/u.test(ch)) out += ch;
    else if ((ch === "_" || ch === "-" || /\s/.test(ch)) && out && !out.endsWith("_")) out += "_";
  }
  out = out.replace(/_+$/, "");
  return out.length > 32 ? out.slice(0, 32).replace(/_+$/, "") : out;
}

/** The scopes a preset creates for this application (services.ExpandPresetScopes). */
export function expandPresetScopes(preset: ScopePreset | undefined, slug: string): string[] {
  if (!preset) return [];
  return preset.scopes.flatMap(({ suffix }) => {
    const expanded = suffix.split("<app>").join(slug);
    if (expanded.includes("<resource>")) return [];
    return [slug && !expanded.startsWith(`${slug}:`) ? `${slug}:${expanded}` : expanded];
  });
}
