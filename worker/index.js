const MAX_CHARS = 1000;

const digest = async (s) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

async function sameKey(given, expected) {
  if (!expected) return false;
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const cors = {
      "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN,
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Methods": "POST",
      "Vary": "Origin",
    };
    const fail = (status, code) => Response.json({ error: code }, { status, headers: cors });

    if (origin !== env.ALLOWED_ORIGIN) return fail(403, "origin");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return fail(405, "method");

    // Лимит стоит до проверки ключа, чтобы ключ нельзя было перебирать.
    const ip = request.headers.get("CF-Connecting-IP") ?? "local";
    const { success } = await env.LIMITER.limit({ key: ip });
    if (!success) return fail(429, "too_fast");

    const key = (request.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    if (!(await sameKey(key, env.LINK_KEY))) return fail(401, "link");

    const body = await request.json().catch(() => null);
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text) return fail(400, "empty");
    if (text.length > MAX_CHARS) return fail(413, "too_long");

    let fish;
    try {
      fish = await fetch(env.FISH_URL, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${env.FISH_API_KEY}`,
          "Content-Type": "application/json",
          "model": env.FISH_MODEL,
        },
        body: JSON.stringify({ text, reference_id: env.VOICE_ID, format: "mp3" }),
      });
    } catch {
      return fail(502, "voice_service");
    }

    if (!fish.ok) {
      console.error("Fish Audio", fish.status, (await fish.text()).slice(0, 500));
      return fail(fish.status === 429 ? 429 : 502, fish.status === 429 ? "busy" : "voice_service");
    }
    return new Response(fish.body, {
      headers: { ...cors, "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
    });
  },
};
