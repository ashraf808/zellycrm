# Progress

Each session adds its notes at the top. Say what works, what does not, and the next step.

## 25 December 2026: customer service

- Works: cases from email, web, chat, WhatsApp, phone, the portal and the API. Queues with skills, macros, merging, surveys, answer times with working hours, holidays, time zones, pauses and escalation, and service levels from the contract.
- Works: help articles with versions in several languages, and answers of the agent without a yes only inside the one exception of SPEC.md section 7.
- Works: the case screen, the article screens, and the set-up for queues, answer times, working hours, macros and help centres. The made-up company of `npm start` has a service desk with cases and articles.
- Works: `npm run check` runs 532 tests, and `npm run check:screens` runs 39 in a real browser. Both passed on this day.
- NOT DONE: the pages for customers (help centre, portal, the page of the survey). Their data and rules are ready, and the pages come with the public pages.
- NOT DONE: own host names for a help centre. They need certificates and a proof of the domain.
- NOT DONE: marketing, reports, the rest of connect, govern, agents, conversation, growth, care, with the screens that belong to them. The rest of the lists below still counts.
- Next: marketing.

## 25 December 2026: automations

- Works: automations from plain words, with tests on real records, versions, runs that go on after a crash, approvals inside a run, and an address that other programs call. The screen stands under Admin, Automations.
- Works: `npm run check` runs 459 tests, and `npm run check:screens` runs 32 in a real browser. Both passed on this day.
- NOT DONE: service, marketing, reports, the rest of connect, govern, agents, conversation, growth, care, with the screens that belong to them. The rest of the list below still counts.
- Next: service.

## 24 December 2026: the product itself

- Works: the database runs on a real PostgreSQL 18 and in the test process. Built with all their actions: core, tenants, access, objects, records, approvals, catalog, messages, sales, quotes. Keys, webhooks and calls from outside are built from the module connect.
- Works: the public API with sign-in, the worker, the file store, and the live line for the screens. `npm start` starts everything with a made-up company on http://localhost:4180.
- Works: the web app with the screens list (table and board), record, approvals, audit log and admin, and a form for every action. `npm run check` runs 411 tests, `npm run check:screens` runs 31 in a real browser.
- NOT DONE: automation, service, marketing, reports, the rest of connect, govern, agents, conversation, growth, care. The screens conversation, growth, reports and agent activity come with them.
- NOT DONE: MCP server, SCIM, incoming addresses, public pages, containers and infrastructure, German words.
- NOT DONE: no outside account exists, so mail, calendar, phone, signature and model services run only against stand-ins. The mandate isn't signed.
- Next: automation, service and marketing.

## Before the first session

- Works: the complete database (214 tables, one customer can't see another), the action layer, the door for reading, the safety rules and the freedom levels.
- Works: the difficult parts as code: lists and totals for each viewer, search, working hours, prices, forecast, approvals after an edit, deleting a person, copying a customer.
- Designed and checked, NOT BUILT: 20 modules, 269 actions, 159 events, the public API and the tools for other agents. Start with `docs/ARCHITECTURE.md`, and change the design only through the lists in `plan/`.
- Works on made-up data: what-if copies, labels and sources, goal planner, growth finder, bottleneck finder, ways to people, learning, fair tests, growth proof, caretaker, and rules learned from decisions. `npm run check` runs 91 tests of the product and 37 of the plan and the design.
- Works with stand-ins: the loop with twelve agents, the mandate, the door, three judges, the second key, waiting for people outside, stop numbers and routines. `npm run check:loop` runs their tests.
- NOT DONE: no real mail service, card or signature service is connected to the door. That is task 0.11.
- NOT DONE: these parts have no screens, no real data and no connection to the rights of each person yet. That is stage G.
- NOT DONE: everything else in `plan/tasks.md`.
- Next: task 0.1.
