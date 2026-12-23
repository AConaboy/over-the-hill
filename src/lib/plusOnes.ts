import { getDb } from "./db";
import { eventStatement, newExpiry, newId, nowIso, type Guest } from "./guests";

// Plus ones (migrations/0027_plus_ones.sql). A guest who has paid something
// can invite plus ones from their own page: they type a name, and get that
// person's own link to send, just as hosts do from admin. Each plus one is
// an ordinary guest (RSVP, pay, ticket).
//
// - How many: the default number (a setting), or a host's own number for
//   that guest (which applies whatever they've paid, and at any level).
// - Levels: the hosts' guests are level 0, their plus ones level 1, and so
//   on. With the "levels" setting at 0 (the default) only level 0 can
//   invite; at 1, plus ones can invite too (but not theirs); and so on.
// - A place is free again when the inviter withdraws an unanswered invite
//   (the link stops working), or the plus one says no. A host cancelling a
//   plus one's place frees it too.
// - Only hosts issue fresh links: an inviter can't refresh a plus one's
//   expired link (see the links-are-host-issued rule in guests.ts).

export interface PlusOneSettings {
  /** Plus ones each guest may invite by default. */
  perGuest: number;
  /** How many levels of plus ones may invite their own (0 = none). */
  levels: number;
}

export const DEFAULT_PLUS_ONE_SETTINGS: PlusOneSettings = { perGuest: 1, levels: 0 };
/** Upper limit for either setting, and for a host's number for one guest. */
export const PLUS_ONES_MAX = 20;

export async function getPlusOneSettings(): Promise<PlusOneSettings> {
  const { results } = await getDb()
    .prepare("select key, value from settings where key in ('plus_ones_default', 'plus_one_levels')")
    .all<{ key: string; value: string }>();
  const values = new Map(results.map((row) => [row.key, Number(row.value)]));
  const read = (key: string, fallback: number) => {
    const n = values.get(key);
    return n !== undefined && Number.isInteger(n) && n >= 0 ? n : fallback;
  };
  return {
    perGuest: read("plus_ones_default", DEFAULT_PLUS_ONE_SETTINGS.perGuest),
    levels: read("plus_one_levels", DEFAULT_PLUS_ONE_SETTINGS.levels),
  };
}

export async function savePlusOneSettings(settings: PlusOneSettings): Promise<void> {
  const db = getDb();
  const timestamp = nowIso();
  const upsert = (key: string, value: number) =>
    db
      .prepare(
        `insert into settings (key, value, updated_at) values (?, ?, ?)
         on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at`,
      )
      .bind(key, String(value), timestamp);
  await db.batch([upsert("plus_ones_default", settings.perGuest), upsert("plus_one_levels", settings.levels)]);
}

type AllowanceFields = Pick<Guest, "attendance" | "status" | "amount_paid_pence" | "plus_one_level" | "plus_ones_allowed">;

/** How many plus ones this guest may have in all, right now. Nobody who
 * isn't coming (or whose place is cancelled) can invite. `assumePaid`
 * answers "how many once they've paid?", for the note on their page. */
export function plusOneAllowance(guest: AllowanceFields, settings: PlusOneSettings, { assumePaid = false } = {}): number {
  if (guest.attendance !== "yes" || guest.status === "cancelled") return 0;
  if (guest.plus_ones_allowed !== null) return guest.plus_ones_allowed;
  if (!assumePaid && (guest.amount_paid_pence ?? 0) <= 0) return 0;
  if (guest.plus_one_level > settings.levels) return 0;
  return settings.perGuest;
}

// Plus ones taking up one of their inviter's places: everyone they invited
// except those who've said no, or whose place a host cancelled.
const TAKES_A_PLACE = "attendance <> 'no' and status <> 'cancelled'";

export type PlusOne = Pick<
  Guest,
  "id" | "name" | "token" | "attendance" | "status" | "registered_at" | "invite_sent_at" | "token_expires_at"
>;

export async function listPlusOnes(inviterId: string): Promise<PlusOne[]> {
  const { results } = await getDb()
    .prepare(
      `select id, name, token, attendance, status, registered_at, invite_sent_at, token_expires_at
       from guests where invited_by_guest_id = ? order by created_at, rowid`,
    )
    .bind(inviterId)
    .all<PlusOne>();
  return results;
}

/** The places a guest's plus ones are using. */
export function placesUsed(plusOnes: Pick<PlusOne, "attendance" | "status">[]): number {
  return plusOnes.filter((p) => p.attendance !== "no" && p.status !== "cancelled").length;
}

export type AddPlusOneResult = { ok: true; plusOne: Guest } | { ok: false; reason: "no_places" };

/** Adds a plus one for this guest, if they have a place free. The check and
 * the insert are one statement, so two quick submits can't both take the
 * last place. Their link counts as sent (the inviter has it to send), so
 * its 30 days start now. */
export async function addPlusOne(inviter: Guest, name: string): Promise<AddPlusOneResult> {
  const db = getDb();
  const allowance = plusOneAllowance(inviter, await getPlusOneSettings());
  const id = newId();
  const now = nowIso();
  const insert = await db
    .prepare(
      `insert into guests (id, token, token_expires_at, name, invite_sent_at, invited_by_guest_id, plus_one_level, created_at, updated_at)
       select ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?5, ?5
       where (select count(*) from guests where invited_by_guest_id = ?6 and ${TAKES_A_PLACE}) < ?8`,
    )
    .bind(id, newId(), newExpiry(), name, now, inviter.id, inviter.plus_one_level + 1, allowance)
    .run();
  if (insert.meta.changes !== 1) return { ok: false, reason: "no_places" };

  await db.batch([
    eventStatement(db, id, "guest", "invite", `Invited as a plus one by ${inviter.name}`),
    eventStatement(db, inviter.id, "guest", "plus_one", `Invited a plus one: ${name}`),
  ]);
  const plusOne = await db.prepare("select * from guests where id = ?").bind(id).first<Guest>();
  if (!plusOne) throw new Error(`Plus one ${id} not found after adding`);
  return { ok: true, plusOne };
}

/** Withdraws an invite the plus one hasn't answered (and hasn't paid
 * against): their link stops working and the place is free again. Returns
 * false if it isn't this guest's plus one, or they've already replied. */
export async function withdrawPlusOne(inviter: Guest, plusOneId: string): Promise<boolean> {
  const db = getDb();
  const plusOne = await db
    .prepare(
      `select name from guests
       where id = ? and invited_by_guest_id = ? and attendance = 'pending' and coalesce(amount_paid_pence, 0) = 0`,
    )
    .bind(plusOneId, inviter.id)
    .first<{ name: string }>();
  if (!plusOne) return false;
  const [deleted] = await db.batch([
    db
      .prepare("delete from guests where id = ? and invited_by_guest_id = ? and attendance = 'pending' and coalesce(amount_paid_pence, 0) = 0")
      .bind(plusOneId, inviter.id),
    eventStatement(db, inviter.id, "guest", "plus_one", `Withdrew the invite for their plus one ${plusOne.name}`),
  ]);
  // (changes also counts their history, deleted along with them)
  return deleted.meta.changes > 0;
}

/** A plus one who said no has given their place back; saying yes again
 * takes one, so their inviter needs one free. True for everyone else. */
export async function hasPlaceToComeBack(guest: Pick<Guest, "id" | "invited_by_guest_id" | "attendance">): Promise<boolean> {
  if (!guest.invited_by_guest_id || guest.attendance !== "no") return true;
  const db = getDb();
  const inviter = await db.prepare("select * from guests where id = ?").bind(guest.invited_by_guest_id).first<Guest>();
  if (!inviter) return true;   // their inviter's gone: nobody's places to count
  const used = await db
    .prepare(`select count(*) as n from guests where invited_by_guest_id = ? and ${TAKES_A_PLACE}`)
    .bind(inviter.id)
    .first<{ n: number }>();
  return (used?.n ?? 0) < plusOneAllowance(inviter, await getPlusOneSettings());
}

/** Who invited each plus one, by name, for admin. */
export async function inviterNamesById(): Promise<Map<string, string>> {
  const { results } = await getDb()
    .prepare("select id, name from guests where id in (select invited_by_guest_id from guests where invited_by_guest_id is not null)")
    .all<{ id: string; name: string }>();
  return new Map(results.map((row) => [row.id, row.name]));
}
