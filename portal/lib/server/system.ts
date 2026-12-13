import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { dataDir, localDir, portalDir, root } from "./store";
import { pythonPath, runPreflight, storeScript } from "./preflight";

export interface DoctorCheck {
  id: string;
  label: string;
  status: "ok" | "warn" | "fail" | "unknown";
  detail: string;
}

const command = (file: string, args: string[], timeout = 5000) =>
  new Promise<string>((resolve) => {
    execFile(file, args, { cwd: root, timeout }, (error, stdout) => resolve(error ? "" : String(stdout).trim()));
  });

export function playwrightConfigured(): boolean {
  const candidates = [
    path.join(root, ".opencode", "opencode.json"),
    path.join(root, ".opencode", "opencode.jsonc"),
    path.join(process.env.HOME ?? "", ".config", "opencode", "opencode.json"),
    path.join(process.env.HOME ?? "", ".config", "opencode", "opencode.jsonc"),
    path.join(process.env.HOME ?? "", ".config", "opencode", "mcp-servers.json"),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.readFileSync(candidate, "utf8").includes('"playwright"')) return true;
    } catch {
      // Try the next config location.
    }
  }
  return false;
}

export async function doctor() {
  const preflight = await runPreflight();
  const [opencodeVersion, nodeVersion] = await Promise.all([
    command("opencode", ["--version"]),
    Promise.resolve(process.version),
  ]);
  const python = pythonPath();
  const pythonExists = python === "python3" || fs.existsSync(python);

  const checks: DoctorCheck[] = [
    { id: "node", label: "Node.js", status: "ok", detail: nodeVersion },
    {
      id: "python",
      label: "Python store",
      status: pythonExists && fs.existsSync(storeScript) ? "ok" : "fail",
      detail: fs.existsSync(storeScript) ? python : "profile_store.py missing",
    },
    {
      id: "preflight",
      label: "Profile preflight",
      status: preflight.status === "ready" ? "ok" : preflight.status === "blocked" ? "warn" : "fail",
      detail: preflight.status,
    },
    {
      id: "playwright",
      label: "Playwright MCP",
      status: playwrightConfigured() ? "ok" : "warn",
      detail: playwrightConfigured() ? "configured" : "not configured in .opencode/opencode.json",
    },
    {
      id: "opencode",
      label: "OpenCode",
      status: opencodeVersion ? "ok" : "warn",
      detail: opencodeVersion || "not found on PATH",
    },
  ];

  return {
    checks,
    paths: { dataDir, localDir, portalDir, root },
    versions: { node: nodeVersion, portal: "0.1.0" },
    preflight,
  };
}
