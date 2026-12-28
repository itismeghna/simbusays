import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";
import Image from "next/image";
import { PHOTO_PREFIX } from "@/lib/post-format";

export type PlaceablePhoto = { url: string; type: string };

/**
 * A post's words, with its formatting and any photos placed in the text.
 * Raw HTML is never rendered, and a photo only appears if it belongs to this
 * post, so nothing a writer types can pull in outside content.
 */
export default function PostBody({
  body,
  photos,
  preview = false,
}: {
  body: string;
  /** This post's photos, by the name the text uses for them. */
  photos: Map<string, PlaceablePhoto>;
  /** In the editor's preview, photos may not be uploaded yet. */
  preview?: boolean;
}) {
  const components: Components = {
    // A paragraph holding only a photo becomes the photo, so figures aren't nested in <p>.
    p({ node, children }) {
      const only = node?.children.length === 1 ? node.children[0] : null;
      if (only && only.type === "element" && only.tagName === "img") return <>{children}</>;
      return <p>{children}</p>;
    },
    img({ src, alt }) {
      const name = typeof src === "string" && src.startsWith(PHOTO_PREFIX) ? src.slice(PHOTO_PREFIX.length) : null;
      const photo = name ? photos.get(name) : undefined;
      if (!photo) {
        return preview ? (
          <span className="block my-8 rounded-xl border border-dashed border-line py-8 text-center text-sm text-muted">
            This photo isn&apos;t in the post&apos;s photos any more.
          </span>
        ) : null;
      }
      const caption = alt?.trim();
      return (
        <figure className="my-10">
          {photo.type === "video" ? (
            <video src={photo.url} controls playsInline className="w-full max-h-[80vh] rounded-xl bg-ink" />
          ) : preview ? (
            // Previews can be local files that aren't uploaded yet, so next/image can't load them.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo.url} alt={caption ?? ""} className="w-full h-auto max-h-[85vh] object-contain rounded-xl bg-subtle" />
          ) : (
            <Image
              src={photo.url}
              alt={caption ?? ""}
              width={0}
              height={0}
              sizes="(min-width: 768px) 720px, 100vw"
              loading="lazy"
              className="w-full h-auto max-h-[85vh] object-contain rounded-xl bg-subtle"
            />
          )}
          {caption && <figcaption>{caption}</figcaption>}
        </figure>
      );
    },
    a({ href, children }) {
      const external = typeof href === "string" && /^https?:\/\//.test(href);
      return (
        <a href={href} {...(external && { target: "_blank", rel: "noopener noreferrer" })}>
          {children}
        </a>
      );
    },
  };

  return (
    <div className="post-body">
      <Markdown
        remarkPlugins={[[remarkGfm, { singleTilde: false }], remarkBreaks]}
        components={components}
        urlTransform={(url) => (url.startsWith(PHOTO_PREFIX) ? url : defaultUrlTransform(url))}
      >
        {body.replace(/\r\n/g, "\n")}
      </Markdown>
    </div>
  );
}
