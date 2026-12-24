ROLE: finish
TASK: {{id}} {{title}}

{{sheet}}

Everything that this task waited for has happened. Finish it.

The task
{{task}}

The rules of SPEC.md behind it
{{rules}}

What happened: choices, acts and answers
{{answer}}

What happened on the last try
{{feedback}}

How to work
1. Read AGENTS.md and what was prepared.
2. Write each choice and answer into docs/DECISIONS.md with today's date. Change nothing in its meaning.
3. Do what is possible now, and check the "Done when" line with your own eyes. "Yes, done" from a person or a service is not a proof when you can check it yourself.
4. When the answer is unclear or says no, change what was prepared and ask with .question.json.
5. When the task names numbers that decide whether the plan goes on, count them from the records and write .gate.json, such as {"talks": 10, "would_try": 6, "dates": 3}. Never round up.
6. Run `npm run check` and commit.
