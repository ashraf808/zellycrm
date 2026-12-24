ROLE: build
TASK: {{id}} {{title}}

{{sheet}}

Work on this one task, on the branch you are on. Nobody is watching, so don't wait for an answer.

The task
{{task}}

The rules of SPEC.md that this task has to prove
{{rules}}

What happened on the last try
{{feedback}}

What the owner said about this task
{{answer}}

How to work
1. Read AGENTS.md, the SPEC.md sections named above, docs/PROGRESS.md, docs/DECISIONS.md and the last 20 commits. If this branch already holds work on the task, carry on from there.
2. Run `npm run check`. If it fails before you change anything, fix that first.
3. Write the slices you plan into docs/PROGRESS.md. A slice is small enough to finish and check in one go.
4. For each slice: write the test, watch it fail, build the slice, watch the test pass, commit.
5. Use the finished feature yourself, in the browser or through the API, as an ordinary user and as a user who should not have access.
6. Add the test path to each rule above in docs/features.json, and set `passes` to true only for tests that you ran in this session. Leave it false when a part waits for a later task, and say so.
7. Read the "Done when" line again. Run what it asks for, and put the commands and results into docs/PROGRESS.md.
8. Run `npm run check` one last time and commit.

If the task isn't finished when you have done one or two slices, write .more.json as AGENTS.md describes, commit and end. Without that file, the loop takes the task as finished and sends in the reviewer.
If something stops you that only the owner can decide, write .question.json as AGENTS.md describes, commit your work and end.
