"use client";

import { ChangeEvent, DragEvent, useState } from "react";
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
            : `${doc.chunkCount} chunks indexed (keyword search ready)`;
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

  async function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    await processFile(file);
    event.target.value = "";
  }

  async function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (uploading) return;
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

  return (
    <div>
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
        } ${uploading ? "pointer-events-none opacity-70" : ""}`}
      >
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-lg font-bold text-white shadow-sm">
          {uploading ? "…" : "+"}
        </span>
        <p className="mt-3 text-sm font-semibold text-slate-900">
          {uploading ? "Processing document & generating vectors…" : "Click or drop a document to upload"}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Supports PDF (text-based), TXT, and Markdown · Max 10 MB
        </p>
        <input
          disabled={uploading}
          onChange={onFileChange}
          type="file"
          accept=".pdf,.txt,.md,.markdown,text/plain,text/markdown,application/pdf"
          className="sr-only"
        />
      </label>

      {status && (
        <p
          role={status.tone === "error" ? "alert" : "status"}
          className={`mt-3 rounded-xl px-3.5 py-2.5 text-sm ${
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
