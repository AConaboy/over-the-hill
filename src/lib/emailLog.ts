import { getDb } from "./db";

// What became of every email the site sends (migrations/0028_email_log.sql),
// for the overview on admin Emails, the note on the Guests page, and the
// "last sent" on Payments. src/lib/email.ts and src/lib/emailQueue.ts write
// it; a queued email's row has the same id as its email_queue row.

export type EmailKind = "confirmation" | "payment-due" | "payment-received" | "invite-link" | "test";
export type EmailStatus = "sent" | "queued" | "failed" | "dropped";

export const EMAIL_KIND_LABELS: Record<EmailKind, string> = {
  confirmation: "RSVP confirmation",
  "payment-due": "Payment due",
  "payment-received": "Payment received",
  "invite-link": "Their link (find my link)",
  test: "Test",
};

export const EMAIL_STATUS_LABELS: Record<EmailStatus, string> = {
  sent: "Sent",
  queued: "Waiting",
  failed: "Failed",
  dropped: "Gave up",
};

export const EMAIL_STATUSES = Object.keys(EMAIL_STATUS_LABELS) as EmailStatus[];

/** Resend's free plan: 100 emails a day (and 3,000 a month). */
export const RESEND_DAILY_LIMIT = 100;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface EmailLogEntry {
  id: string;
  guestId: string | null;
  to: string;
  kind: EmailKind;
  subject: string;
  status: EmailStatus;
  error?: string | null;
  /** Shared by every email of one bulk send. */
  at: string;
  host?: string | null;
}

/** The insert for one email, to batch with whatever else records it. */
export function emailLogStatement(db: D1Database, entry: EmailLogEntry): D1PreparedStatement {
  return db
    .prepare(
      `insert into email_log (id, guest_id, to_address, kind, subject, status, error, created_at, updated_at, host)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(entry.id, entry.guestId, entry.to, entry.kind, entry.subject, entry.status, entry.error ?? null, entry.at, entry.at, entry.host ?? null);
}

export async function logEmail(entry: EmailLogEntry): Promise<void> {
  try {
    await emailLogStatement(getDb(), entry).run();
  } catch (err) {
    // The log is for hosts to look at: never let it stop an email or an RSVP.
    console.error("Couldn't log an email", err);
  }
}

/** Several at once (a bulk send), in batches D1 takes comfortably. */
export async function logEmails(entries: EmailLogEntry[]): Promise<void> {
  const db = getDb();
  try {
    for (let i = 0; i < entries.length; i += 50) {
      await db.batch(entries.slice(i, i + 50).map((entry) => emailLogStatement(db, entry)));
    }
  } catch (err) {
    console.error("Couldn't log the emails", err);
  }
}

/** A queued email's change: sent, dropped, or a new error while it waits. */
export function emailLogUpdate(db: D1Database, id: string, status: EmailStatus, error: string | null): D1PreparedStatement {
  return db
    .prepare("update email_log set status = ?, error = coalesce(?, error), updated_at = ? where id = ?")
    .bind(status, error, new Date().toISOString(), id);
}

/** The hourly queue run: 7 minutes past each hour (wrangler.jsonc). */
export function nextQueueRun(now: Date): Date {
  const next = new Date(now);
  next.setUTCSeconds(0, 0);
  next.setUTCMinutes(7);
  if (next <= now) next.setUTCHours(next.getUTCHours() + 1);
  return next;
}

export interface BulkSend {
  at: string;
  host: string | null;
  count: number;
}

export interface EmailOverview {
  /** Taken by Resend in the last 24 hours: what its daily limit counts. */
  sentLast24h: number;
  queued: number;
  oldestQueuedAt: string | null;
  /** What Resend last said about the waiting emails. */
  queueError: string | null;
  /** Failed or given up on in the last 7 days. */
  failedLast7d: number;
  lastSent: { at: string; subject: string; kind: EmailKind; guestName: string | null } | null;
  lastPaymentDueBulk: BulkSend | null;
}

export async function emailOverview(now: Date = new Date()): Promise<EmailOverview> {
  const db = getDb();
  const dayAgo = new Date(now.getTime() - DAY_MS).toISOString();
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  const [counts, queue, lastSent, bulk] = await db.batch([
    db
      .prepare(
        `select
           sum(status = 'sent' and updated_at > ?1) as sent24,
           sum(status in ('failed', 'dropped') and updated_at > ?2) as failed7
         from email_log`,
      )
      .bind(dayAgo, weekAgo),
    db.prepare(
      `select count(*) as n, min(created_at) as oldest,
              (select last_error from email_queue where last_error is not null order by last_attempt_at desc limit 1) as error
       from email_queue`,
    ),
    db.prepare(
      `select l.updated_at as at, l.subject, l.kind, g.name as guestName
       from email_log l left join guests g on g.id = l.guest_id
       where l.status = 'sent' and l.kind != 'test'
       order by l.updated_at desc limit 1`,
    ),
    lastBulkStatement(db),
  ]);
  const c = (counts.results[0] ?? {}) as { sent24: number | null; failed7: number | null };
  const q = (queue.results[0] ?? {}) as { n: number; oldest: string | null; error: string | null };
  return {
    sentLast24h: c.sent24 ?? 0,
    queued: q.n ?? 0,
    oldestQueuedAt: q.oldest ?? null,
    queueError: q.error ?? null,
    failedLast7d: c.failed7 ?? 0,
    lastSent: (lastSent.results[0] as EmailOverview["lastSent"]) ?? null,
    lastPaymentDueBulk: toBulk(bulk.results[0]),
  };
}

// A bulk send is the emails a host sent at one moment: they share created_at.
function lastBulkStatement(db: D1Database): D1PreparedStatement {
  return db.prepare(
    `select created_at as at, max(host) as host, count(*) as count from email_log
     where kind = 'payment-due' and host is not null
     group by created_at order by created_at desc limit 1`,
  );
}

function toBulk(row: unknown): BulkSend | null {
  const r = row as { at: string | null; host: string | null; count: number } | undefined;
  return r?.at ? { at: r.at, host: r.host, count: r.count } : null;
}

/** When hosts last emailed everyone with a payment due, and how many. */
export async function lastPaymentDueBulk(): Promise<BulkSend | null> {
  return toBulk(await lastBulkStatement(getDb()).first());
}

export interface EmailLogRow {
  id: string;
  guest_id: string | null;
  guest_name: string | null;
  to_address: string;
  kind: EmailKind;
  subject: string;
  status: EmailStatus;
  error: string | null;
  created_at: string;
  updated_at: string;
  host: string | null;
}

/** The latest emails, newest first, optionally only one status ("failed"
 * includes the ones given up on). */
export async function recentEmails({ status, limit = 100 }: { status?: EmailStatus; limit?: number } = {}): Promise<EmailLogRow[]> {
  const { results } = await getDb()
    .prepare(
      `select l.*, g.name as guest_name from email_log l left join guests g on g.id = l.guest_id
       where ?1 is null or l.status = ?1 or (?1 = 'failed' and l.status = 'dropped')
       order by l.updated_at desc, l.rowid desc limit ?2`,
    )
    .bind(status ?? null, limit)
    .all<EmailLogRow>();
  return results;
}

/** How long ago, roughly, for "last sent 3 hours ago". */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const minutes = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return `${days} days ago`;
}

/** Whether a bulk send was recent enough that sending again would likely
 * feel like spam: within the last day. */
export function isRecentSend(iso: string | null | undefined, now: Date = new Date()): boolean {
  return !!iso && now.getTime() - new Date(iso).getTime() < DAY_MS;
}
