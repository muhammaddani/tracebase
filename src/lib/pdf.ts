import { extractText } from "unpdf";
import type { PageInput } from "@/lib/chunking";

export async function extractPdfPages(buffer: Uint8Array): Promise<PageInput[]> {
  const { text } = await extractText(buffer, { mergePages: false });
  const pages = Array.isArray(text) ? text : [text];
  return pages
    .map((pageText, index) => ({
      page: index + 1,
      text: pageText.replace(/\u0000/g, "").trim(),
    }))
    .filter((entry) => entry.text.length > 0);
}
