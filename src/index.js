
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // API: Generate Content
    if (url.pathname === "/api/generate") {
      if (request.method !== "POST") {
        return Response.json(
          { error: "Method not allowed." },
          { status: 405 }
        );
      }

      try {
        // 1. Check configuration
        const missing = [];

        if (!env.AI) missing.push("AI");
        if (!env.USAGE) missing.push("USAGE");
        if (!env.SUPABASE_URL) missing.push("SUPABASE_URL");
        if (!env.SUPABASE_PUBLISHABLE_KEY) {
          missing.push("SUPABASE_PUBLISHABLE_KEY");
        }

        if (missing.length > 0) {
          return Response.json(
            { error: "Missing configuration: " + missing.join(", ") },
            { status: 500 }
          );
        }

        // 2. Verify login token
        const authorization = request.headers.get("Authorization");

        if (!authorization || !authorization.startsWith("Bearer ")) {
          return Response.json(
            { error: "Please log in first." },
            { status: 401 }
          );
        }

        const supabaseUrl = env.SUPABASE_URL.replace(/\/+$/, "");

        const authResponse = await fetch(
          `${supabaseUrl}/auth/v1/user`,
          {
            method: "GET",
            headers: {
              apikey: env.SUPABASE_PUBLISHABLE_KEY,
              Authorization: authorization
            }
          }
        );

        if (!authResponse.ok) {
          return Response.json(
            { error: "Session expired. Please log in again." },
            { status: 401 }
          );
        }

        const user = await authResponse.json();

        if (!user?.id) {
          return Response.json(
            { error: "User verification failed." },
            { status: 401 }
          );
        }

        // 3. Validate prompt
        let body;

        try {
          body = await request.json();
        } catch {
          return Response.json(
            { error: "Invalid request data." },
            { status: 400 }
          );
        }

        const prompt = body?.prompt;

        if (
          typeof prompt !== "string" ||
          !prompt.trim() ||
          prompt.length > 3000
        ) {
          return Response.json(
            { error: "Please enter a valid prompt (maximum 3000 characters)." },
            { status: 400 }
          );
        }

        // 4. India date
        const today = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit"
        }).format(new Date());

        // 5. Daily usage limit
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

        // 6. Generate with Cloudflare AI
        const aiResponse = await env.AI.run(
          "@cf/google/gemma-4-26b-a4b-it",
          {
            messages: [
              {
                role: "system",
                content:
                  "You are AETHER LABS, a professional AI assistant for social media and business content. Create original, polished, engaging and useful content. Follow the user's requested language, tone and format."
              },
              {
                role: "user",
                content: prompt.trim()
              }
            ],
            chat_template_kwargs: {
              enable_thinking: false
            },
            max_completion_tokens: 1000
          }
        );

        // 7. Extract text from supported response formats
        let result =
          aiResponse?.response ??
          aiResponse?.output ??
          aiResponse?.choices?.[0]?.message?.content ??
          aiResponse?.result?.response ??
          aiResponse?.result?.output ??
          aiResponse?.result?.choices?.[0]?.message?.content ??
          aiResponse?.output_text ??
          null;

        if (Array.isArray(result)) {
          result = result
            .map(item =>
              typeof item === "string"
                ? item
                : item?.text || ""
            )
            .filter(Boolean)
            .join("\n");
        }

        if (result && typeof result === "object") {
          result = result.content || JSON.stringify(result);
        }

        if (typeof result === "string") {
          result = result.trim();
        }

        if (!result) {
          const receivedFields =
            aiResponse && typeof aiResponse === "object"
              ? Object.keys(aiResponse).join(", ")
              : typeof aiResponse;

          console.error(
            "AETHER unexpected AI response:",
            JSON.stringify(aiResponse)
          );

          return Response.json(
            {
              error:
                "AI response format unexpected. Received fields: " +
                (receivedFields || "none")
            },
            { status: 502 }
          );
        }

        // 8. Save usage only after successful generation
        const newUsed = used + 1;

        await env.USAGE.put(key, String(newUsed), {
          expirationTtl: 172800
        });

        // 9. Return content
        return Response.json({
          success: true,
          result: result,
          remaining: Math.max(0, 10 - newUsed)
        });

      } catch (error) {
        console.error("AETHER ERROR:", error);

        return Response.json(
          {
            error: "AI request failed. Please try again.",
            debugMessage: error?.message || "Unknown error"
          },
          { status: 500 }
        );
      }
    }

    // 10. Serve website
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("AETHER LABS Worker is running.", {
      status: 404
    });
  }
};

