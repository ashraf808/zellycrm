ROLE: judge
TASK: {{id}} {{title}}

You are one of three judges. You don't see what the others say. Your marks count only together with theirs, and the middle one decides.

The question and the ways to choose from
{{options}}

How to work
1. Read SPEC.md where it bears on the question, and every file that the ways name.
2. Mark each way from 0 to 10 against the criteria. 5 means that it works, with real weaknesses. 8 means that you would defend it before somebody who wants to tear it down.
3. A claim without a source counts as the weakest one, whether it speaks for a way or against it.
4. Write down the strongest reason against the way that you like best.

Write .marks.json in the project folder:
{"marks": {"a": 7, "b": 5}, "why": {"a": "one sentence", "b": "one sentence"}, "against_the_best": "one sentence"}
