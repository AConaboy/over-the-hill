-- A "test payer": a guest (normally a host's own test record) who can pay
-- while payments are closed, so the real payment path (their page, Stripe
-- Checkout, the webhook, registration, emails) can be tried in production
-- without opening payments to everyone. Set by hosts only, on the guest's
-- edit page. See nextPayment in src/lib/payments.ts.
alter table guests add column test_payer integer not null default 0;
