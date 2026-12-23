-- Plus ones: a guest who has paid something can invite plus ones from their
-- own page, by name; each plus one is an ordinary guest with their own link
-- (src/lib/plusOnes.ts).
--
-- invited_by_guest_id: the guest who invited them (null for everyone the
--   hosts invited, or if that guest is later deleted).
-- plus_one_level: 0 for the hosts' guests, 1 for their plus ones, 2 for a
--   plus one's plus ones, and so on. Kept even if the inviter is deleted.
-- plus_ones_allowed: a host's own number for this guest, used instead of
--   the default (and regardless of payment or level); null = the default.
--
-- The defaults live in settings (admin Payments → Plus ones):
-- plus_ones_default (1 when absent) and plus_one_levels (0 when absent:
-- plus ones can't invite their own).
alter table guests add column invited_by_guest_id text references guests(id) on delete set null;
alter table guests add column plus_one_level integer not null default 0;
alter table guests add column plus_ones_allowed integer;

create index guests_by_inviter on guests (invited_by_guest_id);
