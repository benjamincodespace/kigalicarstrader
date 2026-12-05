import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";

/**
 * Cloudflare Workers build of the site. Static pages are served from the
 * Worker's assets; the three revalidating routes (sitemap, llms.txt,
 * llms-full.txt) keep their cache in the R2 bucket bound as
 * NEXT_INC_CACHE_R2_BUCKET, so a 900-second revalidate survives a cold Worker.
 */
export default defineCloudflareConfig({
  incrementalCache: r2IncrementalCache,
});
