/**
 * AI security guardrails for RAG prompt isolation and output sanitization.
 *
 * Mitigates OWASP LLM01 (Prompt Injection & Markdown Exfiltration),
 * OWASP LLM02 (Sensitive Information Disclosure), and LLM07 (System Prompt Leakage).
 */

// Consuming every leading "!" stops a leftover one from turning the replacement text into an image.
const MARKDOWN_IMAGE_EXFIL_RE = /!+\[[^\]]*\]\(\s*https?:\/\/[^)\s]+(?:\s+"[^"]*")?\s*\)/gi;

// A key without its END line, as in a truncated answer, is redacted up to the end of the text.
const PRIVATE_KEY_RE =
  /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----|$)/g;

const SECRET_REDACTION_PATTERNS: RegExp[] = [
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_\-]{20,}\b/g,
  /\bAIza[0-9A-Za-z\-_]{35}\b/g,
  PRIVATE_KEY_RE,
  /\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b/g,
  /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s]+:[^@\s]+@[^\s]+/gi,
];

/**
 * Neutralize the XML-like tags that delimit the prompt, even malformed ones, so untrusted sources
 * or user queries cannot open or close a block.
 */
export function escapeXmlTagContent(value: string): string {
  return value.replace(/<[\s/]*(?:workspace_sources|user_question|source)\b[^>]*>?/gi, (tag) =>
    tag.replace(/</g, "&lt;").replace(/>/g, "&gt;"),
  );
}

/**
 * Prepare untrusted text for the prompt. Characters that people cannot see can carry instructions
 * to the model. They are removed first, because they could also split a tag name.
 */
export function sanitizePromptText(value: string): string {
  const visible = value
    .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "")
    .replace(/[^\P{Cc}\t\n]/gu, " ");
  return escapeXmlTagContent(visible);
}

/** Like `sanitizePromptText`, and keeps an untrusted document title on one line. */
export function sanitizePromptTitle(value: string): string {
  return sanitizePromptText(value).replace(/\s+/g, " ").trim();
}

/**
 * Sanitize final assistant output by stripping external Markdown tracking images
 * and redacting high-risk secret patterns before rendering or persistence.
 */
export function sanitizeGroundedOutput(text: string): string {
  let sanitized = text.replace(MARKDOWN_IMAGE_EXFIL_RE, "[image removed by security policy]");
  for (const pattern of SECRET_REDACTION_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[REDACTED]");
  }
  return sanitized;
}

// The two patterns above that can contain whitespace, each with a test for text that has begun to
// match but is not complete yet. Every other pattern matches within a single word.
const MULTI_WORD_START_RE = /!+\[|-----BEGIN/g;
const COMPLETE_IMAGE_RE = new RegExp(MARKDOWN_IMAGE_EXFIL_RE.source, "iy");
const PARTIAL_IMAGE_RE = /!+\[[^\]]*(?:\](?:\(\s*[^)\s]*(?:\s+(?:"[^"]*(?:"\s*)?)?)?)?)?$/y;
const COMPLETE_KEY_RE = new RegExp(PRIVATE_KEY_RE.source.replace("|$)", ")"), "y");
const PARTIAL_KEY_RE =
  /-----BEGIN(?:[ A-Z0-9]*-{0,5}$| (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----)/y;

function matchEnd(pattern: RegExp, text: string, start: number) {
  pattern.lastIndex = start;
  return pattern.test(text) ? pattern.lastIndex : null;
}

/**
 * Length of the leading part of `text` that later text cannot change the sanitizing of. It ends at
 * a word boundary, and never inside a complete or possibly unfinished multi-word match.
 */
function settledLength(text: string) {
  const spans = [...text.matchAll(MULTI_WORD_START_RE)].map(({ index }) => ({
    start: index,
    end:
      matchEnd(COMPLETE_IMAGE_RE, text, index) ??
      matchEnd(COMPLETE_KEY_RE, text, index) ??
      (matchEnd(PARTIAL_IMAGE_RE, text, index) || matchEnd(PARTIAL_KEY_RE, text, index)
        ? Infinity
        : index),
  }));

  let length = text.search(/\S*$/);
  for (;;) {
    const crossed = spans.find((span) => span.start < length && length < span.end);
    if (!crossed) return length;
    length = text.slice(0, crossed.start).search(/\S*$/);
  }
}

/**
 * Sanitize model output that arrives in pieces. A secret can be split across pieces, so text is
 * held back until it is settled. All returned text joined together equals `sanitizeGroundedOutput`
 * of all the input.
 */
export function createStreamSanitizer() {
  let pending = "";
  return {
    /** Add a piece and get the text that is now safe to send, possibly none. */
    push(piece: string) {
      pending += piece;
      const length = settledLength(pending);
      const settled = pending.slice(0, length);
      pending = pending.slice(length);
      return sanitizeGroundedOutput(settled);
    },
    /** Get the remaining text once the input is complete. */
    finish() {
      const rest = pending;
      pending = "";
      return sanitizeGroundedOutput(rest);
    },
  };
}
