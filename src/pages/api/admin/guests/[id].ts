import type { APIRoute } from "astro";
import {
  getGuestById,
  markRegistered,
  updateGuestAsAdmin,
  ATTENDANCE_VALUES,
  CAMPING_VALUES,
  VEHICLE_VALUES,
  DAY_VALUES, INVITE_PHASES,
  LIFT_VALUES,
  GLAMPING_VALUES,
} from "../../../../lib/guests";
import { getPaymentSettings } from "../../../../lib/settings";
import { nextPayment } from "../../../../lib/payments";
import { isStripeConfigured } from "../../../../lib/stripe";
import { PLUS_ONES_MAX } from "../../../../lib/plusOnes";
import { checkboxField, choiceField, inviterNamesField, LONG_TEXT_MAX, performerFields, smallNumberField, textField } from "../../../../lib/forms";

export const prerender = false;

export const POST: APIRoute = async ({ params, request, redirect, locals }) => {
  const id = params.id;
  if (!id) {
    return redirect("/admin", 303);
  }

  const form = await request.formData();
  const name = textField(form, "name");
  // Both fields are validated in the browser too, so this only rejects
  // hand-crafted requests.
  const performer = performerFields(form);
  if (!name || !performer) {
    return redirect(`/admin/guests/${id}/edit`, 303);
  }

  await updateGuestAsAdmin(id, {
    name,
    ...performer,
    testPayer: checkboxField(form, "testPayer"),
    email: textField(form, "email"),
    phone: textField(form, "phone"),
    attendance: choiceField(form, "attendance", ATTENDANCE_VALUES) ?? "pending",
    arrivalDay: choiceField(form, "arrivalDay", DAY_VALUES),
    departureDay: choiceField(form, "departureDay", DAY_VALUES),
    camping: choiceField(form, "camping", CAMPING_VALUES),
    vehicle: choiceField(form, "vehicle", VEHICLE_VALUES),
    dietary: textField(form, "dietary", LONG_TEXT_MAX),
    accessibility: textField(form, "accessibility", LONG_TEXT_MAX),
    notes: textField(form, "notes", LONG_TEXT_MAX),
    lift: choiceField(form, "lift", LIFT_VALUES),
    liftFrom: textField(form, "liftFrom"),
    liftSeats: smallNumberField(form, "liftSeats", 20),
    glamping: choiceField(form, "glamping", GLAMPING_VALUES),
    invitePhase: choiceField(form, "invitePhase", INVITE_PHASES),
    inviterNames: inviterNamesField(form, "inviterNames"),
    // blank: the default number (src/lib/plusOnes.ts)
    plusOnesAllowed: smallNumberField(form, "plusOnesAllowed", PLUS_ONES_MAX),
  }, locals.hostEmail ?? "a host");

  // Same rule as a guest's own RSVP: marking someone attending registers
  // them straight away only if nothing is payable. Otherwise they need to
  // pay (or a host records a manual payment), which completes registration.
  const updated = await getGuestById(id);
  if (updated && updated.attendance === "yes" && !updated.registered_at) {
    const next = nextPayment(updated, await getPaymentSettings(), isStripeConfigured());
    if (next.kind === "none") await markRegistered(id);
  }

  return redirect("/admin", 303);
};
