/* ============================================================
   ClaudeClient: the only file that talks to the Anthropic API
   and the only one that reads the API key. The key comes from
   the ANTHROPIC_API_KEY environment variable (a .env file that
   git ignores, or Render's dashboard), never from the page or
   the repository, and it is never logged or sent to the page.
   ExplainService calls it; tests pass a fake in its place.
   ============================================================ */

const Anthropic = require("@anthropic-ai/sdk");

const MODEL = "claude-opus-5-5";
const MAX_TOKENS = 4000;     // the answer is a few sentences; this leaves room for the model's thinking
const TIMEOUT_MS = 30_000;   // give up on a slow answer instead of leaving the button spinning

/* A client with one method, explain({ system, prompt }), resolving to the answer's text, or null
   when Claude declines or says nothing. Returns null when no key is set, so the app still runs. */
function createClaudeClient({ apiKey = process.env.ANTHROPIC_API_KEY } = {}) {
  if (!apiKey) return null;
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });

  return {
    async explain({ system, prompt }) {
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        output_config: { effort: "low" },
        /* if a safety check declines by mistake, Anthropic retries on a fallback model in the same call */
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system,
        messages: [{ role: "user", content: prompt }],
      });
      if (response.stop_reason === "refusal") return null;
      const text = response.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("")
        .trim();
      return text || null;
    },
  };
}

module.exports = { createClaudeClient, MODEL };
