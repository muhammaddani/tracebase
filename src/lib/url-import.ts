import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 12_000;

// Only 2000::/3 is public IPv6. That leaves out loopback, private and link-local addresses, and
// the forms that embed an IPv4 address, such as ::ffff:127.0.0.1.
const GLOBAL_IPV6 = new net.BlockList();
GLOBAL_IPV6.addSubnet("2000::", 3, "ipv6");
const SPECIAL_IPV6 = new net.BlockList();
SPECIAL_IPV6.addSubnet("2001::", 23, "ipv6"); // Protocol assignments, including Teredo
SPECIAL_IPV6.addSubnet("2001:db8::", 32, "ipv6"); // Documentation
SPECIAL_IPV6.addSubnet("2002::", 16, "ipv6"); // 6to4, which embeds an IPv4 address

export function isPrivateOrReservedIp(ip: string): boolean {
  const target = ip.toLowerCase().trim();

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
    return !GLOBAL_IPV6.check(target, "ipv6") || SPECIAL_IPV6.check(target, "ipv6");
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

/**
 * DNS lookup for outgoing connections that fails unless every address is public. The connection
 * uses the addresses checked here, so a second DNS answer cannot swap in an internal one.
 */
export const lookupPublicAddress: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (error, records) => {
    if (error) return callback(error, []);
    if (!records.length || records.some((record) => isPrivateOrReservedIp(record.address))) {
      return callback(
        new Error("Target URL resolves to a private or reserved network address."),
        [],
      );
    }
    if (options.all) return callback(null, records);
    callback(null, records[0].address, records[0].family);
  });
};

function openUrl(url: URL, lookup: net.LookupFunction): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const request = client.get(
      url,
      {
        agent: false, // Never reuse a connection that was opened without this lookup.
        lookup,
        headers: {
          "User-Agent": "TracebaseKnowledgeBot/1.0 (+https://github.com/muhammaddani/tracebase)",
          Accept: "text/html, text/plain, text/markdown;q=0.9",
          "Accept-Encoding": "identity",
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      },
      resolve,
    );
    request.on("error", reject);
  });
}

async function readBody(response: http.IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    size += chunk.length;
    if (size > MAX_IMPORT_BYTES) {
      throw new Error("Target page exceeds the 2 MB import size limit.");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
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

type ImportedPage = { finalUrl: string; title: string; text: string };

/** Reads one response: either the page, or the URL that it redirects to. */
async function readPage(
  currentUrl: URL,
  response: http.IncomingMessage,
): Promise<ImportedPage | URL> {
  const { statusCode: status = 0, headers } = response;

  if (status >= 300 && status < 400) {
    if (!headers.location) {
      throw new Error("Target URL returned a redirect without a destination.");
    }
    return validateExternalUrlSyntax(new URL(headers.location, currentUrl).toString());
  }

  if (status < 200 || status >= 300) {
    throw new Error(`Target URL returned HTTP ${status}.`);
  }

  const contentType = (headers["content-type"] ?? "").toLowerCase();
  const isHtml = contentType.includes("text/html") || contentType.includes("application/xhtml");
  const isPlain = contentType.includes("text/plain") || contentType.includes("text/markdown");
  if (!isHtml && !isPlain) {
    throw new Error("URL must return an HTML, Markdown, or plain-text page.");
  }
  if ((headers["content-encoding"] ?? "identity").toLowerCase() !== "identity") {
    throw new Error("Target URL returned a compressed page, which is not supported.");
  }

  const body = (await readBody(response)).toString("utf8");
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

export async function fetchPublicUrlContent(
  rawUrl: string,
  lookup: net.LookupFunction = lookupPublicAddress,
): Promise<ImportedPage> {
  let currentUrl = validateExternalUrlSyntax(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let response: http.IncomingMessage | undefined;
    try {
      response = await openUrl(currentUrl, lookup);
      const result = await readPage(currentUrl, response);
      if (!(result instanceof URL)) return result;
      currentUrl = result;
    } catch (error) {
      // Network and timeout errors carry a code; the errors thrown in this file do not.
      if (error instanceof Error && "code" in error) {
        throw new Error("Could not reach the target URL.", { cause: error });
      }
      throw error;
    } finally {
      response?.destroy();
    }
  }

  throw new Error("Too many redirects while fetching URL.");
}
