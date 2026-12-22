"use client";

import { useEffect, useState } from "react";
import { changed, db, showError, useTableRows } from "./data";
import type { Attachment } from "./types";

export const BUCKET = "attachments";
/** Matches the bucket's limit (migration 0031). */
export const MAX_BYTES = 25 * 1024 * 1024;
/** What the file picker offers. The bucket enforces the same list. */
export const ACCEPT = "image/*,.heic,.heif,.pdf,.txt,.csv,.md,.doc,.docx,.xls,.xlsx,.ppt,.pptx";

const BY_EXT: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
  heic: "image/heic", heif: "image/heif", pdf: "application/pdf", txt: "text/plain", csv: "text/csv", md: "text/markdown",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
const ALLOWED = new Set(Object.values(BY_EXT));

/** The file's type; browsers often leave it blank for .md or .heic, so fall back to the extension. */
export function mimeOf(file: { name: string; type: string }) {
  if (file.type && ALLOWED.has(file.type)) return file.type;
  return BY_EXT[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? file.type ?? "";
}

export const isImage = (mime: string) => mime.startsWith("image/");

export function fmtSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, "")} MB`;
}

/** Why a file can't be attached, or null if it can. */
export function rejectReason(file: { name: string; type: string; size: number }) {
  if (!ALLOWED.has(mimeOf(file))) return `${file.name}: Helm takes photos, PDFs, Office files and text files.`;
  if (file.size > MAX_BYTES) return `${file.name} is ${fmtSize(file.size)}. The limit is ${fmtSize(MAX_BYTES)}.`;
  return null;
}

// Phone photos are large (and HEIC won't preview outside Safari): shrink big or HEIC photos to a JPEG
// no wider than 2400 px. If the browser can't decode one, the original is kept.
async function shrinkPhoto(file: File): Promise<File> {
  const mime = mimeOf(file);
  const heic = mime === "image/heic" || mime === "image/heif";
  if (!heic && (mime === "image/gif" || file.size < 1.5 * 1024 * 1024)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob || (!heic && blob.size >= file.size)) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

const safeName = (name: string) => name.normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").slice(-80) || "file";

/** Upload one file to a task. Returns false (after showing why) if it couldn't. */
export async function attachFile(itemId: string, original: File): Promise<boolean> {
  const why = rejectReason(original);
  if (why) {
    showError(why);
    return false;
  }
  const file = isImage(mimeOf(original)) ? await shrinkPhoto(original) : original;
  const { data: auth } = await db().auth.getSession();
  const uid = auth.session?.user.id;
  if (!uid) {
    showError("You're signed out. Sign in again to attach files.");
    return false;
  }
  const mime = mimeOf(file);
  const path = `${uid}/${itemId}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const up = await db().storage.from(BUCKET).upload(path, file, { contentType: mime, upsert: false });
  if (up.error) {
    showError(`Couldn't upload ${file.name}: ${up.error.message}`);
    return false;
  }
  const { error } = await db().from("item_attachments").insert({ item_id: itemId, path, name: file.name.slice(0, 200), mime, size: file.size });
  if (error) {
    await db().storage.from(BUCKET).remove([path]);
    showError(error.message);
    return false;
  }
  changed(["item_attachments", "items"]);
  return true;
}

export async function removeAttachment(a: Attachment) {
  const { error } = await db().storage.from(BUCKET).remove([a.path]);
  if (error) return void showError(error.message);
  const res = await db().from("item_attachments").delete().eq("id", a.id);
  if (res.error) showError(res.error.message);
  changed(["item_attachments", "items"]);
}

/** Remove a task's files, and its subtasks', from storage before the task is deleted (the rows go with it). */
export async function removeItemFiles(itemId: string) {
  const { data: subtasks } = await db().from("items").select("id").eq("parent_id", itemId);
  const { data } = await db().from("item_attachments").select("path").in("item_id", [itemId, ...(subtasks ?? []).map((s) => s.id)]);
  if (data?.length) await db().storage.from(BUCKET).remove(data.map((row) => row.path));
}

/** A task's attachments, oldest first, each with a short-lived link to view or download it. */
export function useAttachments(itemId: string) {
  const { rows } = useTableRows<Attachment>(
    "item_attachments",
    () => db().from("item_attachments").select("*").eq("item_id", itemId).order("created_at"),
    [itemId],
    `item_attachments:${itemId}`,
  );
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = (rows ?? []).map((row) => row.path).join("|");
  useEffect(() => {
    const paths = key ? key.split("|") : [];
    if (!paths.length) return;
    let live = true;
    void db().storage.from(BUCKET).createSignedUrls(paths, 60 * 60).then(({ data }) => {
      if (!live || !data) return;
      setUrls(Object.fromEntries(data.flatMap((d) => (d.signedUrl && d.path ? [[d.path, d.signedUrl]] : []))));
    });
    return () => { live = false; };
  }, [key]);
  return { attachments: rows ?? [], loading: rows === null, urls };
}
