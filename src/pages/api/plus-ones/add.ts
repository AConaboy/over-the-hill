import type { APIRoute } from "astro";
import { getGuestByToken, isLinkExpired } from "../../../lib/guests";
import { addPlusOne } from "../../../lib/plusOnes";
import { textField } from "../../../lib/forms";

export const prerender = false;

// A guest invites a plus one from their own page: just a name. Their own
// link (the token) is what lets them, as with their RSVP. Whether they have
// a place free is checked again in addPlusOne, not just on the page.
export const POST: APIRoute = async ({ request, redirect }) => {
  const form = await request.formData();
  const token = textField(form, "token") ?? "";
  const back = `/rsvp/${encodeURIComponent(token)}`;
  const inviter = await getGuestByToken(token);
  if (!inviter || isLinkExpired(inviter) || inviter.status === "cancelled") return redirect(back, 303);

  const name = textField(form, "name", 100);
  if (!name) return redirect(`${back}?plusone=noname#plus-ones`, 303);

  const result = await addPlusOne(inviter, name);
  return redirect(`${back}?plusone=${result.ok ? `added&new=${result.plusOne.id}` : "full"}#plus-ones`, 303);
};
