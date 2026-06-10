import { NextRequest, NextResponse } from "next/server";

// This route runs entirely on the server, so the browser never talks to the
// image providers directly. Two keyless/free providers are tried in order:
//   1. Pollinations.ai  — fast, synchronous, no account needed.
//   2. AI Horde         — crowdsourced fallback (anonymous key "0000000000").
// Whichever succeeds first has its raw image bytes streamed back to the client.

export const runtime = "nodejs";
// Allow enough time for the (slower) AI Horde fallback to finish.
export const maxDuration = 120;

const MAX_PROMPT_LENGTH = 1000;

type ImageResult = { bytes: ArrayBuffer; contentType: string };

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

/** Provider 1: Pollinations — a single GET returns the image bytes. */
async function fromPollinations(prompt: string): Promise<ImageResult> {
  const url =
    "https://image.pollinations.ai/prompt/" +
    encodeURIComponent(prompt) +
    "?width=768&height=768&nologo=true&referrer=image-gen-demo";

  const res = await fetch(url, {
    headers: { Accept: "image/*" },
    // Pollinations can take a little while to render.
    signal: AbortSignal.timeout(60_000),
  });

  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok || !contentType.startsWith("image/")) {
    throw new Error(`Pollinations unavailable (status ${res.status})`);
  }
  return { bytes: await res.arrayBuffer(), contentType };
}

/** Provider 2: AI Horde — submit an async job, poll, then fetch the result. */
async function fromAiHorde(prompt: string): Promise<ImageResult> {
  const headers = {
    "Content-Type": "application/json",
    apikey: "0000000000", // anonymous key — no account required
    "Client-Agent": "image-gen-demo:1.0:github",
  };

  const submit = await fetch("https://aihorde.net/api/v2/generate/async", {
    method: "POST",
    headers,
    body: JSON.stringify({
      prompt,
      params: { width: 512, height: 512, steps: 20, n: 1 },
      models: ["stable_diffusion"],
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!submit.ok) {
    throw new Error(`AI Horde rejected the request (status ${submit.status})`);
  }

  const { id } = (await submit.json()) as { id?: string };
  if (!id) throw new Error("AI Horde did not return a job id");

  // Poll for completion. The free horde can be slow, so cap the total wait.
  const deadline = Date.now() + 100_000;
  let imageUrl: string | undefined;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 4_000));

    const status = await fetch(
      `https://aihorde.net/api/v2/generate/status/${id}`,
      { headers: { "Client-Agent": headers["Client-Agent"] }, signal: AbortSignal.timeout(20_000) },
    );
    if (!status.ok) continue;

    const data = (await status.json()) as {
      done?: boolean;
      faulted?: boolean;
      generations?: { img?: string }[];
    };
    if (data.faulted) throw new Error("AI Horde generation faulted");
    if (data.done) {
      imageUrl = data.generations?.[0]?.img;
      break;
    }
  }

  if (!imageUrl) throw new Error("AI Horde timed out before finishing");

  // Proxy the final image so the browser never fetches it directly.
  const img = await fetch(imageUrl, { signal: AbortSignal.timeout(30_000) });
  if (!img.ok) throw new Error("Failed to download the AI Horde image");
  return {
    bytes: await img.arrayBuffer(),
    contentType: img.headers.get("content-type") ?? "image/webp",
  };
}

export async function POST(req: NextRequest) {
  let prompt: unknown;
  try {
    ({ prompt } = await req.json());
  } catch {
    return jsonError("Invalid request body.", 400);
  }

  if (typeof prompt !== "string" || prompt.trim().length === 0) {
    return jsonError("Please enter a prompt.", 400);
  }
  if (prompt.length > MAX_PROMPT_LENGTH) {
    return jsonError(
      `Prompt is too long (max ${MAX_PROMPT_LENGTH} characters).`,
      400,
    );
  }

  const cleanPrompt = prompt.trim();
  const providers = [fromPollinations, fromAiHorde];
  const failures: string[] = [];

  for (const provider of providers) {
    try {
      const { bytes, contentType } = await provider(cleanPrompt);
      return new NextResponse(bytes, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "no-store",
        },
      });
    } catch (err) {
      failures.push(err instanceof Error ? err.message : String(err));
    }
  }

  return jsonError(
    `Image generation failed. ${failures.join(" / ")}`,
    502,
  );
}
