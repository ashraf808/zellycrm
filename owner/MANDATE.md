# The mandate: your yes in advance

Without this file, the agents stop and ask before every act that reaches somebody outside. With it, you say yes once, inside limits that you choose. `owner/mandate.json` holds the limits, and the door in `scripts/lib/door.mjs` checks every act against them. The check is plain code, so no agent can talk its way past it.

It counts only when you have filled in `signed_by` and `signed_on`. To take it back, delete your name. The next act already needs your yes again.

A lawyer should read this page before the first contract goes out, because an act inside the mandate binds your company.

## What it allows

| Act | Proposed limit |
| --- | --- |
| Pay for something in the plan | Up to 10% more than the money plan says, one line for each purchase |
| Pay for something that isn't in the plan | Up to $300 each, and $1,500 a month |
| All payments together | $41,000 in one month and $138,000 until gate 1 |
| Write to new people | 20 a day and 400 in all, one reminder each, only in countries that the country table allows |
| Send the standard order | Up to $60,000 a year, up to 12 months, at most 10% discount, not one word changed |
| Accept the terms of a supplier | Data in the EU or the US, no training on your data, at most 12 months |
| Publish a page or a text | Every claim has its proof on file. Nobody is named without written consent |
| Use data | Your agency's only after your yes in task 7.15. Anybody else's only with a signed agreement |
| Delete data | Only when a copy was restored in the last 30 days |
| Choose the look, the name, the price and the first market | Three judges mark each option, and the middle mark counts. The price stays between $40 and $90 a person a month |

Every message says that an AI agent wrote it.

## What always comes to you

- Borrowing money, hiring somebody, or selling a part of the company
- Any contract that isn't the standard order
- New bank details, or details that came in a message
- Courts and claims
- Real data, before your yes in task 7.15
- A change to this mandate, to `SPEC.md`, to the limits or to the levels of freedom

## How to sign

1. Read the limits in `owner/mandate.json`, and change what you don't like. Lower is always safe.
2. Fill in both names under `people`. They answer for security and for privacy, and both can be you.
3. Set the same limits at the card, the mail service and the signature service. Then a limit holds even when this code has a mistake.
4. Fill in `signed_by` with your name and `signed_on` with the date, such as 2027-01-07. Save the file.

`owner/acts.jsonl` then lists every act: what it was, which rule allowed it, and what came back.
