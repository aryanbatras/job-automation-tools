const jsonBody = (schema: Record<string, unknown>) => ({
  required: true,
  content: { "application/json": { schema } },
});

const ok = (description: string) => ({ description, content: { "application/json": { schema: { type: "object" } } } });

const idParam = (name = "id") => ({
  name,
  in: "path",
  required: true,
  schema: { type: "string" },
});

export function openApiDocument() {
  return {
    openapi: "3.1.0",
    info: {
      title: "Job Automate control plane",
      version: "0.1.0",
      description:
        "Local-only API for job discovery, profile management, runs, applications, companies, and read-only WhatsApp ingestion.",
    },
    servers: [{ url: "http://127.0.0.1:4311" }],
    paths: {
      "/api/health": { get: { summary: "Health", responses: { "200": ok("Service status") } } },
      "/api/summary": { get: { summary: "Sidebar counts", responses: { "200": ok("Counts") } } },
      "/api/settings": {
        get: { summary: "Read settings", responses: { "200": ok("Settings") } },
        patch: { summary: "Patch settings", requestBody: jsonBody({ type: "object" }), responses: { "200": ok("Settings") } },
      },
      "/api/preflight": { get: { summary: "Profile preflight", responses: { "200": ok("Preflight report") } } },
      "/api/system": { get: { summary: "Doctor checks", responses: { "200": ok("Doctor") } } },
      "/api/system/doctor": { post: { summary: "Run doctor checks", responses: { "200": ok("Doctor") } } },
      "/api/profile": {
        get: { summary: "Read profile with completeness", responses: { "200": ok("Profile") } },
        put: { summary: "Replace profile", requestBody: jsonBody({ type: "object" }), responses: { "200": ok("Profile") } },
      },
      "/api/profile/resume": {
        get: { summary: "Read resume draft", responses: { "200": ok("Draft") } },
        post: {
          summary: "Upload and extract a resume",
          requestBody: { required: true, content: { "multipart/form-data": { schema: { type: "object", properties: { file: { type: "string", format: "binary" } } } } } },
          responses: { "200": ok("Extraction result") },
        },
      },
      "/api/profile/answers": {
        get: { summary: "List confirmed answers", responses: { "200": ok("Answers") } },
        post: { summary: "Add a confirmed answer", requestBody: jsonBody({ type: "object" }), responses: { "201": ok("Answer") } },
      },
      "/api/profile/answers/{id}": {
        patch: { summary: "Edit an answer", parameters: [idParam()], requestBody: jsonBody({ type: "object" }), responses: { "200": ok("Answer") } },
        delete: { summary: "Delete an answer", parameters: [idParam(), { name: "confirmed", in: "query", required: true, schema: { type: "string", enum: ["true"] } }], responses: { "200": ok("Deleted") } },
      },
      "/api/profile/gaps": { get: { summary: "Field gaps and pending answers", responses: { "200": ok("Gaps") } } },
      "/api/profile/suggestions": {
        get: { summary: "List suggestions", responses: { "200": ok("Suggestions") } },
        post: { summary: "Start a suggestion run", requestBody: jsonBody({ type: "object" }), responses: { "201": ok("Run") } },
      },
      "/api/profile/suggestions/{id}/accept": { post: { summary: "Accept a suggestion", parameters: [idParam()], responses: { "200": ok("Profile") } } },
      "/api/profile/suggestions/{id}/reject": { post: { summary: "Reject a suggestion", parameters: [idParam()], responses: { "200": ok("Suggestion") } } },
      "/api/jobs": {
        get: {
          summary: "List jobs",
          parameters: ["q", "status", "source", "company", "fit", "limit", "offset"].map((name) => ({ name, in: "query", schema: { type: "string" } })),
          responses: { "200": ok("Jobs") },
        },
        post: { summary: "Add or update a job", requestBody: jsonBody({ type: "object", required: ["url"] }), responses: { "201": ok("Job") } },
      },
      "/api/jobs/{id}": {
        get: { summary: "Read a job", parameters: [idParam()], responses: { "200": ok("Job") } },
        patch: { summary: "Patch a job", parameters: [idParam()], requestBody: jsonBody({ type: "object" }), responses: { "200": ok("Job") } },
        delete: { summary: "Delete a job", parameters: [idParam()], responses: { "200": ok("Deleted") } },
      },
      "/api/jobs/{id}/queue": { post: { summary: "Queue a job", parameters: [idParam()], requestBody: jsonBody({ type: "object" }), responses: { "200": ok("Job") } } },
      "/api/jobs/{id}/apply": { post: { summary: "Start a review or auto run for one job", parameters: [idParam()], requestBody: jsonBody({ type: "object" }), responses: { "201": ok("Run") } } },
      "/api/runs": {
        get: { summary: "List runs", parameters: ["status", "mode", "limit"].map((name) => ({ name, in: "query", schema: { type: "string" } })), responses: { "200": ok("Runs") } },
        post: { summary: "Start a run", requestBody: jsonBody({ type: "object", required: ["mode"] }), responses: { "201": ok("Run") } },
      },
      "/api/runs/{id}": { get: { summary: "Read a run", parameters: [idParam()], responses: { "200": ok("Run") } } },
      "/api/runs/{id}/stop": { post: { summary: "Stop a run", parameters: [idParam()], responses: { "200": ok("Run") } } },
      "/api/runs/{id}/resume": { post: { summary: "Resume a paused run", parameters: [idParam()], requestBody: jsonBody({ type: "object" }), responses: { "200": ok("Run") } } },
      "/api/runs/{id}/approve": { post: { summary: "Approve and submit one application", parameters: [idParam()], requestBody: jsonBody({ type: "object" }), responses: { "201": ok("Run") } } },
      "/api/runs/{id}/pause": { post: { summary: "Pause a run (MCP)", parameters: [idParam()], requestBody: jsonBody({ type: "object" }), responses: { "200": ok("Run") } } },
      "/api/runs/{id}/complete": { post: { summary: "Complete a run (MCP)", parameters: [idParam()], requestBody: jsonBody({ type: "object" }), responses: { "200": ok("Run") } } },
      "/api/runs/{id}/events": { get: { summary: "Run SSE stream", parameters: [idParam()], responses: { "200": { description: "text/event-stream" } } } },
      "/api/runs/{id}/log": { get: { summary: "Raw run log", parameters: [idParam()], responses: { "200": { description: "application/x-ndjson" } } } },
      "/api/applications": {
        get: { summary: "List applications with metrics", parameters: ["result", "source", "q", "limit"].map((name) => ({ name, in: "query", schema: { type: "string" } })), responses: { "200": ok("Applications") } },
      },
      "/api/applications/{id}": { get: { summary: "Read one application", parameters: [idParam()], responses: { "200": ok("Application") } } },
      "/api/applications/ingest": { post: { summary: "Append application records", requestBody: jsonBody({ type: "object", required: ["records"] }), responses: { "201": ok("Added") } } },
      "/api/applications/sync-tracker": { post: { summary: "Sync submitted applications to the tracker", responses: { "200": ok("Sync result") } } },
      "/api/tracker": {
        get: { summary: "List tracker entries", parameters: ["status", "source", "q"].map((name) => ({ name, in: "query", schema: { type: "string" } })), responses: { "200": ok("Tracker") } },
        post: { summary: "Create a tracker entry", requestBody: jsonBody({ type: "object" }), responses: { "201": ok("Entry") } },
      },
      "/api/tracker/{id}": {
        patch: { summary: "Update a tracker entry", parameters: [idParam()], requestBody: jsonBody({ type: "object" }), responses: { "200": ok("Entry") } },
        delete: { summary: "Delete a tracker entry", parameters: [idParam()], responses: { "200": ok("Deleted") } },
      },
      "/api/companies": {
        get: { summary: "List companies", responses: { "200": ok("Companies") } },
        post: { summary: "Add a company", requestBody: jsonBody({ type: "object", required: ["name"] }), responses: { "201": ok("Company") } },
      },
      "/api/companies/{id}": {
        get: { summary: "Read a company", parameters: [idParam()], responses: { "200": ok("Company") } },
        patch: { summary: "Patch a company", parameters: [idParam()], requestBody: jsonBody({ type: "object" }), responses: { "200": ok("Company") } },
        delete: { summary: "Delete a company", parameters: [idParam()], responses: { "200": ok("Deleted") } },
      },
      "/api/whatsapp": { get: { summary: "Read stored WhatsApp messages", responses: { "200": ok("Messages") } } },
      "/api/whatsapp/read": { post: { summary: "Start a read-only WhatsApp run", requestBody: jsonBody({ type: "object", required: ["channels"] }), responses: { "201": ok("Run") } } },
      "/api/whatsapp/messages/{id}/promote": { post: { summary: "Promote a message link to a job", parameters: [idParam()], requestBody: jsonBody({ type: "object" }), responses: { "201": ok("Job") } } },
      "/api/tasks/prepare": { post: { summary: "Prepare a reviewed browser task", requestBody: jsonBody({ type: "object", required: ["runId", "task"] }), responses: { "200": ok("Task") } } },
      "/api/tasks/whatsapp": { post: { summary: "Prepare the reviewed WhatsApp channel reader", requestBody: jsonBody({ type: "object", required: ["runId"] }), responses: { "200": ok("Task") } } },
      "/api/events": { get: { summary: "Global change stream", responses: { "200": { description: "text/event-stream" } } } },
      "/api/schema": { get: { summary: "This document", responses: { "200": ok("OpenAPI") } } },
    },
  };
}
