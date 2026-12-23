-- Every email the site sends a guest (or a host's test), and what became
-- of it, for admin Emails and the Guests page (src/lib/emailLog.ts).
--
-- status: sent (Resend took it), queued (waiting in email_queue, whose row
--   has the same id), failed (Resend refused it for good), or dropped (it
--   kept failing in the queue and was given up on).
-- kind: confirmation, payment-due, payment-received, invite-link or test.
-- created_at: when the site first tried; every email of one bulk send
--   shares it. updated_at: its last change (for sent: when it went).
-- host: the host who sent it, for the bulk payment emails and tests.
create table email_log (
  id          text primary key,
  guest_id    text references guests(id) on delete set null,
  to_address  text not null,
  kind        text not null,
  subject     text not null,
  status      text not null,
  error       text,
  created_at  text not null,
  updated_at  text not null,
  host        text
);

create index email_log_by_time on email_log (updated_at);
create index email_log_by_status on email_log (status, updated_at);

-- The bulk payment emails sent before this log existed, from guests'
-- history, so "last sent" and the daily count include them.
insert into email_log (id, guest_id, to_address, kind, subject, status, created_at, updated_at, host)
select e.id, e.guest_id, coalesce(g.email, ''), 'payment-due',
       replace(coalesce(e.detail, 'Payment due'), 'Emailed: ', 'Payment due: '),
       'sent', e.at, e.at, e.actor
from guest_events e join guests g on g.id = e.guest_id
where e.action = 'payment_email';
