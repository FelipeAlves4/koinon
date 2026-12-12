import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("Next.js image cache directory (EACCES mkdir /app/.next/cache/images)", () => {
  const dockerfile = read("Dockerfile");
  const runtime = dockerfile.slice(dockerfile.indexOf("AS runtime"));
  it("exists in the image owned by node, mode 0755, created before the switch to the unprivileged user", () => {
    const install = runtime.indexOf("install -d -o node -g node -m 0755 /app/.next/cache");
    expect(install).toBeGreaterThan(-1);
    expect(install).toBeLessThan(runtime.lastIndexOf("USER node"));
  });
  it("never opens permissions wide and never runs as root", () => {
    expect(dockerfile).not.toMatch(/chmod\s+(-R\s+)?0?777|a\+w|o\+w/);
    expect(runtime).toMatch(/USER node\s+EXPOSE 3000/);
    expect(runtime.slice(runtime.lastIndexOf("USER node"))).not.toMatch(/USER root/);
  });
  it("matches the path the Compose files mount the cache volume on", () => {
    for (const f of ["deploy/homologation/compose.yaml", "docker-compose.production.yml"]) expect(read(f)).toContain("next-cache:/app/.next/cache");
  });
});
