"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import MediaManager, {
  existingMedia,
  localMedia,
  mediaToken,
  mediaTokens,
  reserveKey,
  type EditorMedia,
} from "./MediaManager";
import RichEditor, { type RichEditorHandle } from "./editor/RichEditor";
import { PhotoLookup, type PhotoState } from "./editor/PhotoNode";
import { processImage, uploadFiles } from "@/lib/upload-client";
import { CATEGORIES } from "@/lib/categories";
import { PHOTO_PREFIX, photoName, placedPhotoNames } from "@/lib/post-format";

type ExistingPost = {
  slug: string;
  title: string;
  body: string;
  category: string | null;
  media: { id: string; url: string; type: string }[];
};

export default function PostEditor({
  isAdmin,
  existingPost,
}: {
  isAdmin: boolean;
  existingPost?: ExistingPost;
}) {
  const router = useRouter();
  const isEdit = Boolean(existingPost);
  const [title, setTitle] = useState(existingPost?.title ?? "");
  const [body, setBody] = useState(existingPost?.body ?? "");
  const [category, setCategory] = useState<string | null>(existingPost?.category ?? null);
  const [media, setMediaState] = useState<EditorMedia[]>(() => existingMedia(existingPost?.media ?? []));
  const [error, setError] = useState("");
  const [status, setStatus] = useState<"idle" | "uploading" | "saving">("idle");
  // Pictures being copied in from a paste, and the ones that couldn't be.
  const [importing, setImporting] = useState<Set<string>>(() => new Set());
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const editorRef = useRef<RichEditorHandle>(null);

  const placed = placedPhotoNames(body);
  const isPlaced = (item: EditorMedia) => mediaTokens(item).some((t) => placed.has(t));

  // Pictures that have been in the story. Deleting one from the story deletes it from the post.
  const everPlaced = useRef<Set<string> | null>(null);
  everPlaced.current ??= new Set(media.filter(isPlaced).map((m) => m.key));
  useEffect(() => {
    const gone = media.filter((m) => !isPlaced(m) && everPlaced.current!.has(m.key));
    for (const m of media) if (isPlaced(m)) everPlaced.current!.add(m.key);
    if (gone.length > 0) {
      for (const m of gone) everPlaced.current!.delete(m.key);
      setMediaState((prev) => prev.filter((m) => !gone.some((g) => g.key === m.key)));
    }
    // isPlaced is derived from body; media changes only add pictures here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body]);

  const lookup = useCallback(
    (token: string): PhotoState | undefined => {
      const item = media.find((m) => mediaTokens(m).includes(token));
      if (item) return { status: "ready", url: item.preview, type: item.type };
      if (importing.has(token)) return { status: "loading" };
      if (failed.has(token)) return { status: "failed" };
      return undefined;
    },
    [media, importing, failed]
  );

  /** Removing a picture from the list below takes it out of the story too. */
  function setMedia(next: EditorMedia[]) {
    const removed = media.filter((m) => !next.some((n) => n.key === m.key));
    if (removed.length > 0) editorRef.current?.removePhotos(removed.flatMap(mediaTokens));
    setMediaState(next);
  }

  async function addFiles(files: File[]): Promise<string[]> {
    const items = await Promise.all(files.map(async (f) => localMedia(await processImage(f))));
    setMediaState((prev) => [...prev, ...items]);
    return items.map(mediaToken);
  }

  /** Copies a picture from a pasted web page or doc into the post. */
  function importFromUrl(src: string): string {
    const key = reserveKey();
    const token = `new-${key}`;
    setImporting((prev) => new Set(prev).add(token));
    (async () => {
      try {
        const res = src.startsWith("data:")
          ? await fetch(src)
          : await fetch(`/api/fetch-image?url=${encodeURIComponent(src)}`);
        if (!res.ok) throw new Error("not copied");
        const blob = await res.blob();
        if (!blob.type.startsWith("image/")) throw new Error("not a picture");
        const ext = blob.type.split("/")[1]?.replace("jpeg", "jpg") || "jpg";
        const file = await processImage(new File([blob], `pasted.${ext}`, { type: blob.type }));
        setMediaState((prev) => [...prev, localMedia(file, key)]);
      } catch {
        setFailed((prev) => new Set(prev).add(token));
      } finally {
        setImporting((prev) => {
          const next = new Set(prev);
          next.delete(token);
          return next;
        });
      }
    })();
    return token;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (importing.size > 0) {
      setError("Still bringing your pasted pictures in. Try again in a moment.");
      return;
    }
    // Boxes for pictures that never arrived are left out.
    let finalBody = body
      .replace(/!\[[^\]]*\]\(photo:([^)\s]+)\)/g, (whole, token: string) =>
        media.some((m) => mediaTokens(m).includes(token)) ? whole : ""
      )
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (!finalBody) {
      setError("Write a few words before saving.");
      return;
    }

    let mediaPayload;
    try {
      const pending = media.filter((m) => m.file);
      if (pending.length > 0) setStatus("uploading");
      const uploaded = await uploadFiles(pending.map((m) => m.file!));
      const uploadedByKey = new Map(pending.map((m, i) => [m.key, uploaded[i]]));
      mediaPayload = media.map((m) =>
        m.file ? uploadedByKey.get(m.key)! : { id: m.id, url: m.url!, type: m.type }
      );
      // Photos placed before they were uploaded now get their real names.
      for (const m of pending) {
        const name = photoName(uploadedByKey.get(m.key)!.url);
        for (const token of mediaTokens(m)) {
          finalBody = finalBody.split(`(${PHOTO_PREFIX}${token})`).join(`(${PHOTO_PREFIX}${name})`);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Try again?");
      setStatus("idle");
      return;
    }

    setStatus("saving");
    const res = await fetch(isEdit ? `/api/posts/${existingPost!.slug}` : "/api/posts", {
      method: isEdit ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, body: finalBody, category, media: mediaPayload }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Something went wrong. Try again?");
      setStatus("idle");
      return;
    }

    const data = await res.json();
    router.push(isEdit || isAdmin ? `/posts/${data.post.slug}` : "/new-post/submitted");
    router.refresh();
  }

  const busy = status !== "idle";
  const submitLabel =
    status === "uploading"
      ? "Uploading…"
      : status === "saving"
        ? "Saving…"
        : isEdit
          ? "Save changes"
          : isAdmin
            ? "Publish"
            : "Submit for review";

  return (
    <form onSubmit={handleSubmit}>
      <div className="flex items-center justify-between gap-4 mb-10">
        <p className="text-sm text-muted">{isEdit ? "Editing story" : "New story"}</p>
        <div className="flex items-center gap-2">
          <Link
            href={isEdit ? `/posts/${existingPost!.slug}` : "/"}
            className="btn btn-ghost"
          >
            Cancel
          </Link>
          <button type="submit" disabled={busy} className="btn btn-primary">
            {submitLabel}
          </button>
        </div>
      </div>

      {!isEdit && !isAdmin && (
        <p className="mb-8 rounded-lg bg-accent-soft px-4 py-3 text-sm text-accent">
          Meghna will give your story a quick read before it goes live.
        </p>
      )}

      <input
        type="text"
        required
        placeholder="Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="w-full bg-transparent font-display text-4xl sm:text-5xl font-medium tracking-tight placeholder:text-faint focus:outline-none mb-5"
      />

      <div className="flex flex-wrap items-center gap-1.5 mb-8" role="radiogroup" aria-label="Theme">
        <span className="text-sm text-muted mr-1.5">Theme</span>
        {CATEGORIES.map((c) => {
          const selected = category === c.slug;
          return (
            <button
              key={c.slug}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setCategory(selected ? null : c.slug)}
              className={`h-7 px-3 rounded-full text-xs font-medium border transition-colors ${
                selected
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-line text-muted hover:text-ink hover:border-ink/20"
              }`}
            >
              {c.label}
            </button>
          );
        })}
      </div>

      <PhotoLookup.Provider value={lookup}>
        <RichEditor
          ref={editorRef}
          initialMarkdown={existingPost?.body ?? ""}
          onChange={setBody}
          addFiles={addFiles}
          importFromUrl={importFromUrl}
        />
      </PhotoLookup.Provider>

      <div className="mt-10 pt-8 border-t border-line">
        <MediaManager
          items={media}
          onChange={setMedia}
          isPlaced={isPlaced}
          onPlace={(item) => editorRef.current?.insertPhotos([mediaToken(item)])}
        />
      </div>

      {error && <p className="text-sm text-danger mt-6">{error}</p>}
    </form>
  );
}
