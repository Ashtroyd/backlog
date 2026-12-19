import { mailConfigured } from "@/lib/server/mail";

/** Whether this server can send email; the settings card hides itself when not. */
export async function GET() {
  return Response.json({ configured: mailConfigured() }, { headers: { "Cache-Control": "no-store" } });
}
