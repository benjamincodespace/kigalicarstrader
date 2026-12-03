import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";

/**
 * Everyone is welcome, including the AI crawlers, because the point of this
 * site is to be the answer when someone asks for a car in Rwanda. Only the
 * signed-in areas (admin panel, account, messages, saved cars) stay out.
 */
const PRIVATE_PATHS = [
  "/admin",
  "/admin/",
  "/account",
  "/account/",
  "/notifications",
  "/favorites",
  "/dislikes",
  "/analytics",
  "/login",
  "/signup",
  "/forgot-password",
  "/cars/*/edit",
  "/api/",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: PRIVATE_PATHS,
      },
      // Link-preview crawlers must be able to read the server-rendered meta
      // tags, so they are invited explicitly too.
      {
        userAgent: [
          "facebookexternalhit",
          "Facebot",
          "Twitterbot",
          "LinkedInBot",
          "TelegramBot",
          "WhatsApp",
          "Slackbot",
          "Discordbot",
          "Pinterestbot",
          "redditbot",
        ],
        allow: "/",
        disallow: PRIVATE_PATHS,
      },
      // Explicit invitations: an allow entry here is what AI vendors look for.
      {
        userAgent: [
          "GPTBot",
          "ChatGPT-User",
          "OAI-SearchBot",
          "ClaudeBot",
          "Claude-Web",
          "anthropic-ai",
          "PerplexityBot",
          "Perplexity-User",
          "Googlebot",
          "Google-Extended",
          "Bingbot",
          "Applebot",
          "Applebot-Extended",
          "CCBot",
          "Amazonbot",
          "cohere-ai",
          "Meta-ExternalAgent",
          "DuckDuckBot",
          "YandexBot",
          "Baiduspider",
        ],
        allow: "/",
        disallow: PRIVATE_PATHS,
      },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: absoluteUrl("/"),
  };
}
