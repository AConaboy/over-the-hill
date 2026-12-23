import type { APIRoute } from "astro";
import { getGuestByToken, isLinkExpired } from "../../../lib/guests";
import { withdrawPlusOne } from "../../../lib/plusOnes";
import { textField } from "../../../lib/forms";

export const prerender = false;

// A guest withdraws a plus one's invite before they've replied: the plus
// one's link stops working, and the place is free again.
export const POST: APIRoute = async ({ request, redirect }) => {
  const form = await request.formData();
  const token = textField(form, "token") ?? "";
  const back = `/rsvp/${encodeURIComponent(token)}`;
  const inviter = await getGuestByToken(token);
  if (!inviter || isLinkExpired(inviter) || inviter.status === "cancelled") return redirect(back, 303);

  const withdrawn = await withdrawPlusOne(inviter, textField(form, "plusOneId") ?? "");
  return redirect(`${back}?plusone=${withdrawn ? "withdrawn" : "replied"}#plus-ones`, 303);
};
