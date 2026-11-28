import { lookup } from "node:dns/promises";
import net from "node:net";

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 12_000;

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  const mappedV4 = normalized.startsWith("::ffff:") ? normalized.slice(7) : null;
  const target = mappedV4 && net.isIPv4(mappedV4) ? mappedV4 : normalized;

  if (net.isIPv4(target)) {
    const parts = target.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(target)) {
    if (target === "::" || target === "::1") return true;
    if (target.startsWith("fc") || target.startsWith("fd")) return true; // Unique local
    if (
      target.startsWith("fe8") ||
      target.startsWith("fe9") ||
      target.startsWith("fea") ||
      target.startsWith("feb")
    ) {
      return true; // Link-local
    }
    if (target.startsWith("ff")) return true; // Multicast
    return false;
  }

  return true;
}

export function validateExternalUrlSyntax(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Enter a valid http:// or https:// URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not allowed.");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error("Private or local network URLs are not allowed.");
  }

  const strippedHost = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (net.isIP(strippedHost) && isPrivateOrReservedIp(strippedHost)) {
    throw new Error("Private or reserved IP addresses are not allowed.");
  }

  return parsed;
}

async function assertResolvesToPublicIp(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error("Private or reserved IP addresses are not allowed.");
    }
    return;
  }
  const records = await lookup(host, { all: true });
  if (!records.length) {
    throw new Error("Could not resolve target hostname.");
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error("Target URL resolves to a private or reserved network address.");
    }
  }
}

function decodeHtmlEntities(input: string) {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

export function extractTextFromHtml(html: string): { title: string | null; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, " ").trim().slice(0, 140) || null
    : null;

  const cleaned = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ")
    .replace(/<(nav|footer|aside)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|section|article|li|h[1-6]|tr|blockquote|br)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const text = decodeHtmlEntities(cleaned)
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { title, text };
}

export async function fetchPublicUrlContent(rawUrl: string): Promise<{
  finalUrl: string;
  title: string;
  text: string;
}> {
  let currentUrl = validateExternalUrlSyntax(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertResolvesToPublicIp(currentUrl);

    const response = await fetch(currentUrl.toString(), {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": "TracebaseKnowledgeBot/1.0 (+https://github.com/muhammaddani/tracebase)",
        Accept: "text/html, text/plain, text/markdown;q=0.9",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error("Too many redirects while fetching URL.");
      }
      currentUrl = validateExternalUrlSyntax(new URL(location, currentUrl).toString());
      continue;
    }

    if (!response.ok) {
      throw new Error(`Target URL returned HTTP ${response.status}.`);
    }

    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
    const isHtml = contentType.includes("text/html") || contentType.includes("application/xhtml");
    const isPlain = contentType.includes("text/plain") || contentType.includes("text/markdown");
    if (!isHtml && !isPlain) {
      throw new Error("URL must return an HTML, Markdown, or plain-text page.");
    }

    const contentLength = Number(response.headers.get("content-length") ?? "0");
    if (contentLength > MAX_IMPORT_BYTES) {
      throw new Error("Target page exceeds the 2 MB import size limit.");
    }

    const rawBytes = Buffer.from(await response.arrayBuffer());
    if (rawBytes.byteLength > MAX_IMPORT_BYTES) {
      throw new Error("Target page exceeds the 2 MB import size limit.");
    }

    const body = rawBytes.toString("utf8");
    const fallbackTitle = `${currentUrl.hostname}${currentUrl.pathname === "/" ? "" : currentUrl.pathname}`
      .replace(/[^\w.-]+/g, "-")
      .slice(0, 120);

    if (isHtml) {
      const { title, text } = extractTextFromHtml(body);
      return {
        finalUrl: currentUrl.toString(),
        title: title ? `${title}.md` : `${fallbackTitle || "imported-page"}.md`,
        text,
      };
    }

    return {
      finalUrl: currentUrl.toString(),
      title: `${fallbackTitle || "imported-page"}.txt`,
      text: body.replace(/\u0000/g, "").trim(),
    };
  }

  throw new Error("Could not fetch URL.");
}
