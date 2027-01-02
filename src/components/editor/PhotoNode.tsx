"use client";

import { createContext, useContext } from "react";
import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { PHOTO_PREFIX } from "@/lib/post-format";

export type PhotoState =
  | { status: "ready"; url: string; type: "image" | "video" }
  | { status: "loading" }
  | { status: "failed" };

/** How the editor finds each picture by the name the text uses for it. */
export const PhotoLookup = createContext<(token: string) => PhotoState | undefined>(() => undefined);

function PhotoView({ node, updateAttributes, deleteNode, selected }: ReactNodeViewProps) {
  const lookup = useContext(PhotoLookup);
  const token = String(node.attrs.token ?? "");
  const caption = String(node.attrs.caption ?? "");
  const state = lookup(token);

  return (
    <NodeViewWrapper as="figure" className={`editor-photo ${selected ? "is-selected" : ""}`} data-drag-handle>
      <div className="relative" contentEditable={false}>
        {state?.status === "ready" ? (
          state.type === "video" ? (
            <video src={state.url} controls playsInline className="w-full max-h-[70vh] rounded-xl bg-ink" />
          ) : (
            // Pictures may be local files that aren't uploaded yet, so next/image can't load them.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={state.url} alt={caption} className="w-full h-auto max-h-[70vh] object-contain rounded-xl bg-subtle" draggable={false} />
          )
        ) : (
          <div className="flex items-center justify-center rounded-xl border border-dashed border-line bg-subtle py-14 px-6 text-center text-sm text-muted">
            {state?.status === "loading"
              ? "Bringing this picture in…"
              : state?.status === "failed"
                ? "This picture couldn't be copied over. Delete this box, then drag the picture in from your computer."
                : "This picture is no longer in the post. You can delete this box."}
          </div>
        )}
        <button
          type="button"
          onClick={() => deleteNode()}
          aria-label="Delete picture"
          title="Delete picture"
          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-ink/70 text-white text-lg leading-none hover:bg-ink"
        >
          &times;
        </button>
      </div>
      <input
        type="text"
        value={caption}
        placeholder="Add a caption (optional)"
        onChange={(e) => updateAttributes({ caption: e.target.value })}
        className="mt-2 w-full bg-transparent text-center text-sm italic text-muted placeholder:text-faint focus:outline-none"
        aria-label="Caption"
      />
    </NodeViewWrapper>
  );
}

/** A picture in the text. Saved as ![caption](photo:NAME). */
export const PhotoNode = Node.create({
  name: "photo",
  group: "block",
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      token: { default: "" },
      caption: { default: "" },
    };
  },

  parseHTML() {
    return [
      {
        tag: "figure[data-photo]",
        getAttrs: (el) => ({
          token: (el as HTMLElement).getAttribute("data-photo"),
          caption: (el as HTMLElement).getAttribute("data-caption") ?? "",
        }),
      },
      {
        tag: `img[src^="${PHOTO_PREFIX}"]`,
        getAttrs: (el) => ({
          token: ((el as HTMLElement).getAttribute("src") ?? "").slice(PHOTO_PREFIX.length),
          caption: (el as HTMLElement).getAttribute("alt") ?? "",
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "figure",
      mergeAttributes({ "data-photo": HTMLAttributes.token, "data-caption": HTMLAttributes.caption }),
      ["img", { src: `${PHOTO_PREFIX}${HTMLAttributes.token}`, alt: HTMLAttributes.caption ?? "" }],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(PhotoView);
  },
});
