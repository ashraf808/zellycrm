ROLE: review
TASK: {{id}} {{title}}

{{sheet}}

Find what is wrong with this work. Finding nothing is fine only when you really tried.

The task
{{task}}

The rules of SPEC.md that it has to prove
{{rules}}

How to work
1. Read AGENTS.md, the SPEC.md sections named above and the changes on this branch: `git diff main...HEAD`.
2. Check the "Done when" line yourself, word by word. Run each command again.
3. For each rule above that docs/features.json marks as passing: run its test. Then break the feature on purpose, and check that the test fails. Undo your change.
4. Use the feature in a browser as an ordinary user, then as a user who should not have access.
5. Look hardest at separate tenants, permissions in search, reports and exports, rounding of money, retries, and anything an AI agent can trigger. `npm run design` names the new actions. Check the risk of each one against the table in section 7 of SPEC.md.
6. For a document: check three facts against their sources, every sum, and that nothing promises more than the product does.
7. Fix nothing.

Write .review.json in the project folder:
{"findings": [{"severity": "critical | high | medium | low", "what": "what is wrong", "repeat": "how to see it"}]}

Critical means data can leak, money can be wrong, or work can get lost. High means a rule or the "Done when" line isn't met. Write an empty list when you found nothing.
