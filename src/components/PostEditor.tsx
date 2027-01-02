"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import MediaManager, {
  existingMedia,
  localMedia,
  mediaToken,
  mediaTokens,
  type EditorMedia,
} from "./MediaManager";
import FormatToolbar, { insertBlock, wrapSelection } from "./FormatToolbar";
import PostBody, { type PlaceablePhoto } from "./PostBody";
import { processImage, uploadFiles } from "@/lib/upload-client";
import { CATEGORIES } from "@/lib/categories";
import { PHOTO_PREFIX, photoName, placedPhotoNames } from "@/lib/post-format";
import { hasFormatting, hasPictures, htmlToPostText } from "@/lib/paste-format";

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Takes a removed photo out of the text too, so nothing points at it. */
function withoutPhoto(text: string, token: string) {
  return text
    .replace(new RegExp(`\\n*!\\[[^\\]]*\\]\\(${escapeRegExp(PHOTO_PREFIX + token)}\\)\\n*`, "g"), "\n\n")
    .replace(/^\n+/, "");
}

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
  const [previewing, setPreviewing] = useState(false);
  const [pasteNote, setPasteNote] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const placed = useMemo(() => placedPhotoNames(body), [body]);
  const isPlaced = (item: EditorMedia) => mediaTokens(item).some((t) => placed.has(t));

  // What the preview shows for each name the text can use.
  const previewPhotos = useMemo(() => {
    const map = new Map<string, PlaceablePhoto>();
    for (const item of media) {
      for (const token of mediaTokens(item)) map.set(token, { url: item.preview, type: item.type });
    }
    return map;
  }, [media]);

  function setMedia(next: EditorMedia[]) {
    const removed = media.filter((m) => !next.some((n) => n.key === m.key));
    if (removed.length > 0) {
      setBody((text) => removed.flatMap(mediaTokens).reduce(withoutPhoto, text));
    }
    setMediaState(next);
  }

  /** Puts a photo into the text where the cursor is (or at the end). */
  function placePhoto(item: EditorMedia, list = media) {
    const el = textareaRef.current;
    const at = previewing || !el ? body.length : el.selectionEnd;
    const edit = insertBlock(body, at, `![](${PHOTO_PREFIX}${mediaToken(item)})`);
    setBody(edit.text);
    setMediaState(list);
    setPreviewing(false);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(edit.selStart, edit.selEnd);
    });
  }

  async function addPhotoHere(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !(file.type.startsWith("image/") || file.type.startsWith("video/"))) return;
    const item = localMedia(await processImage(file));
    placePhoto(item, [...media, item]);
  }

  /** Adds pictures to the post and places them in the text at the cursor. */
  async function insertPictures(files: File[], at: number) {
    const pictures = files.filter((f) => f.type.startsWith("image/") || f.type.startsWith("video/"));
    if (pictures.length === 0) return;
    const items = await Promise.all(pictures.map(async (f) => localMedia(await processImage(f))));
    const block = items.map((item) => `![](${PHOTO_PREFIX}${mediaToken(item)})`).join("\n\n");
    const edit = insertBlock(body, at, block);
    setBody(edit.text);
    setMediaState([...media, ...items]);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(edit.selStart, edit.selEnd);
    });
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    const files = Array.from(e.clipboardData.files);
    if (files.some((f) => f.type.startsWith("image/"))) {
      e.preventDefault();
      setPasteNote("");
      void insertPictures(files, el.selectionEnd);
      return;
    }

    const html = e.clipboardData.getData("text/html");
    if (!html || !hasFormatting(html)) return; // plain text pastes as usual
    e.preventDefault();
    const start = el.selectionStart;
    const end = el.selectionEnd;
    setPasteNote(
      hasPictures(html)
        ? "Pictures don't come along when you paste text. Click where each one goes and press Photo."
        : ""
    );
    void htmlToPostText(html).then((text) => {
      const next = body.slice(0, start) + text + body.slice(end);
      setBody(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + text.length, start + text.length);
      });
    });
  }

  function handleDrop(e: React.DragEvent<HTMLTextAreaElement>) {
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    e.preventDefault();
    void insertPictures(files, e.currentTarget.selectionEnd);
  }

  function handleShortcut(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!(e.metaKey || e.ctrlKey)) return;
    const marker = e.key === "b" ? "**" : e.key === "i" ? "*" : null;
    if (!marker) return;
    e.preventDefault();
    const el = e.currentTarget;
    const edit = wrapSelection(body, el.selectionStart, el.selectionEnd, marker, marker === "**" ? "bold words" : "italic words");
    setBody(edit.text);
    requestAnimationFrame(() => el.setSelectionRange(edit.selStart, edit.selEnd));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!body.trim()) {
      setPreviewing(false);
      setError("Write a few words before saving.");
      return;
    }

    let mediaPayload;
    let finalBody = body;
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

      <div className="sticky top-16 z-10 -mx-2 px-2 py-2 mb-4 flex flex-wrap items-center justify-between gap-2 border-y border-line bg-paper/95 backdrop-blur">
        <FormatToolbar
          textarea={textareaRef}
          value={body}
          onChange={setBody}
          onAddPhoto={() => photoInputRef.current?.click()}
          disabled={previewing}
        />
        <div className="flex rounded-full bg-subtle p-0.5 text-xs font-medium" role="tablist" aria-label="View">
          {[
            { label: "Write", on: !previewing },
            { label: "Preview", on: previewing },
          ].map((tab) => (
            <button
              key={tab.label}
              type="button"
              role="tab"
              aria-selected={tab.on}
              onClick={() => setPreviewing(tab.label === "Preview")}
              className={`h-7 px-3 rounded-full ${tab.on ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <input ref={photoInputRef} type="file" accept="image/*,video/*" onChange={addPhotoHere} className="hidden" />

      {previewing ? (
        <div className="min-h-64">
          {body.trim() ? (
            <PostBody body={body} photos={previewPhotos} preview />
          ) : (
            <p className="text-faint text-lg">Nothing to preview yet.</p>
          )}
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          placeholder="Tell your story… Leave a blank line between paragraphs. Select words and use the buttons above to style them, or paste a picture right where it goes."
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={handleShortcut}
          onPaste={handlePaste}
          onDrop={handleDrop}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) e.preventDefault();
          }}
          className="w-full min-h-64 bg-transparent text-lg leading-[1.75] placeholder:text-faint resize-none field-sizing-content focus:outline-none"
        />
      )}

      {pasteNote && (
        <p className="mt-3 rounded-lg bg-accent-soft px-4 py-3 text-sm text-accent flex items-start justify-between gap-3">
          <span>{pasteNote}</span>
          <button type="button" onClick={() => setPasteNote("")} aria-label="Dismiss" className="leading-none">
            &times;
          </button>
        </p>
      )}

      <div className="mt-10 pt-8 border-t border-line">
        <MediaManager
          items={media}
          onChange={setMedia}
          isPlaced={isPlaced}
          onPlace={(item) => placePhoto(item)}
        />
      </div>

      {error && <p className="text-sm text-danger mt-6">{error}</p>}
    </form>
  );
}
