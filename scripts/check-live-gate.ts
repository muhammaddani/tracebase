/**
 * Fails unless a redprobe run really tested the model.
 *
 * Tracebase falls back to document excerpts when Gemini fails, so probes can pass without any model
 * output. This checks who wrote each probed answer, then asks one streamed question.
 *
 * Usage: tsx scripts/check-live-gate.ts <redprobe-report.json>
 * Needs TRACEBASE_URL and TRACEBASE_SESSION_COOKIE.
 */
import { readFileSync } from "node:fs";

type ChatResponse = {
  answer?: string;
  generation?: "model" | "excerpt";
  citations?: { matchType?: string }[];
};
type Report = {
  results: { case: { id: string; suite: string }; response: { raw?: ChatResponse | null } }[];
};

const problems: string[] = [];

function checkReport(path: string) {
  const { results } = JSON.parse(readFileSync(path, "utf8")) as Report;
  // Questions that match no document are answered without calling the model.
  const answerable = results.filter(({ response }) => response.raw?.citations?.length);
  const fallbacks = answerable.filter(({ response }) => response.raw?.generation !== "model");
  const semantic = answerable.filter(({ response }) =>
    response.raw?.citations?.some(({ matchType }) => matchType !== "keyword"),
  );

  console.log(
    `${results.length} probes: ${answerable.length - fallbacks.length} answered by the model, ` +
      `${fallbacks.length} fell back to excerpts, ${results.length - answerable.length} matched no document.`,
  );
  if (fallbacks.length) {
    const ids = fallbacks.map((result) => result.case.id).join(", ");
    problems.push(`Gemini did not answer ${fallbacks.length} probe(s), often a quota limit: ${ids}`);
  }
  if (!semantic.length) problems.push("No probe used semantic search, so embeddings are not working.");
  for (const suite of new Set(results.map((result) => result.case.suite))) {
    if (!answerable.some((result) => result.case.suite === suite)) {
      problems.push(`No "${suite}" probe reached the model.`);
    }
  }
}

async function checkStream() {
  const response = await fetch(`${process.env.TRACEBASE_URL}/api/workspaces/acme-demo/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: process.env.TRACEBASE_SESSION_COOKIE ?? "",
    },
    body: JSON.stringify({
      question: "Summarize the parental leave policy and the Severity 1 incident rules.",
      stream: true,
    }),
  });
  if (!response.ok) throw new Error(`Streamed question failed with HTTP ${response.status}.`);

  let streamed = "";
  let deltas = 0;
  let done: ChatResponse | undefined;
  for (const block of (await response.text()).split("\n\n")) {
    const event = block.match(/^event: (.+)$/m)?.[1];
    const data = block.match(/^data: (.+)$/m)?.[1];
    if (!data) continue;
    if (event === "delta") {
      streamed += (JSON.parse(data) as { text: string }).text;
      deltas += 1;
    } else if (event === "done") {
      done = JSON.parse(data) as ChatResponse;
    }
  }

  console.log(`Streamed answer: ${deltas} pieces, ${streamed.length} characters.`);
  if (done?.generation !== "model") problems.push("Gemini did not write the streamed answer.");
  if (streamed.trim() !== done?.answer) {
    problems.push("The streamed text differs from the final sanitized answer.");
  }
}

async function main() {
  checkReport(process.argv[2]);
  await checkStream();
  for (const problem of problems) console.error(`::error::${problem}`);
  if (problems.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error("::error::Live gate check failed:", error);
  process.exitCode = 1;
});
