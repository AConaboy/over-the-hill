-- When a host last followed a guest up personally about paying (admin
-- Guests: "Copy reminder", or the Followed up tick box). Cleared when a
-- payment comes in, so it's always about what they owe now.
alter table guests add column payment_followed_up_at text;
