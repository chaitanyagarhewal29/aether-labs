
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/generate" && request.method === "POST") {
      try {
        const missing = [];

if (!env.AI) missing.push("AI");
if (!env.USAGE) missing.push("USAGE");
if (!env.SUPABASE_URL) missing.push("SUPABASE_URL");
if (!env.SUPABASE_PUBLISHABLE_KEY) missing.push("SUPABASE_PUBLISHABLE_KEY");

if (missing.length > 0) {
  return Response.json(
    { error: "Missing: " + missing.join(", ") },
    { status: 500 }
  );
}

        // Verify logged-in user with Supabase
        const token = request.headers.get("Authorization");

        if (!token || !token.startsWith("Bearer ")) {
          return Response.json(
            { error: "Please log in first." },
            { status: 401 }
          );
        }

        const authResponse = await fetch(
          `${env.SUPABASE_URL}/auth/v1/user`,
          {
            headers: {
              "apikey": env.SUPABASE_PUBLISHABLE_KEY,
              "Authorization": token
            }
          }
        );

        if (!authResponse.ok) {
          return Response.json(
            { error: "Your session is invalid. Please log in again." },
            { status: 401 }
          );
        }

        const user = await authResponse.json();

        if (!user.id) {
          return Response.json(
            { error: "User verification failed." },
            { status: 401 }
          );
        }

        const { prompt } = await request.json();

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

        const today = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit"
        }).format(new Date());

        const key = `user:${user.id}:${today}`;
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
  console.error("AETHER ERROR:", error);

  return Response.json(
    {
      error: error.message || "Unknown server error"
    },
    { status: 500 }
  );
      }

    return env.ASSETS.fetch(request);
  }
};


