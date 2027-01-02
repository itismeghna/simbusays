"use client";

import { forwardRef, useImperativeHandle, useRef } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { PhotoNode } from "./PhotoNode";
import { editorHtmlToMarkdown, markdownToEditorHtml } from "@/lib/rich-format";
import { PHOTO_PREFIX } from "@/lib/post-format";

export type RichEditorHandle = {
  /** Puts pictures (by the names the text uses) at the cursor. */
  insertPhotos: (tokens: string[]) => void;
  /** Takes these pictures out of the story. */
  removePhotos: (tokens: string[]) => void;
};

type Props = {
  initialMarkdown: string;
  onChange: (markdown: string) => void;
  /** Adds picture files to the post; resolves to the names to place in the text. */
  addFiles: (files: File[]) => Promise<string[]>;
  /** Starts copying a picture from the web; returns the name to place right away. */
  importFromUrl: (src: string) => string;
};

const isPicture = (f: File) => f.type.startsWith("image/") || f.type.startsWith("video/");

const BUTTON =
  "h-8 min-w-8 px-2 inline-flex items-center justify-center rounded-md text-sm text-muted hover:text-ink hover:bg-subtle aria-pressed:bg-subtle aria-pressed:text-ink";

const RichEditor = forwardRef<RichEditorHandle, Props>(function RichEditor(
  { initialMarkdown, onChange, addFiles, importFromUrl },
  ref
) {
  const photoInput = useRef<HTMLInputElement>(null);
  // Callbacks change every render; the editor keeps the latest through this ref.
  const latest = useRef({ onChange, addFiles, importFromUrl });
  latest.current = { onChange, addFiles, importFromUrl };

  function insertTokens(editor: Editor, tokens: string[], at?: number) {
    if (tokens.length === 0) return;
    const content = tokens.map((token) => ({ type: "photo", attrs: { token, caption: "" } }));
    const chain = editor.chain().focus();
    (at === undefined ? chain.insertContent(content) : chain.insertContentAt(at, content)).run();
  }

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        strike: false,
        underline: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Placeholder.configure({
        placeholder: "Tell your story… Paste or drag pictures right where they belong.",
      }),
      PhotoNode,
    ],
    content: markdownToEditorHtml(initialMarkdown),
    editorProps: {
      attributes: { class: "post-body editor-body focus:outline-none" },
      // Pictures from a web page or Google Doc come along: the editor copies each one in.
      transformPastedHTML(html) {
        return html.replace(/<img\b[^>]*?\bsrc=("([^"]*)"|'([^']*)')[^>]*>/gi, (tag, _q, d, s) => {
          const src = (d ?? s ?? "").replace(/&amp;/g, "&");
          if (src.startsWith(PHOTO_PREFIX)) return tag;
          if (!/^(https?:|data:image\/)/i.test(src)) return "";
          return `<img src="${PHOTO_PREFIX}${latest.current.importFromUrl(src)}" alt="">`;
        });
      },
      handlePaste(view, event) {
        const files = Array.from(event.clipboardData?.files ?? []).filter(isPicture);
        if (files.length === 0) return false;
        event.preventDefault();
        void latest.current.addFiles(files).then((tokens) => editor && insertTokens(editor, tokens));
        return true;
      },
      handleDrop(view, event, _slice, moved) {
        if (moved) return false;
        const files = Array.from(event.dataTransfer?.files ?? []).filter(isPicture);
        if (files.length === 0) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void latest.current.addFiles(files).then((tokens) => editor && insertTokens(editor, tokens, at));
        return true;
      },
    },
    onUpdate({ editor }) {
      latest.current.onChange(editorHtmlToMarkdown(editor.getHTML()));
    },
  });

  useImperativeHandle(ref, () => ({
    insertPhotos: (tokens) => editor && insertTokens(editor, tokens),
    removePhotos: (tokens) => {
      if (!editor) return;
      const doomed: { from: number; to: number }[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === "photo" && tokens.includes(String(node.attrs.token))) {
          doomed.push({ from: pos, to: pos + node.nodeSize });
        }
      });
      if (doomed.length === 0) return;
      const tr = editor.state.tr;
      for (const range of doomed.reverse()) tr.delete(range.from, range.to);
      editor.view.dispatch(tr);
    },
  }));

  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive("bold") ?? false,
      italic: e?.isActive("italic") ?? false,
      h2: e?.isActive("heading", { level: 2 }) ?? false,
      h3: e?.isActive("heading", { level: 3 }) ?? false,
      quote: e?.isActive("blockquote") ?? false,
      bullets: e?.isActive("bulletList") ?? false,
      numbers: e?.isActive("orderedList") ?? false,
      link: e?.isActive("link") ?? false,
    }),
  });

  function toggleLink() {
    if (!editor) return;
    if (editor.isActive("link")) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    const url = window.prompt("Link address", "https://");
    if (url && url !== "https://") editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  }

  async function pickPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).filter(isPicture);
    e.target.value = "";
    if (!editor || files.length === 0) return;
    insertTokens(editor, await addFiles(files));
  }

  const tools: { label: string; title: string; on?: boolean; run: () => void; className?: string }[] = editor
    ? [
        { label: "B", title: "Bold", on: active?.bold, className: "font-bold", run: () => editor.chain().focus().toggleBold().run() },
        { label: "I", title: "Italic", on: active?.italic, className: "italic font-display", run: () => editor.chain().focus().toggleItalic().run() },
        { label: "H", title: "Heading", on: active?.h2, className: "font-display font-semibold", run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
        { label: "h", title: "Small heading", on: active?.h3, className: "font-display font-semibold text-xs", run: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
        { label: "\u201c \u201d", title: "Quote", on: active?.quote, className: "font-display", run: () => editor.chain().focus().toggleBlockquote().run() },
        { label: "\u2022", title: "Bullet list", on: active?.bullets, className: "text-lg leading-none", run: () => editor.chain().focus().toggleBulletList().run() },
        { label: "1.", title: "Numbered list", on: active?.numbers, className: "text-xs font-medium", run: () => editor.chain().focus().toggleOrderedList().run() },
        { label: "Link", title: "Link", on: active?.link, className: "text-xs font-medium underline underline-offset-2", run: toggleLink },
        { label: "\u2014", title: "Divider", run: () => editor.chain().focus().setHorizontalRule().run() },
      ]
    : [];

  return (
    <div>
      <div className="sticky top-16 z-10 -mx-2 px-2 py-2 mb-6 flex flex-wrap items-center gap-0.5 border-y border-line bg-paper/95 backdrop-blur" role="toolbar" aria-label="Formatting">
        {tools.map((tool) => (
          <button
            key={tool.title}
            type="button"
            title={tool.title}
            aria-label={tool.title}
            aria-pressed={tool.on}
            onMouseDown={(e) => e.preventDefault()}
            onClick={tool.run}
            className={`${BUTTON} ${tool.className ?? ""}`}
          >
            {tool.label}
          </button>
        ))}
        <span className="w-px h-5 bg-line mx-1" aria-hidden="true" />
        <button
          type="button"
          title="Add a picture here"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => photoInput.current?.click()}
          className={`${BUTTON} gap-1.5 px-2.5 text-xs font-medium`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-4 h-4" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2.5" />
            <circle cx="9" cy="10" r="1.8" />
            <path d="M21 16l-5.5-5.5L6 19" strokeLinejoin="round" />
          </svg>
          Photo
        </button>
        <input ref={photoInput} type="file" accept="image/*,video/*" multiple onChange={pickPhotos} className="hidden" />
      </div>
      <EditorContent editor={editor} />
    </div>
  );
});

export default RichEditor;
