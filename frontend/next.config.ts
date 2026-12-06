import type { NextConfig } from "next";

// The Go API is the only backend. REST calls are proxied through Next so the
// httpOnly session cookie is same-origin; WebSockets connect directly to the API.
const dev = process.env.NODE_ENV !== "production";
// Configuration lives in .env files only (frontend/.env.production, or
// .env.local for development). A production build without it would proxy the
// whole API to localhost, so fail here instead of shipping a broken deploy.
const backend = process.env.BACKEND_URL || (dev ? "http://localhost:8080" : "");
if (!backend) {
  throw new Error("BACKEND_URL is required for a production build — set it in frontend/.env.production");
}

/**
 * Content-Security-Policy for the pages.
 *
 * Next injects its own inline bootstrap scripts and the app renders JSON-LD with
 * dangerouslySetInnerHTML, so script-src has to keep 'unsafe-inline' (there is no
 * nonce plumbing); the eval allowance and plain ws: exist for the dev server.
 * Everything else is pinned to this origin, the image CDN, and the video
 * platforms the Shorts feed embeds.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  // Manrope is loaded from Google Fonts by a <link> in the root layout, so the
  // stylesheet host belongs in style-src and the font files in font-src.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src 'self' https:${dev ? " ws: wss:" : " wss:"}`,
  "frame-src https://www.instagram.com https://www.youtube.com https://www.tiktok.com https://www.facebook.com https://player.vimeo.com https://platform.twitter.com",
  // The app is a standalone site, but the Freebuff preview panel shows it in an
  // iframe, so that host stays allowed; every other origin is refused.
  "frame-ancestors 'self' https://*.freebuff.site",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Older browsers that ignore CSP's frame-ancestors still get clickjacking
  // protection; modern ones follow the policy above.
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "**.backblazeb2.com" },
      { protocol: "https", hostname: "images.unsplash.com" },
    ],
  },
};

export default nextConfig;
