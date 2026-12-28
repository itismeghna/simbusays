"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatShortDate } from "@/lib/format";

type Subscriber = { id: string; email: string; createdAt: Date };

export default function SubscriberList({ subscribers }: { subscribers: Subscriber[] }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  async function copyAll() {
    await navigator.clipboard.writeText(subscribers.map((s) => s.email).join(", "));
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  async function remove(s: Subscriber) {
    if (!confirm(`Remove ${s.email} from your list?`)) return;
    await fetch(`/api/subscribers/${s.id}`, { method: "DELETE" });
    router.refresh();
  }

  if (subscribers.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line py-16 text-center text-muted">
        No subscribers yet. They&apos;ll appear here as readers sign up.
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <p className="text-sm text-muted">
          {subscribers.length} {subscribers.length === 1 ? "subscriber" : "subscribers"}
        </p>
        <button onClick={copyAll} className="btn btn-secondary">
          {copied ? "Copied!" : "Copy all emails"}
        </button>
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {subscribers.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm truncate">{s.email}</p>
              <p className="text-xs text-faint">Joined {formatShortDate(new Date(s.createdAt))}</p>
            </div>
            <button onClick={() => remove(s)} className="btn btn-danger h-8 px-3">
              Remove
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
