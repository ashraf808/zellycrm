// The owner's inbox is one Markdown file. The loop writes questions, the owner writes answers under "Your answer:".
import fs from 'node:fs';
import path from 'node:path';

const HEAD = `# Inbox

Each block below waits for you. Write under "Your answer:" and save the file. The agent reads it before it starts the next task.
Never write a password, a key or a card number here. Put those into the vault.
`;
const file = (root) => path.join(root, 'owner/INBOX.md');
const old = (root) => path.join(root, 'owner/ANSWERED.md');

export function readInbox(root) {
  if (!fs.existsSync(file(root))) return [];
  const text = fs.readFileSync(file(root), 'utf8');
  return text.split(/\n(?=## )/).slice(1).map((block) => {
    const id = block.match(/^## \[([^\]]+)\]/)?.[1];
    const answer = (block.split(/\nYour answer:/)[1] ?? '').replace(/\n---\s*$/, '').trim();
    return { id, block: block.replace(/\n---\s*$/, '').trimEnd(), answer };
  }).filter((x) => x.id);
}

function write(root, items) {
  const body = items.length ? items.map((x) => x.block).join('\n\n---\n\n') + '\n' : 'Nothing waits for you.\n';
  fs.writeFileSync(file(root), `${HEAD}\n${body}`);
}

export function ask(root, { id, title, need, look, suggestion, holds, date, minutes, why }) {
  const items = readInbox(root).filter((x) => x.id !== id);
  const lines = [`## [${id}] ${title}`, '', `- What I need from you: ${need}`];
  if (why) lines.push(`- Why only you: ${why}`);
  if (minutes) lines.push(`- Time: about ${minutes} minutes`);
  if (look) lines.push(`- Where to look: ${look}`);
  if (suggestion) lines.push(`- My suggestion: ${suggestion}`);
  lines.push(`- Tasks that wait for this: ${holds}`, `- Asked on: ${date}`, '', 'Your answer:');
  const block = lines.join('\n');
  items.push({ id, block });
  write(root, items);
}

/** Moves answered items to ANSWERED.md and returns them. */
export function takeAnswers(root, date) {
  const items = readInbox(root);
  const done = items.filter((x) => x.answer);
  if (!done.length) return [];
  const log = done.map((x) => `${x.block}\n\nTaken on ${date}\n`).join('\n---\n\n');
  fs.appendFileSync(old(root), (fs.existsSync(old(root)) ? '\n---\n\n' : '# Answered\n\n') + log);
  write(root, items.filter((x) => !x.answer));
  return done.map(({ id, answer }) => ({ id, answer }));
}

/** Takes back a question that has answered itself. */
export function drop(root, id) {
  const items = readInbox(root), rest = items.filter((x) => x.id !== id);
  if (rest.length !== items.length) write(root, rest);
}
