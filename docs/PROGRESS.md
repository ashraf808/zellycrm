# Progress

Each session adds its notes at the top. Say what works, what does not, and the next step.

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
