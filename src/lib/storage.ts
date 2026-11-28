import { mkdir, readFile, rm, unlink, writeFile } from "fs/promises";
import os from "os";
import path from "path";

export interface DocumentStorage {
  readonly driver: string;
  save(workspaceId: string, filename: string, data: Buffer): Promise<string>;
  read(workspaceId: string, sourceRef: string): Promise<Buffer | null>;
  deleteFile(workspaceId: string, sourceRef: string): Promise<void>;
  deleteWorkspace(workspaceId: string): Promise<void>;
}

const LOCAL_PREFIX = "local:";

function sanitizeSegment(value: string) {
  return path.basename(value).replace(/[\x00-\x1f<>:"/\\|?*]/g, "_");
}

export class LocalDocumentStorage implements DocumentStorage {
  readonly driver = "local";
  private readonly baseDir: string;

  constructor(baseDir?: string) {
    const defaultDir =
      process.env.VERCEL === "1"
        ? path.join(os.tmpdir(), "tracebase-documents")
        : path.join(process.cwd(), "storage", "documents");
    const configuredDir = baseDir || process.env.STORAGE_LOCAL_DIR?.trim() || defaultDir;
    this.baseDir = path.resolve(/*turbopackIgnore: true*/ configuredDir);
  }

  private workspaceRoot(workspaceId: string) {
    const safeWorkspace = sanitizeSegment(workspaceId);
    const resolved = path.resolve(this.baseDir, safeWorkspace);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error("Invalid workspace storage path.");
    }
    return resolved;
  }

  resolveSafePath(workspaceId: string, sourceRef: string): string | null {
    const allowedRoot = this.workspaceRoot(workspaceId);
    const candidate = sourceRef.startsWith(LOCAL_PREFIX)
      ? path.resolve(this.baseDir, sourceRef.slice(LOCAL_PREFIX.length))
      : path.resolve(sourceRef);

    if (!candidate.startsWith(allowedRoot + path.sep)) {
      return null;
    }
    return candidate;
  }

  async save(workspaceId: string, filename: string, data: Buffer): Promise<string> {
    const safeWorkspace = sanitizeSegment(workspaceId);
    const safeName = sanitizeSegment(filename);
    const directory = this.workspaceRoot(safeWorkspace);
    await mkdir(directory, { recursive: true });
    const target = path.resolve(directory, safeName);
    if (!target.startsWith(directory + path.sep)) {
      throw new Error("Invalid target filename.");
    }
    await writeFile(target, data);
    return `${LOCAL_PREFIX}${safeWorkspace}/${safeName}`;
  }

  async read(workspaceId: string, sourceRef: string): Promise<Buffer | null> {
    const target = this.resolveSafePath(workspaceId, sourceRef);
    if (!target) return null;
    try {
      return await readFile(target);
    } catch {
      return null;
    }
  }

  async deleteFile(workspaceId: string, sourceRef: string): Promise<void> {
    const target = this.resolveSafePath(workspaceId, sourceRef);
    if (!target) return;
    await unlink(target).catch(() => null);
  }

  async deleteWorkspace(workspaceId: string): Promise<void> {
    const directory = this.workspaceRoot(workspaceId);
    await rm(directory, { recursive: true, force: true }).catch(() => null);
  }
}

export function createDocumentStorage(): DocumentStorage {
  const driver = (process.env.STORAGE_DRIVER?.trim() || "local").toLowerCase();
  if (driver === "local") {
    return new LocalDocumentStorage();
  }
  throw new Error(
    `Unsupported STORAGE_DRIVER "${driver}". Implement an object-storage adapter (S3/R2/Vercel Blob) in src/lib/storage.ts.`,
  );
}

export const documentStorage = createDocumentStorage();
