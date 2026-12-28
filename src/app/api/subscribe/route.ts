import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));

  // A hidden field people never see; bots that fill every box get a quiet "thanks".
  if (body.website) return NextResponse.json({ ok: true });

  const email = String(body.email ?? "").trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) {
    return NextResponse.json({ error: "That email doesn't look quite right." }, { status: 400 });
  }

  // Signing up twice is fine, and the answer is the same either way, so the
  // form never reveals who is already on the list.
  await prisma.subscriber.upsert({ where: { email }, update: {}, create: { email } });
  return NextResponse.json({ ok: true });
}
