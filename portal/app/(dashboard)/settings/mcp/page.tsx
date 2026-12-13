import fs from "node:fs";
import path from "node:path";
import { listRuns } from "@/lib/server/runs";
import { playwrightConfigured } from "@/lib/server/system";
import { root } from "@/lib/server/store";
import { McpSettings } from "@/components/mcp-settings";

export const dynamic = "force-dynamic";

function hasConfigEntry(needle: string): boolean {
  const candidates = [
    path.join(root, ".opencode", "opencode.json"),
    path.join(root, ".opencode", "opencode.jsonc"),
    path.join(process.env.HOME ?? "", ".config", "opencode", "opencode.json"),
    path.join(process.env.HOME ?? "", ".config", "opencode", "opencode.jsonc"),
  ];
  return candidates.some((candidate) => {
    try {
      return fs.readFileSync(candidate, "utf8").includes(`"${needle}"`);
    } catch {
      return false;
    }
  });
}

export default function SettingsMcpPage() {
  const runs = listRuns({ limit: 5 });
  const mcp = {
    playwright: {
      configured: playwrightConfigured(),
      agent: fs.existsSync(path.join(root, ".opencode", "agents", "job-runner.md")),
    },
    server: {
      configured: hasConfigEntry("job-automation"),
      file: fs.existsSync(path.join(root, "portal", "mcp", "server.mjs")),
    },
    recent: runs.map((run) => {
      const last = [...run.events].reverse().find((event) => event.level !== "info" || event.type === "message");
      return {
        id: run.id,
        mode: run.mode,
        status: run.status,
        browserNote: run.error?.message ?? last?.message ?? run.summary ?? "no browser note",
      };
    }),
  };

  return (
    <section aria-labelledby="settings-mcp" className="space-y-3">
      <h2 id="settings-mcp" className="text-title font-semibold">
        MCP
      </h2>
      <McpSettings status={mcp} />
    </section>
  );
}
