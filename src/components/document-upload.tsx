"use client";

import { ChangeEvent, DragEvent, FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type DocumentUploadProps = {
  slug: string;
  canUpload: boolean;
  onUploaded?: () => void;
};

export function DocumentUpload({ slug, canUpload, onUploaded }: DocumentUploadProps) {
  const router = useRouter();
  const [status, setStatus] = useState<{ tone: "info" | "success" | "error"; text: string } | null>(
    null,
  );
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [importUrl, setImportUrl] = useState("");
  const [importingUrl, setImportingUrl] = useState(false);

  async function processFile(file: File) {
    setUploading(true);
    setStatus({ tone: "info", text: `Uploading & indexing ${file.name}…` });
    const form = new FormData();
    form.append("file", file);
    try {
      const response = await fetch(`/api/workspaces/${slug}/documents`, {
        method: "POST",
        body: form,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Upload failed.");

      const doc = data.document;
      if (doc.warning) {
        setStatus({ tone: "error", text: `${doc.title}: ${doc.warning}` });
      } else {
        const vectorNote =
          doc.embeddedChunks > 0
            ? `${doc.embeddedChunks}/${doc.chunkCount} semantic vectors indexed`
            : `${doc.chunkCount} chunks indexed (full-text search ready)`;
        setStatus({
          tone: "success",
          text: `${doc.title} ready — ${vectorNote}.`,
        });
      }
      onUploaded?.();
      router.refresh();
    } catch (error) {
      setStatus({
        tone: "error",
        text: error instanceof Error ? error.message : "Upload failed.",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleImportUrl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = importUrl.trim();
    if (!trimmed || importingUrl) return;
    setImportingUrl(true);
    setStatus({ tone: "info", text: `Fetching & indexing ${trimmed}…` });
    try {
      const response = await fetch(`/api/workspaces/${slug}/documents/import-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "URL import failed.");
      const doc = data.document;
      const vectorNote =
        doc.embeddedChunks > 0
          ? `${doc.embeddedChunks}/${doc.chunkCount} semantic vectors indexed`
          : `${doc.chunkCount} chunks indexed (full-text search ready)`;
      setStatus({
        tone: "success",
        text: `Imported "${doc.title}" — ${vectorNote}.`,
      });
      setImportUrl("");
      onUploaded?.();
      router.refresh();
    } catch (error) {
      setStatus({
        tone: "error",
        text: error instanceof Error ? error.message : "URL import failed.",
      });
    } finally {
      setImportingUrl(false);
    }
  }

  async function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    await processFile(file);
    event.target.value = "";
  }

  async function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (uploading || importingUrl) return;
    const file = event.dataTransfer.files?.[0];
    if (file) await processFile(file);
  }

  if (!canUpload) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
        You have <strong className="font-semibold">Viewer</strong> access. Ask a workspace admin for{" "}
        <strong className="font-semibold">Member</strong> role to upload sources.
      </div>
    );
  }

  const busy = uploading || importingUrl;

  return (
    <div className="space-y-4">
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
          dragging
            ? "border-indigo-500 bg-indigo-50/70"
            : "border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/30"
        } ${busy ? "pointer-events-none opacity-70" : ""}`}
      >
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-lg font-bold text-white shadow-sm">
          {uploading ? "…" : "+"}
        </span>
        <p className="mt-3 text-sm font-semibold text-slate-900">
          {uploading ? "Processing document & generating vectors…" : "Click or drop a document to upload"}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Supports PDF (text-based), DOCX, TXT, and Markdown · Max 10 MB
        </p>
        <input
          disabled={busy}
          onChange={onFileChange}
          type="file"
          accept=".pdf,.docx,.txt,.md,.markdown,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="sr-only"
        />
      </label>

      <form
        onSubmit={handleImportUrl}
        className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-end"
      >
        <label className="flex-1 text-xs font-semibold text-slate-700">
          Or import from a public web page URL
          <input
            type="url"
            required
            disabled={busy}
            value={importUrl}
            onChange={(event) => setImportUrl(event.target.value)}
            placeholder="https://docs.example.com/handbook"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none ring-indigo-200 focus:border-indigo-400 focus:ring-4 disabled:bg-slate-100"
          />
        </label>
        <button
          disabled={busy || !importUrl.trim()}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {importingUrl ? "Importing…" : "Import URL"}
        </button>
      </form>

      {status && (
        <p
          role={status.tone === "error" ? "alert" : "status"}
          className={`rounded-xl px-3.5 py-2.5 text-sm ${
            status.tone === "error"
              ? "bg-rose-50 text-rose-700"
              : status.tone === "success"
                ? "bg-emerald-50 text-emerald-800"
                : "bg-indigo-50 text-indigo-700"
          }`}
        >
          {status.text}
        </p>
      )}
    </div>
  );
}
