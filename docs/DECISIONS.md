# Decisions

One line for each choice: the date, what was chosen, why, and what would change it.

| Date | Decision | Why | Look again when |
| --- | --- | --- | --- |
| 2026-12-23 | TypeScript 6.0.3, not 7 | The lint tool supports TypeScript up to 6.0 | typescript-eslint supports 7 |
| 2026-12-23 | PostgreSQL 18, not 19 | Version 19 has been out for five weeks, and the rule is three months | Mid-February 2027 |
| 2026-12-23 | MCP packages `server` and `client` 2.x | The older `sdk` package doesn't speak the 2026-07-28 protocol | |
| 2026-12-23 | A worker links the audit entries every second | Linking inside each change would make a customer's changes wait for each other | A customer asks for a link at once |
| 2026-12-23 | A kind of work starts at level 1 at each new customer | A good record at one customer proves little about another one's data | |
| 2026-12-23 | A what-if copy runs the real actions in a transaction that always ends in a rollback | A second engine for copies would sooner or later give other results than the real one | A copy needs more than 50 steps |
| 2026-12-23 | The agent learns while it sells. A fair test is for one question at a time | Testing a third of the deals cost more than it brought in the simulation | A customer closes thousands of deals a month |
| 2026-12-23 | One account in ten stays without the agent's growth work and keeps its share of the hours | It is the only fair way to see what the agent added | A customer doesn't want it. Then no growth number is shown |
| 2026-12-23 | The caretaker repairs alone only what can be undone | A wrong repair must never cost data | |
| 2026-12-23 | A signed mandate is the owner's answer in advance, and plain code checks each act against it | Asking 40 times would make the owner the slowest part, and an agent could talk itself past a rule that only stands in a prompt | An act inside the mandate turns out wrong |
| 2026-12-23 | Agents prepare acts, and one door carries them out | Only one place holds the keys, counts the limits and keeps the log | |
| 2026-12-23 | Three judges mark a choice, and the middle mark counts | In a public test, one judge marked the same idea between 48 and 71 of 100 | Judges agree within one point for 20 choices in a row |
| 2026-12-23 | Building stops by itself when the ten talks go badly | Agents never get tired of a bad idea, so a number has to stop them | |
| 2026-12-23 | One engineer on call stays, for emergencies only | The contract promises to be back within 30 minutes, and somebody must be able to stop the service when the agents are stuck | A year without a call |
| 2026-12-23 | The loop reads the inbox only when the file has been still for two seconds | An editor empties a file before it writes it again. In a test, the loop then lost the answer or read half of it | The inbox becomes a page instead of a file |
| 2026-12-24 | 20 modules in ten layers. Calls go down, events go up | No module needs itself through another, so each one can be built and tested alone | A module needs two others on a higher layer |
| 2026-12-24 | Lists are built in one of three ways, by the number of owners | One query for everybody took up to 14.7 seconds with 10 million contacts | The load test of task 2.6 shows other limits |
| 2026-12-24 | Numbers of custom fields are saved as float8 as well | Under the lock, PostgreSQL can't use an index on numeric or JSON | PostgreSQL marks numeric comparisons as leakproof |
| 2026-12-24 | Search is a function in the database with a role of its own | A plain text search under the lock took 7 to 9 seconds | The search moves to its own system |
| 2026-12-24 | Totals are kept by triggers, and shared deals are added for each viewer | Adding up a million deals at each look takes too long | A report needs a total that no trigger keeps |
| 2026-12-24 | One tool reads and writes a whole customer | Restore, move, test copy and export would otherwise become four tools | A customer is too large to copy in one night |
| 2026-12-24 | Reading actions leave no proof, only a line in the run | Agents read about three times as often as they change something, by our guess | A customer needs a log of every look (docs/QUESTIONS.md, 3) |
| 2026-12-24 | An email is saved as a draft before it is sent | When the line breaks, a draft that is gone went out. So nothing goes out twice | |
| 2026-12-24 | Git keeps the lines of both sides in `docs/PROGRESS.md` and `docs/DECISIONS.md` | Two agents write there at the same time, and each clash cost one more session | |
| 2026-12-24 | The loop puts protected files back itself, also the settings of Claude Code | A changed setting would already work in the next session | |
| 2026-12-24 | Agents may change the lists of the design, but never make a rule, a threat or a risk weaker | They need the lists to build. Without a floor, an agent could give itself more freedom by changing one word | |
| 2026-12-24 | Every address of the API is a POST | Names and email addresses never land in a log | |
