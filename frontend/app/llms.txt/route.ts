import { buildLlms } from "@/lib/llms";

export const revalidate = 900;

export async function GET() {
  return new Response(await buildLlms(false), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=900, stale-while-revalidate=86400",
    },
  });
}
