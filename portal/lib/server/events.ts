export type ChangeKind =
  | "run"
  | "job"
  | "application"
  | "profile"
  | "settings"
  | "company"
  | "whatsapp"
  | "suggestion"
  | "email"
  | "chat";

export interface Change {
  kind: ChangeKind;
  id: string;
  at: string;
}

type Listener = (change: Change) => void;

const globalStore = globalThis as unknown as { __jobAutomateListeners?: Set<Listener> };
const listeners = (globalStore.__jobAutomateListeners ??= new Set<Listener>());

export function subscribeChanges(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function publishChange(kind: ChangeKind, id: string) {
  const change: Change = { kind, id, at: new Date().toISOString() };
  for (const listener of listeners) {
    try {
      listener(change);
    } catch {
      // A broken stream must not break the write that triggered it.
    }
  }
  return change;
}

export function sseResponse(handler: (send: (event: string, data: unknown) => void) => () => void) {
  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      send("ready", { at: new Date().toISOString() });
      const keepAlive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keep-alive\n\n"));
        } catch {
          clearInterval(keepAlive);
        }
      }, 15_000);
      const unsubscribe = handler(send);
      cleanup = () => {
        clearInterval(keepAlive);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      };
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
