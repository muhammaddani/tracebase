/**
 * AI security guardrails for RAG prompt isolation and output sanitization.
 *
 * Mitigates OWASP LLM01 (Prompt Injection & Markdown Exfiltration),
 * OWASP LLM02 (Sensitive Information Disclosure), and LLM07 (System Prompt Leakage).
 */

const MARKDOWN_IMAGE_EXFIL_RE = /!\[[^\]]*\]\(\s*https?:\/\/[^)\s]+(?:\s+"[^"]*")?\s*\)/gi;

const SECRET_REDACTION_PATTERNS: RegExp[] = [
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_\-]{20,}\b/g,
  /\bAIza[0-9A-Za-z\-_]{35}\b/g,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
  /\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b/g,
  /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s]+:[^@\s]+@[^\s]+/gi,
];

/**
 * Neutralize XML-like closing tags so untrusted sources or user queries cannot
 * break out of prompt delimiters.
 */
export function escapeXmlTagContent(value: string): string {
  return value.replace(/<\/?(workspace_sources|user_question)\b[^>]*>/gi, (tag) =>
    tag.replace(/</g, "&lt;").replace(/>/g, "&gt;"),
  );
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
