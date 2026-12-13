import { recordPosts, type FinderPost } from "@/lib/server/job-finder";
import { tryGetRun } from "@/lib/server/runs";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    const posts: FinderPost[] = Array.isArray(input.posts) ? (input.posts as FinderPost[]) : [];
    if (posts.length > 200) throw new StoreError(413, "too_many_posts");
    const runId = input.runId ? String(input.runId) : null;
    // The run config holds the negatives the person chose. They apply even
    // when the agent forgets to repeat them in the tool call.
    const run = runId ? tryGetRun(runId) : null;
    const result = recordPosts({
      keyword: String(input.keyword ?? ""),
      posts,
      sinceDays: input.sinceDays === undefined ? undefined : Number(input.sinceDays),
      limit: input.limit === undefined ? undefined : Number(input.limit),
      runId,
      keywords:
        Array.isArray(input.keywords) && input.keywords.length
          ? input.keywords.map(String)
          : run?.config.keywords,
      excludeWords:
        Array.isArray(input.excludeWords) && input.excludeWords.length
          ? input.excludeWords.map(String)
          : run?.config.excludeWords,
    });
    publishChange("job", result.markdown);
    return json(result, { status: 200 });
  });
}
