import { developerFaqJsonLd, jsonLdString } from "@/lib/seo";

/**
 * The home page FAQ. It is server rendered with the page, so Google and AI
 * search read the answer "who built this site?" without running JavaScript.
 */
export function HomeFaqJsonLd() {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: jsonLdString(developerFaqJsonLd()) }}
    />
  );
}
