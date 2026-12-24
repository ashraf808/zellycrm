-- What each country allows. One line for one topic, always with its source and the day when somebody looked at it.
-- A country or a topic that isn't here gets the strictest rule: src/messages/consent.ts. Nobody has to know a law that nobody has checked.
-- cleared_on stays empty until a local lawyer has confirmed the line. docs/report/build-report.md, "Rules by country".
insert into ref.country_rule (country, topic, needs, note, source, checked_on)
select c, t.topic, 'yes first', t.note, 'https://www.legislation.gov.uk/eudr/2002/58/article/13/data.html', '2026-12-24'
from unnest(string_to_array('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO', ' ')) c,
  (values ('email', 'Directive 2002/58/EC, article 13: a yes before advertising by email. Existing customers may get mail about similar products if they could say no from the start. Record that as a yes with its place.'),
          ('sms', 'Directive 2002/58/EC, article 13: text messages count as electronic mail, so they need a yes first.')) t (topic, note);
insert into ref.country_rule (country, topic, needs, note, source, checked_on)
select c, 'ai notice', 'notice', 'Regulation (EU) 2024/1689, article 50, applies since 2 August 2026: people are told that they talk with an AI.', 'https://bratby.law/ai-act-transparency-obligations-2026/', '2026-12-24'
from unnest(string_to_array('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE', ' ')) c;
insert into ref.country_rule (country, topic, needs, note, source, checked_on) values
  ('DE', 'recording', 'both sides agree', 'Recording a call without the yes of everybody is a crime.', 'https://softcery.com/lab/eu-voice-ai-regulations-founders-guide', '2026-12-24'),
  ('GB', 'email', 'yes first', 'Private people, sole traders and some partnerships need a yes first, or are customers who could say no from the start. Companies don''t. The strict reading is used for all.', 'https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-direct-marketing-using-electronic-mail/how-do-we-comply-with-the-pecr-electronic-mail-marketing-rules/', '2026-12-24'),
  ('GB', 'sms', 'yes first', 'Text messages count as electronic mail, so the same rule applies.', 'https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-direct-marketing-using-electronic-mail/how-do-we-comply-with-the-pecr-electronic-mail-marketing-rules/', '2026-12-24'),
  ('US', 'email', 'no after', 'CAN-SPAM: no yes is needed. Each commercial email names a postal address and a way to say no, and a no counts within 10 business days.', 'https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business', '2026-12-24'),
  ('US', 'ai voice', 'yes first', 'FCC ruling of 8 February 2024: a voice made by an AI is an artificial voice, so a call needs a yes first, in writing when it advertises. It stays off here until a lawyer has cleared this line.', 'https://docs.fcc.gov/public/attachments/DOC-402124A2.pdf', '2026-12-24'),
  ('US', 'recording', 'both sides agree', 'Some states need the yes of everybody, so the strict rule is used for all.', 'https://justcall.io/blog/call-recording-laws-by-country-2026.html', '2026-12-24'),
  ('CA', 'email', 'yes first', 'CASL: a yes that was given or follows from the business between both, the name of the sender, and a way to say no. The sender has to prove the yes.', 'https://crtc.gc.ca/eng/com500/faq500.htm', '2026-12-24'),
  ('CA', 'sms', 'yes first', 'CASL covers text messages too.', 'https://crtc.gc.ca/eng/com500/faq500.htm', '2026-12-24'),
  ('JP', 'email', 'yes first', 'Act No. 26 of 2002, article 3: advertising by email needs a request or a yes first.', 'https://www.japaneselawtranslation.go.jp/en/laws/view/3767/en', '2026-12-24'),
  ('AU', 'email', 'yes first', 'Spam Act 2003: a yes first, also for companies, and a no counts within 5 working days.', 'https://www.acma.gov.au/avoid-sending-spam', '2026-12-24'),
  ('AU', 'sms', 'yes first', 'Spam Act 2003 covers text messages too.', 'https://www.acma.gov.au/avoid-sending-spam', '2026-12-24'),
  ('BR', 'email', 'yes first', 'Sources disagree whether a legitimate interest is enough, so the strict reading is used.', 'https://gpg-pdf.chambers.com/Advertising-and-Marketing-2025/20/', '2026-12-24');
