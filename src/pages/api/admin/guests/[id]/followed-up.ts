import type { APIRoute } from "astro";
import { markPaymentFollowedUp } from "../../../../../lib/guests";

export const prerender = false;

/** Marks a guest followed up about paying (sent=1) or not (sent=0), like
 * ./sent.ts for invites: admin.js posts here after "Copy reminder" or the
 * Followed up tick box and gets JSON back; without JavaScript the tick box
 * is a form that comes back to the guest's row. */
export const POST: APIRoute = async ({ params, request, redirect, locals }) => {
  const id = params.id;
  const form = await request.formData();
  const done = form.get("sent") === "1";
  const how = form.get("how") === "copied" ? "copied the reminder" : "marked by hand";
  if (id) await markPaymentFollowedUp(id, done, locals.hostEmail ?? "a host", how);

  if (request.headers.get("accept")?.includes("application/json")) {
    return Response.json({ ok: true, sent: done });
  }
  const back = form.get("back");
  // only ever back into admin (never an arbitrary or //other-site URL)
  const safeBack = typeof back === "string" && /^\/admin(\/[\w\-/]*)?(\?[\w=&%\-.]*)?$/.test(back) ? back : "/admin";
  const anchor = form.get("anchor");
  const hash = typeof anchor === "string" && /^[\w-]{1,80}$/.test(anchor) ? `#${anchor}` : "";
  return redirect(safeBack + hash, 303);
};
