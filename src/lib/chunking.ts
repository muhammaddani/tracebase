const CHUNK_SIZE = 1_000;
const CHUNK_OVERLAP = 160;

export type PageInput = {
  page: number | null;
  text: string;
};

export type ChunkOutput = {
  content: string;
  page: number | null;
};

export function chunkText(value: string) {
  const text = value.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + CHUNK_SIZE, text.length);
    if (end < text.length) {
      const paragraph = text.lastIndexOf("\n\n", end);
      const sentence = Math.max(
        text.lastIndexOf(". ", end),
        text.lastIndexOf("? ", end),
        text.lastIndexOf("! ", end),
      );
      if (paragraph > start + 300) end = paragraph;
      else if (sentence > start + 300) end = sentence + 1;
    }
    chunks.push(text.slice(start, end).trim());
    if (end >= text.length) break;
    start = Math.max(end - CHUNK_OVERLAP, start + 1);
  }
  return chunks.filter(Boolean);
}

export function chunkPages(pages: PageInput[]): ChunkOutput[] {
  const results: ChunkOutput[] = [];
  for (const entry of pages) {
    const pieces = chunkText(entry.text);
    for (const content of pieces) {
      results.push({ content, page: entry.page });
    }
  }
  return results;
}
