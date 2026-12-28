"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Avatar from "./Avatar";
import { formatShortDate } from "@/lib/format";
import type { SessionUser } from "@/lib/auth";
import { processImage, uploadFiles } from "@/lib/upload-client";

type CommentData = {
  id: string;
  userId: string;
  body: string;
  imageUrl: string | null;
  createdAt: Date;
  user: { name: string };
};

export default function CommentSection({
  slug,
  comments,
  currentUser,
}: {
  slug: string;
  comments: CommentData[];
  currentUser: SessionUser | null;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const photoPreview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);

  // Free the preview's memory once it's replaced or the comment is posted.
  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please choose a photo.");
      return;
    }
    setError("");
    setPhoto(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("loading");
    setError("");

    let imageUrl: string | null = null;
    if (photo) {
      try {
        const [uploaded] = await uploadFiles([await processImage(photo)]);
        imageUrl = uploaded.url;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't upload that photo. Try again?");
        setStatus("error");
        return;
      }
    }

    const res = await fetch(`/api/posts/${slug}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body, imageUrl }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Something went wrong. Try again?");
      setStatus("error");
      return;
    }

    setBody("");
    setPhoto(null);
    setStatus("idle");
    router.refresh();
  }

  async function saveEdit(id: string) {
    await fetch(`/api/comments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: editText }),
    });
    setEditingId(null);
    router.refresh();
  }

  async function deleteComment(id: string) {
    if (!confirm("Delete this comment?")) return;
    await fetch(`/api/comments/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <section className="mt-16 pt-10 border-t border-line">
      <h2 className="font-display text-2xl font-medium tracking-tight mb-8">
        {comments.length === 0
          ? "Comments"
          : `${comments.length} ${comments.length === 1 ? "comment" : "comments"}`}
      </h2>

      {currentUser ? (
        <form onSubmit={handleSubmit} className="flex gap-3 mb-10">
          <Avatar name={currentUser.name} />
          <div className="flex-1">
            <textarea
              maxLength={2000}
              placeholder="Add a comment…"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={3}
              className="input h-auto py-2.5 resize-none leading-relaxed"
            />
            {photoPreview && (
              <div className="relative inline-block mt-3">
                {/* A local preview of a file the reader picked, so next/image doesn't apply. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoPreview}
                  alt="Your photo"
                  className="max-h-48 w-auto rounded-lg border border-line"
                />
                <button
                  type="button"
                  onClick={() => setPhoto(null)}
                  aria-label="Remove photo"
                  className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-ink/70 text-white text-sm leading-none hover:bg-ink"
                >
                  &times;
                </button>
              </div>
            )}
            {error && <p className="text-sm text-danger mt-2">{error}</p>}
            <div className="flex items-center justify-between gap-3 mt-2">
              <input
                ref={photoInput}
                type="file"
                accept="image/*"
                onChange={pickPhoto}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => photoInput.current?.click()}
                disabled={status === "loading"}
                className="btn btn-ghost px-3"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-4 h-4" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="14" rx="2.5" />
                  <circle cx="9" cy="10" r="1.8" />
                  <path d="M21 16l-5.5-5.5L6 19" strokeLinejoin="round" />
                </svg>
                {photo ? "Change photo" : "Add a photo"}
              </button>
              <button
                type="submit"
                disabled={status === "loading" || (!body.trim() && !photo)}
                className="btn btn-primary"
              >
                {status === "loading" ? "Posting…" : "Post comment"}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="mb-10 rounded-xl bg-subtle px-5 py-4 text-sm text-muted">
          <Link href="/login" className="font-medium text-ink underline underline-offset-4">
            Log in
          </Link>{" "}
          or{" "}
          <Link href="/register" className="font-medium text-ink underline underline-offset-4">
            create an account
          </Link>{" "}
          to join the conversation.
        </div>
      )}

      {comments.length === 0 ? (
        <p className="text-sm text-muted">No comments yet — be the first.</p>
      ) : (
        <ul className="space-y-7">
          {comments.map((c) => {
            const canManage =
              currentUser && (currentUser.id === c.userId || currentUser.role === "ADMIN");
            return (
              <li key={c.id} className="flex gap-3">
                <Avatar name={c.user.name} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2 mb-1">
                    <span className="text-sm font-medium">{c.user.name}</span>
                    <span className="text-xs text-faint">
                      {formatShortDate(new Date(c.createdAt))}
                    </span>
                  </div>
                  {editingId === c.id ? (
                    <div>
                      <textarea
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        rows={3}
                        className="input h-auto py-2.5 resize-none leading-relaxed"
                      />
                      <div className="flex gap-2 mt-2">
                        <button onClick={() => saveEdit(c.id)} className="btn btn-primary h-8 px-3">
                          Save
                        </button>
                        <button onClick={() => setEditingId(null)} className="btn btn-ghost h-8 px-3">
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {c.body && (
                        <p className="text-[15px] leading-relaxed text-ink/90 whitespace-pre-wrap">
                          {c.body}
                        </p>
                      )}
                      {c.imageUrl && (
                        <a href={c.imageUrl} target="_blank" rel="noopener noreferrer" className="block mt-2">
                          <Image
                            src={c.imageUrl}
                            alt={`Photo shared by ${c.user.name}`}
                            width={0}
                            height={0}
                            sizes="(min-width: 768px) 480px, 90vw"
                            className="w-auto max-w-full h-auto max-h-80 rounded-lg bg-subtle"
                          />
                        </a>
                      )}
                      {canManage && (
                        <div className="flex gap-4 mt-1.5">
                          <button
                            onClick={() => {
                              setEditingId(c.id);
                              setEditText(c.body);
                            }}
                            className="text-xs text-muted hover:text-ink"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => deleteComment(c.id)}
                            className="text-xs text-muted hover:text-danger"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
