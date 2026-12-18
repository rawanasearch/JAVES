import { guard } from "@/lib/guard";
import { ingestWebhook } from "@/lib/whatsapp";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Meta's one-time setup handshake: verifies you control this URL before it will send real traffic here.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token && token === process.env.WABA_VERIFY_TOKEN && challenge) {
    return new Response(challenge, { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

// Incoming WhatsApp messages from contacts. This only STORES them (lib/whatsapp.ts's inbox table) for a
// human to read in Settings -> WhatsApp and reply to by hand (or via /api/whatsapp/send, which itself
// still refuses to send to anyone not already in the opted-in contacts list) - it does not auto-reply,
// so a stranger messaging the business number can never make the AI message anyone on its own.
export async function POST(req: Request) {
  const g = await guard(req, { bucket: "whatsapp-webhook", perMin: 120 });
  if (!g.ok) return g.res!;
  let payload: unknown = {};
  try { payload = await req.json(); } catch { return new Response("bad payload", { status: 400 }); }
  try { ingestWebhook(payload); } catch { /* malformed event from Meta's side - ack anyway, nothing to retry */ }
  return new Response("OK", { status: 200 }); // Meta expects a fast 200, regardless of content
}
