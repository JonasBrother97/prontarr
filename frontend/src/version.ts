export function manifestVersion(manifest: string): string {
  for (const line of manifest.split("\n")) {
    const match = /^\.version = "([^"]+)",$/.exec(line.trim());
    if (match) return match[1];
  }
  throw new Error("Missing version in build.zig.zon");
}
