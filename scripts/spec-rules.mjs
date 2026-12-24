// Reads SPEC.md and returns one entry for every rule, requirement, hard case, target and agent job in sections 3 to 11.
import fs from 'node:fs';

const KIND = { 'Hard cases': 'hard case', 'Ten jobs agents must finish': 'agent job', 'Traps to avoid': 'trap', 'Phase report': 'report' };

export function specRules(file = 'SPEC.md') {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const out = [];
  let section = null, sub = '', head = '', table = 0;
  const count = {};
  const add = (kind, text) => {
    const key = `${section}|${kind}`;
    count[key] = (count[key] ?? 0) + 1;
    const letter = { 'hard case': 'H', 'agent job': 'J', target: 'T', trap: 'X', decision: 'D' }[kind] ?? 'R';
    out.push({ id: `${section}-${letter}${count[key]}`, section, group: head, kind, text: text.trim() });
  };
  for (const line of lines) {
    const h2 = line.match(/^## (?:(\d+)\. )?(.+)$/);
    const h3 = line.match(/^### (\d+\.\d+) (.+)$/);
    if (h2) { section = h2[1] && +h2[1] >= 3 && +h2[1] <= 11 ? h2[1] : null; head = ''; table = 0; continue; }
    if (h3) { section = h3[1]; head = ''; table = 0; continue; }
    if (!section || section === '6') continue;
    if (/^[A-Z][^|.:]*$/.test(line) && line.length < 60) { head = line.trim(); table = 0; continue; }
    const li = line.match(/^(?:- |\d+\. )(.+)$/);
    if (li) { if (head !== 'Phase report') add(KIND[head] ?? 'requirement', li[1]); continue; }
    if (line.startsWith('|')) {
      table += 1;
      if (table <= 2) continue; // header and rule
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (section === '4') add('decision', `${cells[0]}: ${cells[1]}`);
      else if (section === '10') add('target', `${cells[0]}: ${cells[1]}`);
      else add('requirement', `${cells[0]}: ${cells[1]}`);
      continue;
    }
    table = 0;
    // a full sentence outside a list is a rule too, when it says what must hold
    if (line.trim() && /\b(must|never|always|fails?|only|every|nobody|calls? these|one approval|generate)\b/i.test(line)) add('requirement', line);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const r of specRules()) console.log(`${r.id}\t${r.group}\t${r.text}`);
}
