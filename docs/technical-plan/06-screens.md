# Screens

Text of the technical plan of 24 December 2026. Drawings are described in words. `db/design/`, the lists in `plan/` and `SPEC.md` win when they say something else.

There are nine fixed screens. Every other form is made from the settings of the customer, so a new field shows up without a new version of the program. The screens use only the public API. What a person can do here, another program can do too.

| Screen | The question that it answers | What is on it |
| --- | --- | --- |
| Conversation | What do you want to get done? | One thread for each person, with tables, drafts, cards for a yes, and the progress of longer jobs |
| Growth | How do we reach the goal? | Goal and limits, plans to compare, where deals wait, ways to people, the proof |
| List | Which records? | Filters, saved views, editing in the row, changes for many rows, the board of deals |
| Record | What do we know, and what comes next? | Form, timeline, links, files, and what agents do here |
| Approvals | What needs my yes? | Cards with the value before and after, samples of a batch, the stand-in |
| Reports | How are we doing? | Saved numbers, reports for any day, dashboards, sending at fixed times |
| Agent activity | What did the agents do? | Each job with its steps, cost, result and a stop button |
| Audit log | Who did what? | Search, export, and the check that no entry is missing |
| Admin | How is it set up? | People, roles, fields, automations, connections, levels, limits, bills |

## The record screen

This screen is open most of the day, so it shows the whole picture without scrolling on a normal laptop.

*Diagram: One record, with everything that people and agents know (The parts of the record screen)*

- Search and commands, messages, person
- Screens
- Conversation
- Growth
- List
- Record
- Approvals
- Reports
- Agent activity
- Audit log
- Admin
- Acme renewal: stage, amount, owner, next step, and the buttons for this stage
- Form: Fields of this kind of record, made from the settings of the customer Linked records company, people, quotes, contracts, cases Files scanned before anyone can open them
- Timeline: Emails, calls, meetings, chats, tasks and notes in one order Each entry says who, when, where from, and who may see it What changed old and new value, and one click to undo
- Agents here: Working on it now the job, and a stop button Waits for a yes the card with both values Done today each with a link and undo Remembers facts with their source, to read and to delete

The panel on the right is the difference to an ordinary CRM. It shows what agents do on this record right now, what they did, and what waits for a yes. Each line has a link and an undo.

## Rules for every screen

- **Five states.** Every screen has a look for loading, empty, error, no permission and “waits for a yes”.
- **A change shows at once.** It stays grey until the server has read it back. If somebody else was faster, both values stand next to each other.
- **Undo is always there.** It stands in a message for ten seconds after the change, and in the history for as long as undo is possible.
- **Changes for many rows** show first what would change. More than 200 rows run as a job, and the person can go on working.
- **The command menu** opens with one key and reaches every action that the person may do. It is made from the list of actions.
- **No mouse needed.** Lists, boards and forms work with the keyboard and with a screen reader. The aim is the standard WCAG 2.2 AA.
- **The address of a screen** holds the filter and the view, but never a name or an email address. So a link can be shared, and everyone sees only what they may.

## How a form is made

A form is a setting: sections with fields, for certain roles, with conditions. This is the start of one:

```json
{ "type": "deal", "name": "Large deals", "forRoles": ["sales"],
  "sections": [
    { "title": "Deal", "fields": ["name", "amount", "close_date", "next_step"] },
    { "title": "Purchasing", "showWhen": { "field": "amount", "is": ">", "value": 50000 },
      "fields": ["procurement_contact", "legal_review"] } ] }
```

There are 15 kinds of field: text, long text, number, money, date, time, yes or no, choice, several choices, link to a record, email, phone, web address, formula and roll-up. A roll-up adds up values of linked records. The same rules run in the browser and on the server, and the server decides.

## How a screen stays up to date

Each open window keeps one line to the server. It says which records are on the screen. When one of them changes, the server sends its ID, and the window reads the new values with the rights of the person. When the line breaks, the window connects again and asks what it has missed.

## How fast it has to be

| What | Target |
| --- | --- |
| The first screen is there | 2.5 seconds for 75 of 100 visits |
| Something happens after a click | 0.2 seconds for 75 of 100 clicks |
| A list of 50 rows, from 10 million records | 1 second for 95 of 100 |
| A search | 0.5 seconds for 95 of 100 |
| A dashboard | 3 seconds for 95 of 100 |
| The first words of the agent | 2 seconds for 95 of 100 |
| Program code for the first screen | At most 250 KB, compressed |

The last line is our own limit. A new version that goes over it doesn’t go live.

## Languages, phones and public pages

- **Languages.** All words stand in one file for each language. Dates, numbers and names follow the person’s settings, and the page can run from right to left.
- **Phones.** The same app runs on a phone. There it does four things well: look up a record, log a call, change a deal, and give a yes. Messages come as a push.
- **Public pages** are a small app of their own, with an address of their own: forms, quotes, the help centre and the customer portal. They load fast for visitors, and nobody gets from there into the main app.

[The demo page](https://claude.ai/artifact/RVBorSAxoyuX3Lrh1oJJaU) shows the look and lets you try the growth part with made-up data.
