"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet, FileText, Loader2, Paperclip, X } from "lucide-react";
import type { Attachment } from "@/lib/types";
import { ACCEPT, attachFile, fmtSize, isImage, removeAttachment } from "@/lib/attachments";

/** Upload files to a task, one after another, showing each while it uploads. */
export function useAttachUpload(itemId: string) {
  const [uploading, setUploading] = useState<string[]>([]);
  async function add(files: Iterable<File>) {
    for (const file of files) {
      setUploading((cur) => [...cur, file.name]);
      try {
        await attachFile(itemId, file);
      } finally {
        setUploading((cur) => { const i = cur.indexOf(file.name); return cur.filter((_, j) => j !== i); });
      }
    }
  }
  return { uploading, add };
}

/** The paperclip chip in the task card's footer. iPhone offers Take Photo, Photo Library or Choose File. */
export function AttachButton({ count, onFiles, className }: { count: number; onFiles: (files: File[]) => void; className: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} aria-label={count ? `Attach file (${count} attached)` : "Attach file"} title="Attach a photo or document"
        onClick={() => input.current?.click()}>
        <Paperclip className="size-3.5" aria-hidden="true" />{count > 0 && <span>{count}</span>}
      </button>
      <input ref={input} type="file" multiple accept={ACCEPT} hidden data-testid="attach-input"
        onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) onFiles(files); }} />
    </>
  );
}

const docIcon = (mime: string) => (/sheet|excel|csv/.test(mime) ? FileSpreadsheet : FileText);
const extOf = (name: string) => name.split(".").pop()?.toUpperCase().slice(0, 4) ?? "";

/** Photos as thumbnails, documents as rows. Tap to open; × then Remove to delete. */
export function AttachmentList({ attachments, urls, uploading }: { attachments: Attachment[]; urls: Record<string, string>; uploading: string[] }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  if (!attachments.length && !uploading.length) return null;
  const photos = attachments.filter((a) => isImage(a.mime));
  const docs = attachments.filter((a) => !isImage(a.mime));

  const removeButton = (a: Attachment, overlay?: boolean) => confirm === a.id ? (
    <button type="button" onClick={() => { setConfirm(null); void removeAttachment(a); }} onBlur={() => setConfirm(null)} autoFocus
      className={`h-6 shrink-0 rounded-md bg-danger px-2 text-[11px] font-semibold text-white ${overlay ? "absolute right-1 top-1" : ""}`}>Remove</button>
  ) : (
    <button type="button" aria-label={`Remove ${a.name}`} onClick={() => setConfirm(a.id)}
      className={overlay
        ? "absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/55 text-white opacity-100 hover:bg-black/75 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
        : "grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-muted hover:text-danger"}>
      <X className="size-3.5" aria-hidden="true" />
    </button>
  );

  return (
    <section aria-label="Attachments" className="space-y-2">
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {photos.map((a) => (
            <li key={a.id} className="group relative">
              <a href={urls[a.path]} target="_blank" rel="noreferrer" title={a.name}
                className="block size-20 overflow-hidden rounded-[var(--radius-control)] border border-line bg-surface-muted">
                {urls[a.path] && <img src={urls[a.path]} alt={a.name} className="size-full object-cover" />}
              </a>
              {removeButton(a, true)}
            </li>
          ))}
        </ul>
      )}
      {docs.length > 0 && (
        <ul className="divide-y divide-line rounded-[var(--radius-control)] border border-line">
          {docs.map((a) => {
            const Icon = docIcon(a.mime);
            return (
              <li key={a.id} className="flex items-center gap-2 px-2 py-1.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary-soft text-primary"><Icon className="size-4" aria-hidden="true" /></span>
                <a href={urls[a.path]} target="_blank" rel="noreferrer" className="min-w-0 flex-1 hover:underline">
                  <span className="block truncate text-sm font-medium text-navy">{a.name}</span>
                  <span className="block text-[11px] text-muted">{extOf(a.name)} · {fmtSize(a.size)}</span>
                </a>
                {removeButton(a)}
              </li>
            );
          })}
        </ul>
      )}
      {uploading.map((name, i) => (
        <p key={`${name}-${i}`} role="status" className="flex items-center gap-2 text-xs text-muted">
          <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />Uploading {name}…
        </p>
      ))}
    </section>
  );
}
