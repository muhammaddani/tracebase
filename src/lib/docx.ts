import { inflateRawSync } from "node:zlib";

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_FILE_SIGNATURE = 0x04034b50;
const MAX_XML_BYTES = 20 * 1024 * 1024;

function decodeXmlEntities(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

function extractZipEntry(buffer: Buffer, targetEntry: string): Buffer | null {
  const minOffset = Math.max(0, buffer.length - 65_557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return null;

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);
  let cursor = centralDirOffset;

  for (let entryIndex = 0; entryIndex < totalEntries; entryIndex += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== CENTRAL_DIR_SIGNATURE) {
      return null;
    }
    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const fileNameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
    const fileName = buffer.toString("utf8", cursor + 46, cursor + 46 + fileNameLen);

    if (fileName === targetEntry) {
      if (uncompressedSize > MAX_XML_BYTES) {
        throw new Error("DOCX XML content exceeds safety limit.");
      }
      if (
        localHeaderOffset + 30 > buffer.length ||
        buffer.readUInt32LE(localHeaderOffset) !== LOCAL_FILE_SIGNATURE
      ) {
        return null;
      }
      const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
      const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const compressedData = buffer.subarray(dataStart, dataStart + compressedSize);

      if (compressionMethod === 0) return Buffer.from(compressedData);
      if (compressionMethod === 8) {
        return inflateRawSync(compressedData, { maxOutputLength: MAX_XML_BYTES });
      }
      throw new Error(`Unsupported DOCX compression method: ${compressionMethod}`);
    }

    cursor += 46 + fileNameLen + extraLen + commentLen;
  }

  return null;
}

export function extractDocxText(buffer: Buffer): string {
  const xmlBuffer = extractZipEntry(buffer, "word/document.xml");
  if (!xmlBuffer) {
    throw new Error("Invalid DOCX archive: missing word/document.xml.");
  }
  const xml = xmlBuffer.toString("utf8");
  const paragraphs = xml.split(/<\/w:p>/i);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const withBreaks = para
      .replace(/<w:tab\b[^>]*\/>/gi, "\t")
      .replace(/<w:br\b[^>]*\/>/gi, "\n");
    const runs = [...withBreaks.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi)].map((m) =>
      decodeXmlEntities(m[1]),
    );
    const joined = runs.join("").replace(/\u0000/g, "").trim();
    if (joined) lines.push(joined);
  }

  return lines.join("\n\n").trim();
}
