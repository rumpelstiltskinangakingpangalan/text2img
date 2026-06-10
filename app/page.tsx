"use client";

import { useEffect, useRef, useState } from "react";

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  // Revoke the previous object URL whenever it changes / on unmount to avoid leaks.
  const lastUrl = useRef<string | null>(null);
  useEffect(() => {
    lastUrl.current = imageUrl;
    return () => {
      if (lastUrl.current) URL.revokeObjectURL(lastUrl.current);
    };
  }, [imageUrl]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const trimmed = prompt.trim();
    if (!trimmed) {
      setError("Please enter a prompt.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `Request failed (${res.status}).`);
      }

      const blob = await res.blob();
      setImageUrl(URL.createObjectURL(blob));
    } catch (err) {
      setImageUrl(null);
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="page">
      <div className="shell">
        <header className="header">
          <h1 className="title">AI Image Generator</h1>
          <p className="subtitle">
            Describe anything and turn it into an image — no API key required.
          </p>
        </header>

        <form className="form" onSubmit={handleSubmit}>
          <div className="input-row">
            <input
              className="input"
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="A cozy cabin in a snowy forest at dusk"
              disabled={loading}
              aria-label="Image prompt"
            />
            <button className="button" type="submit" disabled={loading}>
              {loading ? "Generating…" : "Generate"}
            </button>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </form>

        <div className="stage">
          {loading ? (
            <div className="loading">
              <div className="spinner" />
              <span>Generating your image…</span>
            </div>
          ) : imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt={prompt || "Generated image"} />
          ) : (
            <p className="placeholder">
              Your generated image will appear here.
            </p>
          )}
        </div>

        {imageUrl && !loading && (
          <div className="actions">
            <a
              className="download"
              href={imageUrl}
              download="generated-image.png"
            >
              Download image
            </a>
          </div>
        )}
      </div>
    </main>
  );
}
