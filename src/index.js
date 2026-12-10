
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/generate" && request.method === "POST") {
      try {
        const { prompt } = await request.json();

        if (!prompt || typeof prompt !== "string" || prompt.length > 3000) {
          return Response.json(
            { error: "Please enter a valid prompt." },
            { status: 400 }
          );
        }

        const aiResponse = await env.AI.run(
          "@cf/google/gemma-4-26b-a4b-it",
          {
            messages: [
              {
                role: "system",
                content: "You are AETHER LABS, a professional social media and business content creation assistant. Follow the user's instructions carefully. Produce polished, original, useful content."
              },
              {
                role: "user",
                content: prompt
              }
            ],
            chat_template_kwargs: {
              enable_thinking: false
            },
            max_tokens: 1000
          }
        );

        return Response.json({
          success: true,
          result: aiResponse.response || JSON.stringify(aiResponse)
        });

      } catch (error) {
        return Response.json(
          { error: "AI service failed. Please try again later." },
          { status: 500 }
        );
      }
    }

    return env.ASSETS.fetch(request);
  }
};

