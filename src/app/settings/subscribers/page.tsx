import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import SubscriberList from "@/components/SubscriberList";

export const dynamic = "force-dynamic";

export default async function SubscribersPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/");

  const subscribers = await prisma.subscriber.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, email: true, createdAt: true },
  });

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-12">
      <h1 className="font-display text-3xl font-medium tracking-tight mb-2">Subscribers</h1>
      <p className="text-muted mb-10">
        Readers who asked to hear about new posts. When you publish, copy the emails and paste
        them into the <strong className="font-medium text-ink">Bcc</strong>{" "}
        line of an email, so
        nobody sees anyone else&apos;s address.
      </p>
      <SubscriberList subscribers={subscribers} />
    </div>
  );
}
