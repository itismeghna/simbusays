/**
 * "Publish for me": puts posts from content/imports/<slug>/ on the site.
 *
 * Runs before `next build`. Each folder holds:
 *   post.json  – { "title": "...", "category": "Nature" }   (optional "slug")
 *   body.md    – the story; pictures written as ![caption](photo:local-file.jpg)
 *   the picture files named in body.md
 * A picture can also be one already on the site (photo:<storage file name>),
 * or a piece cut from one: post.json "crops": { "pie.jpg": { "from": "<storage
 * file name>", "left": 0, "top": 0, "width": 100, "height": 100 } }.
 *
 * A folder is imported once per version of its files: a marker named after a
 * hash of the files is claimed in storage first, so later builds skip it.
 * If a post with the slug exists it is replaced in place (comments kept); a
 * copy of the old version is saved in storage next to the marker.
 * Any error stops the build, so the live site stays as it was.
 */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import slugify from "slugify";
import { createClient } from "@supabase/supabase-js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { makeExcerpt } from "../src/lib/format";
import { isCategory } from "../src/lib/categories";

const ROOT = path.join(process.cwd(), "content", "imports");
const BUCKET = "media";
const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
};

/** A file name the site's storage gives out: a random id plus an extension. */
const STORED_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$/;

type Folder = { dir: string; name: string };

function folders(): Folder[] {
  if (!fs.existsSync(ROOT)) return [];
  return fs
    .readdirSync(ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(ROOT, d.name, "post.json")))
    .map((d) => ({ dir: path.join(ROOT, d.name), name: d.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function hashFolder(dir: string) {
  const h = crypto.createHash("sha256");
  for (const f of fs.readdirSync(dir).sort()) {
    h.update(f).update("\0").update(fs.readFileSync(path.join(dir, f))).update("\0");
  }
  return h.digest("hex").slice(0, 16);
}

async function main() {
  const list = folders();
  if (list.length === 0) return;

  const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
  });
  const storage = supabase.storage.from(BUCKET);
  const prisma = new PrismaClient({ adapter: new PrismaPg(process.env.DATABASE_URL!) });

  try {
    for (const { dir, name } of list) {
      const meta = JSON.parse(fs.readFileSync(path.join(dir, "post.json"), "utf8"));
      const title = String(meta.title ?? "").trim();
      const category = meta.category ?? null;
      const slug = String(meta.slug ?? slugify(title, { lower: true, strict: true }));
      let body = fs.readFileSync(path.join(dir, "body.md"), "utf8").replace(/\r\n/g, "\n").trim();
      const crops: Record<string, { from: string; left: number; top: number; width: number; height: number }> =
        meta.crops ?? {};
      const uploadBytes = async (bytes: Buffer, ext: string, label: string) => {
        const stored = `${crypto.randomUUID()}${ext}`;
        const up = await storage.upload(stored, bytes, { contentType: TYPES[ext] });
        if (up.error) throw new Error(`${name}: upload of ${label} failed: ${up.error.message}`);
        return stored;
      };
      const download = async (stored: string) => {
        if (!STORED_NAME.test(stored)) throw new Error(`${name}: not a stored picture: ${stored}`);
        const res = await fetch(storage.getPublicUrl(stored).data.publicUrl);
        if (!res.ok) throw new Error(`${name}: could not fetch ${stored} (${res.status})`);
        return Buffer.from(await res.arrayBuffer());
      };
      if (!title || !body || !slug) throw new Error(`${name}: title and body.md are required`);
      if (category !== null && !isCategory(category)) throw new Error(`${name}: unknown category ${category}`);

      const version = hashFolder(dir);
      const marker = `imports/${slug}/${version}.json`;
      const claim = await storage.upload(marker, JSON.stringify({ startedAt: new Date().toISOString() }), {
        contentType: "application/json",
        upsert: false,
      });
      if (claim.error) {
        const e = claim.error as { message?: string; statusCode?: string; status?: number };
        const already = e.statusCode === "409" || e.status === 409 || /exists|duplicate/i.test(e.message ?? "");
        if (already) {
          console.log(`import: ${slug} is up to date`);
          continue;
        }
        throw new Error(`${name}: could not start import: ${e.message}`);
      }

      try {
        // Upload each picture once, in the order it appears in the story.
        const media: { url: string; type: string }[] = [];
        const renamed = new Map<string, string>();
        for (const m of body.matchAll(/\]\(photo:([^)\s]+)\)/g)) {
          const local = m[1];
          if (renamed.has(local)) continue;
          const file = path.join(dir, path.basename(local));
          const ext = path.extname(local).toLowerCase();
          if (!TYPES[ext]) throw new Error(`${name}: unsupported picture ${local}`);
          let stored: string;
          if (fs.existsSync(file)) {
            stored = await uploadBytes(fs.readFileSync(file), ext, local);
          } else if (crops[local]) {
            const c = crops[local];
            const source = await download(c.from);
            const { default: sharp } = await import("sharp");
            const cut = await sharp(source)
              .extract({ left: c.left, top: c.top, width: c.width, height: c.height })
              .jpeg({ quality: 88 })
              .toBuffer();
            stored = await uploadBytes(cut, ".jpg", local);
          } else if (STORED_NAME.test(local)) {
            await download(local); // make sure it is really there
            stored = local;
          } else {
            throw new Error(`${name}: missing picture ${local}`);
          }
          renamed.set(local, stored);
          media.push({
            url: storage.getPublicUrl(stored).data.publicUrl,
            type: TYPES[ext].startsWith("video/") ? "video" : "image",
          });
        }
        body = body.replace(/\]\(photo:([^)\s]+)\)/g, (_all, local) => `](photo:${renamed.get(local)})`);
        const rows = media.map((m, order) => ({ ...m, order }));

        const existing = await prisma.post.findUnique({ where: { slug }, include: { media: true } });
        if (existing) {
          const backup = {
            title: existing.title,
            body: existing.body,
            category: existing.category,
            media: existing.media.map((m) => ({ url: m.url, type: m.type, order: m.order })),
          };
          const saved = await storage.upload(`imports/${slug}/${version}-before.json`, JSON.stringify(backup), {
            contentType: "application/json",
            upsert: true,
          });
          if (saved.error) throw new Error(`${name}: could not save a copy of the old post: ${saved.error.message}`);
          await prisma.$transaction([
            prisma.media.deleteMany({ where: { postId: existing.id } }),
            prisma.post.update({
              where: { id: existing.id },
              data: { title, body, excerpt: makeExcerpt(body), category, status: "PUBLISHED", media: { create: rows } },
            }),
          ]);
          console.log(`import: replaced ${slug} (${rows.length} pictures)`);
        } else {
          const admin = await prisma.user.findFirst({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" } });
          if (!admin) throw new Error("no admin user to publish as");
          await prisma.post.create({
            data: {
              title,
              slug,
              body,
              excerpt: makeExcerpt(body),
              category,
              status: "PUBLISHED",
              authorId: admin.id,
              media: { create: rows },
            },
          });
          console.log(`import: published ${slug} (${rows.length} pictures)`);
        }
        await storage.upload(marker, JSON.stringify({ importedAt: new Date().toISOString() }), {
          contentType: "application/json",
          upsert: true,
        });
      } catch (err) {
        await storage.remove([marker]); // let the next build try again
        throw err;
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("import failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
