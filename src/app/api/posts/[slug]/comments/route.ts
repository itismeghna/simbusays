import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { parseCommentImage } from "@/lib/media";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Log in to leave a comment." }, { status: 401 });
  }

  const { slug } = await params;
  const body = await request.json();
  const text = String(body.body ?? "").trim().slice(0, 2000);
  const imageUrl = parseCommentImage(body.imageUrl);

  if (imageUrl === undefined) {
    return NextResponse.json({ error: "That photo couldn't be attached." }, { status: 400 });
  }
  if (!text && !imageUrl) {
    return NextResponse.json({ error: "Comment can't be empty." }, { status: 400 });
  }

  const post = await prisma.post.findUnique({ where: { slug } });
  if (!post) {
    return NextResponse.json({ error: "Post not found." }, { status: 404 });
  }

  const comment = await prisma.comment.create({
    data: { postId: post.id, userId: user.id, body: text, imageUrl },
    include: { user: { select: { name: true } } },
  });

  return NextResponse.json({ comment }, { status: 201 });
}
