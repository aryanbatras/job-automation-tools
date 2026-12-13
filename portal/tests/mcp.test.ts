import { spawn } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const server = path.resolve(here, "..", "mcp", "server.mjs");

function rpc(env: Record<string, string>, requests: Record<string, unknown>[]) {
  return new Promise<{ code: number | null; replies: Record<string, unknown>[]; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, [server], {
      env: { ...process.env, JOB_PORTAL_AUTOSTART: "0", JOB_PORTAL_URL: "http://127.0.0.1:1", ...env },
      stdio: ["pipe", "pipe", "pipe"],
    });
    const replies: Record<string, unknown>[] = [];
    let stderr = "";
    readline.createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        replies.push(JSON.parse(line));
      } catch {
        // Ignore a non-JSON line; the protocol replies are JSON.
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    for (const request of requests) child.stdin.write(`${JSON.stringify(request)}\n`);
    child.stdin.end();
    child.on("close", (code) => resolve({ code, replies, stderr }));
  });
}

describe("mcp server", () => {
  it("refuses a non-loopback portal url", async () => {
    const result = await rpc({ JOB_PORTAL_URL: "http://evil.example:4311" }, []);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("non-loopback");
  });

  it("answers initialize and publishes every tool", async () => {
    const result = await rpc({}, [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
    ]);
    const init = result.replies.find((reply) => reply.id === 1) as
      | { result: { serverInfo: { name: string } } }
      | undefined;
    expect(init?.result.serverInfo.name).toBe("job-automation");

    const list = result.replies.find((reply) => reply.id === 2) as
      | { result: { tools: { name: string; inputSchema: { type: string } }[] } }
      | undefined;
    const names = (list?.result.tools ?? []).map((tool) => tool.name);
    expect(names).toContain("prepare_task");
    expect(names).toContain("record_application");
    expect(names).toContain("complete_run");
    expect(names).toContain("prepare_whatsapp_task");
    expect(names).toContain("queue_jobs");
    expect(names).toContain("next_search_step");
    expect(names).toContain("advance_search_cursor");
    expect(names).toContain("list_cursors");
    expect(names).toContain("get_cursor");
    expect(names).toContain("record_tracker_count");
    expect(names).toContain("list_email_drafts");
    expect(names).toContain("send_email");
    expect(names).toContain("prepare_gmail_task");
    expect(names).toContain("record_email_sent");
    expect(names).toHaveLength(33);
    expect(list?.result.tools.every((tool) => tool.inputSchema.type === "object")).toBe(true);
  });
});
