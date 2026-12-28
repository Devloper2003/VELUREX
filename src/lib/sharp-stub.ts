/**
 * Build-time replacement for `sharp` on Cloudflare Workers.
 *
 * next.config.ts aliases "sharp" → this file when BUILD_TARGET=cloudflare:
 * workerd cannot execute native binaries (libvips), so rasterising the SVG
 * KOT receipt to PNG is impossible there. Calling through to this stub fails
 * with a clear, actionable error instead of a bundle-time crash.
 */
export default function sharpStub(): never {
  throw new Error(
    "sharp is not available on Cloudflare Workers — KOT image rendering is disabled there. " +
      "Deploy to Vercel/Docker/Node for WhatsApp KOT images, or send the text-only ticket."
  );
}
