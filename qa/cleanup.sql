-- Everything the QA suite makes is marked: guest ids start "qa-" and names
-- contain "Qatest"; the test spreadsheet's names all start "Qa". Nothing
-- else in the local database is touched.
-- Its email log first, while the QA guests' ids are still there.
delete from email_log where id like 'qa-%' or guest_id like 'qa-%' or to_address = 'delivered@resend.dev';
delete from guests where id like 'qa-%' or name like '%Qatest%';
delete from import_issues where source_key like '%qatest%' or source_key like '%|qa%';

-- The Emails test's wording, if a failed run left it saved.
delete from content_fields where page_slug = 'email:deposit-due'
  and exists (select 1 from content_fields where page_slug = 'email:deposit-due' and value like '%Qatest%');

-- A queued email the admin test left, if it failed.
delete from email_queue where id like 'qa-%';

-- The admin test's plus one settings (the defaults have no rows).
delete from settings where key in ('plus_ones_default', 'plus_one_levels');
