"use client";

import { useState } from "react";

export default function SubscribeBox() {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("loading");
    setError("");

    const res = await fetch("/api/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, website }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Something went wrong. Try again?");
      setStatus("error");
      return;
    }
    setStatus("done");
  }

  return (
    <section className="mt-16 rounded-2xl bg-subtle px-6 py-8 sm:px-8 text-center">
      <h2 className="font-display text-2xl font-medium tracking-tight mb-2">
        Get new stories by email
      </h2>
      {status === "done" ? (
        <p className="text-muted">
          Thank you! Simbu will let you know when the next story is up.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted mb-5">
            One short email when a new post goes up. No spam, and you can leave any time.
          </p>
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2 max-w-md mx-auto">
            <label htmlFor="subscribe-email" className="sr-only">
              Your email
            </label>
            <input
              id="subscribe-email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input flex-1"
            />
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              className="hidden"
              name="website"
            />
            <button type="submit" disabled={status === "loading"} className="btn btn-primary h-10">
              {status === "loading" ? "Subscribing…" : "Subscribe"}
            </button>
          </form>
          {error && <p className="text-sm text-danger mt-3">{error}</p>}
        </>
      )}
    </section>
  );
}
