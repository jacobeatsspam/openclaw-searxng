import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import { Type } from "@sinclair/typebox";
import { fetch as nodeFetch } from "undici";

const searxngPlugin = {
  id: "searxng",
  name: "SearXNG Search",
  description: "Search via SearXNG metasearch engine",
  kind: "tool",
  configSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      url: {
        type: "string",
        description: "SearXNG instance URL",
        default: "http://ix-searxng-searxng-1:8080"
      },
      category: {
        type: "string",
        description: "Search category",
        default: "general"
      },
      language: {
        type: "string",
        description: "Language code",
        default: "en"
      }
    }
  },
  register(api: OpenClawPluginApi) {
    api.registerTool(
      (ctx) => {
        const config = ctx.config.plugins?.searxng || {};
        const url = (config.url as string) || "http://ix-searxng-searxng-1:8080";
        const category = (config.category as string) || "general";
        const language = (config.language as string) || "en";

        return {
          name: "searxng_search",
          label: "SearXNG Search",
          description: `Search SearXNG (${url}, category: ${category}, language: ${language})`,
          parameters: Type.Object({
            query: Type.String({
              description: "Search query"
            }),
            count: Type.Optional(
              Type.Number({
                description: "Number of results (1-20)",
                default: 10
              })
            ),
            category: Type.Optional(
              Type.String({
                description: "Search category (overrides default)"
              })
            ),
            language: Type.Optional(
              Type.String({
                description: "Language code (overrides default)"
              })
            ),
            timeRange: Type.Optional(
              Type.String({
                description: "Time range: day, week, month, year"
              })
            )
          }),
          async execute(_id: string, params: Record<string, unknown>) {
            const searchQuery = String(params.query);
            const count = typeof params.count === "number"
              ? Math.min(Math.max(params.count, 1), 20)
              : 10;
            const cat = (params.category as string) || category;
            const lang = (params.language as string) || language;
            const timeRange = params.timeRange as string | undefined;

            const baseUrl = url.replace(/\/$/, "");
            const searchUrl = `${baseUrl}/search`;

            const formData = new URLSearchParams();
            formData.append("q", searchQuery);
            formData.append("category", cat);
            formData.append("language", lang);
            formData.append("format", "json");

            if (timeRange) {
              formData.append("time_range", timeRange);
            }

            try {
              const response = await nodeFetch(searchUrl, {
                method: "POST",
                headers: {
                  "Content-Type": "application/x-www-form-urlencoded"
                },
                body: formData.toString(),
                redirect: "follow"
              });

              if (!response.ok) {
                throw new Error(`SearXNG returned ${response.status}: ${response.statusText}`);
              }

              const data = await response.json();

              if (!data.results || !Array.isArray(data.results)) {
                throw new Error("Invalid SearXNG response: missing 'results' array");
              }

              const results = data.results.slice(0, count).map((r: any) => ({
                title: r.title || "Untitled",
                url: r.url || "",
                snippet: (r.content || r.parsed_url || r.link || "").replace(/<[^>]*>/g, "").trim()
              }));

              return {
                content: [
                  {
                    type: "text",
                    text: `Found ${results.length} results for "${searchQuery}"\n\n` +
                          results.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet}`).join("\n\n")
                  }
                ],
                details: data
              };

            } catch (error) {
              const errorMessage = error instanceof Error ? error.message : String(error);
              throw new Error(`SearXNG search failed: ${errorMessage}`);
            }
          }
        };
      },
      { names: ["searxng_search"] }
    );
  }
};

export default searxngPlugin;