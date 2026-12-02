-- The hosts' updated About text (December 2026): a new invitation (theme now
-- Woodland Disco), a fuller schedule, and new Accommodation and Food and
-- drink questions. The closing notice becomes "Acts". Replaces every About
-- section; the hero fields are unchanged. The questions are ordered so each
-- pair in the mixed rows has answers of similar length.

delete from content_blocks where page_slug = 'about';

insert into content_blocks (id, page_slug, sort_order, variant, eyebrow, heading, body, created_at, updated_at) values
  ('about-intro', 'about', 0, 'block', null, null, 'You are cordially invited to **Over the Hill Festival**, a party in the woods to celebrate your favourite people reaching their 30th year. If you''re reading this, you''re one of the beautiful 300 people we''d love to share this weekend with, and you mean a lot to us.

Come join us from the **13th to the 15th of August 2027** for two days and nights of dancing, partying and fannying about. The theme is Woodland Disco, so get ready for a weekend fit for an elven king.

Whether you''re a dainty woodland fairy or a dirty rave goblin, we''ve got something for you. Expect morning runs, yoga and games alongside live music, DJs and silent disco late into the night. Wholesome fun, noughties bangers and shenanigans to be expected.

Much love from Over the Hill xx

Still got questions? See below for all the important stuff.', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  ('about-schedule', 'about', 1, 'block', null, 'Schedule for the weekend?', '### Friday

Everyone will be welcome at the campsite from the early afternoon to get set up and settled in for the weekend. In the evening we''ll be treating our esteemed guests to a forest banquet before a ceilidh under the stars.

### Saturday

This is the big day, with (optional) woodland fantasy fancy dress! Early risers can join morning yoga or a jog around the scenery; otherwise, dive straight into our first sets. Expect organised fun, live music, DJs and a whole lot of freaky woodland magic late into the night.

### Sunday

Sadly, all good things must come to an end, and we''ll pack up and leave the site by midday.

Many more details, the musical line-up and other activities to come!', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  ('about-accommodation', 'about', 8, 'block', null, 'Accommodation', 'The site has a beautiful campsite with toilets, showers, and food and drink options, for us all to stay on Friday and Saturday night.

There are also a limited number of glamping pods. If you''ve said you''re interested in booking a bed, we''ll be in touch soon.', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  ('about-where', 'about', 3, 'block', null, 'Where is it?', 'Out to Grass in Malvern, Worcestershire: a venue purpose-built for music, art and camping. It''s got everything a good festival needs: showers, stages, a bar, food, sound engineers and working bogs. So if you were imagining a Fyre Festival situation, think again.

See for yourself [here](/location).', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  ('about-travel', 'about', 4, 'block', null, 'How do I get there?', 'There''s plenty of space for car parking, and we''ll help organise carpooling closer to the time.

The closest train station is Malvern Link, and there''s a direct train from Paddington. From there it''s a 15-minute taxi.

We may be able to offer some lifts from the station to the venue. Watch this space!', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  ('about-price', 'about', 5, 'block', null, 'How much is a ticket?', 'Tickets will be no more than £100, and we''re working hard behind the scenes to keep the price as low as possible while still providing a genuinely amazing and unforgettable weekend.

This is also why it''s super important that you RSVP: it''s helping us work out ticket prices! The more people coming, the cheaper it gets...', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  ('about-includes', 'about', 6, 'block', null, 'What does a ticket get you?', 'As well as entrance to the festival, your ticket covers:

- Two nights of camping
- Amazing up-and-coming acts and activities
- The Friday welcome meal and drinks
- A few more free drinks across the weekend!', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  ('about-buying', 'about', 7, 'block', null, 'When can I buy a ticket?', 'Tickets will be on sale early in 2027. Once you''ve RSVP''d yes and paid a £10 deposit, we''ll email you when they''re available.', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  ('about-food', 'about', 2, 'block', null, 'Food and drink', 'A fully licensed bar will be open all weekend.

### Friday

There''ll be a big group evening meal to kick things off, with complimentary drinks included.

### Saturday

Affordable food will be on sale on site all day, including breakfast with hot drinks in the morning and a local food vendor through the day.

**Please note:** you''re welcome to cook and enjoy your own food and drinks at the campsite, but no outside alcohol is allowed on the festival site.', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  ('about-ideas', 'about', 9, 'notice', null, 'Acts', 'Do you have an act, skill or idea? Whether you''re a seasoned veteran or a first-time performer, please get in touch with one of the team. We''re open to any type of act: music, arts, drag, comedy, blind dates and more. The weirder the better!', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z');
