import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import readline from "node:readline";
import { dataPath, root } from "./store";

/**
 * Portal-owned Playwright MCP connection to the user's Chrome extension.
 * The queue runs reviewed task files through it, so sending needs no model.
 */
type Json = Record<string, unknown>;

interface Pending {
  resolve: (value: Json) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export class BrowserBridge {
  private child: ChildProcessWithoutNullStreams | null = null;
  private reader: readline.Interface | null = null;
  private pending = new Map<number, Pending>();
  private nextId = 1;
  private ready: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private log: fs.WriteStream | null = null;
  lastError = "";

  private logLine(line: string) {
    try {
      this.log ??= fs.createWriteStream(dataPath("email-browser.log"), { flags: "a", mode: 0o600 });
      this.log.write(`${new Date().toISOString()} ${line}\n`);
    } catch {
      // Logging must never block a send.
    }
  }

  private start() {
    if (this.child) return;
    const child = spawn(
      "npx",
      ["-y", "@playwright/mcp@latest", "--extension", "--background", "--cdp-timeout", "120000"],
      { cwd: root, env: { ...process.env, NO_COLOR: "1" }, stdio: ["pipe", "pipe", "pipe"] },
    );
    this.child = child;
    this.reader = readline.createInterface({ input: child.stdout });
    this.reader.on("line", (line) => this.onLine(line));
    child.stderr.on("data", (chunk: Buffer) => this.logLine(`[stderr] ${chunk.toString("utf8").trim()}`));
    child.on("exit", (code) => {
      this.logLine(`[exit] ${code ?? "signal"}`);
      this.failAll(new Error("browser_bridge_exited"));
      this.child = null;
      this.reader?.close();
      this.reader = null;
      this.ready = null;
    });
    this.ready = this.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "job-automate-portal", version: "1" },
    }, 120_000).then(() => {
      this.notify("notifications/initialized");
    });
  }

  private onLine(line: string) {
    let payload: Json;
    try {
      payload = JSON.parse(line) as Json;
    } catch {
      return;
    }
    const id = Number(payload.id);
    if (!id || !this.pending.has(id)) return;
    const entry = this.pending.get(id)!;
    this.pending.delete(id);
    clearTimeout(entry.timer);
    if (payload.error) entry.reject(new Error(String((payload.error as Json).message ?? "mcp_error")));
    else entry.resolve((payload.result ?? {}) as Json);
  }

  private failAll(error: Error) {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(error);
    }
    this.pending.clear();
  }

  private send(message: Json) {
    if (!this.child?.stdin.writable) throw new Error("browser_bridge_not_started");
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  private request(method: string, params: Json, timeoutMs = 300_000): Promise<Json> {
    const id = this.nextId++;
    return new Promise<Json>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`mcp_timeout_${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.send({ jsonrpc: "2.0", id, method, params });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private notify(method: string) {
    try {
      this.send({ jsonrpc: "2.0", method });
    } catch {
      // The exit handler resets state.
    }
  }

  private async connect() {
    if (!this.child) this.start();
    await this.ready;
  }

  async warm() {
    this.queue = this.queue.then(() => this.connect()).catch(() => {});
    await this.queue;
  }

  async runTask(filename: string): Promise<{ status: string; result: Json }> {
    if (!/^email\/tasks\/[A-Za-z0-9._-]+\.js$/.test(filename)) throw new Error("invalid_task_file");
    const work = this.queue.then(async () => {
      await this.connect();
      const response = await this.request("tools/call", {
        name: "browser_run_code_unsafe",
        arguments: { filename },
      });
      const content = Array.isArray(response.content) ? (response.content as Json[]) : [];
      const text = content
        .filter((item) => item.type === "text")
        .map((item) => String(item.text ?? ""))
        .join("\n");
      if (response.isError) {
        this.lastError = text.slice(0, 300);
        throw new Error(/did not connect|extension/i.test(text) ? "browser_not_connected" : "browser_task_failed");
      }
      const match = text.match(/### Result\n([\s\S]*?)(?:\n### |$)/);
      if (!match) throw new Error("browser_result_missing");
      let result: Json;
      try {
        result = JSON.parse(match[1].trim()) as Json;
      } catch {
        throw new Error("browser_result_invalid");
      }
      return { status: String(result.status ?? ""), result };
    });
    this.queue = work.catch(() => {});
    return work;
  }

  dispose() {
    try {
      this.child?.kill("SIGTERM");
    } catch {
      // Already gone.
    }
    this.log?.end();
    this.log = null;
  }
}

const store = globalThis as unknown as { __emailBrowser?: BrowserBridge };

export function emailBrowser(): BrowserBridge {
  store.__emailBrowser ??= new BrowserBridge();
  return store.__emailBrowser;
}

/** Start the browser connection early so Chrome can show its approval tab. */
export function ensureEmailBrowser() {
  return emailBrowser().warm();
}

export function closeEmailBrowser() {
  store.__emailBrowser?.dispose();
  store.__emailBrowser = undefined;
}
