ROLE: routine
TASK: {{id}} {{title}}

{{sheet}}

This work comes back every {{every}}. Today is {{today}}.

What to do
{{task}}

What happened on the last try
{{feedback}}

How to work
1. Read AGENTS.md, and the last note of this routine in docs/routines/{{id}}/.
2. Do the work. Take every number from a record or a log, never from another note.
3. Write acts that reach somebody outside into .acts.json, as prompts/prepare.md describes.
4. Leave one short note in docs/routines/{{id}}/{{today}}.md: what you found, what you did, what is still open.
5. When something needs a task of its own, write it into docs/PROGRESS.md under "Found on the way".
6. Run `npm run check` and commit.
