
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/generate" && request.method === "POST") {
      try {
        if (!env.USAGE) {
          return Response.json(
            { error: "Usage limit is not configured." },
            { status: 500 }
          );
        }

        const body = await request.json();
        const prompt = body.prompt;

        if (
          typeof prompt !== "string" ||
          !prompt.trim() ||
          prompt.length > 3000
        ) {
          return Response.json(
            { error: "Please enter a valid prompt." },
            { status: 400 }
          );
        }

        // Hash IP so the raw IP is not stored in KV.
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const hashBuffer = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(ip)
        );

        const ipHash = Array.from(new Uint8Array(hashBuffer))
          .map(b => b.toString(16).padStart(2, "0"))
          .join("");

        const today = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit"
        }).format(new Date());

        const key = `daily:${ipHash}:${today}`;
        const used = Number(await env.USAGE.get(key) || 0);

        if (used >= 10) {
          return Response.json(
            {
              error: "Daily free limit reached. Try again tomorrow.",
              remaining: 0
            },
            { status: 429 }
          );
        }

        const aiResponse = await env.AI.run(
          "@cf/google/gemma-4-26b-a4b-it",
          {
            messages: [
              {
                role: "system",
                content: "You are AETHER LABS, a professional social media and business content assistant. Create polished, original and useful content."
              },
              {
                role: "user",
                content: prompt.trim()
              }
            ],
            chat_template_kwargs: {
              enable_thinking: false
            },
            max_tokens: 1000
          }
        );

        const result =
          aiResponse.response || JSON.stringify(aiResponse);

        const newUsed = used + 1;

        await env.USAGE.put(key, String(newUsed), {
          expirationTtl: 172800
        });

        return Response.json({
          success: true,
          result,
          remaining: 10 - newUsed
        });

      } catch (error) {
        return Response.json(
          { error: "AI service failed. Please try again." },
          { status: 500 }
        );
      }
    }

    return env.ASSETS.fetch(request);
  }
};


