// Shows a help article the way its readers see it.
import type { ReactNode } from 'react';
import { blocksOf, type Piece } from '../data/text.ts';

const inside = (list: Piece[]): ReactNode => list.map((p, i) => (typeof p === 'string' ? p : 'bold' in p ? <strong key={i}>{p.bold}</strong> : <a key={i} className="in" href={p.to} target="_blank" rel="noreferrer noopener">{p.words}</a>));
const points = (items: Piece[][]): ReactNode => items.map((x, i) => <li key={i}>{inside(x)}</li>);
export const Text = ({ of }: { of: string }): ReactNode => <div className="article">{blocksOf(of).map((b, i) => { switch (b.kind) { case 'heading': return <h3 key={i}>{inside(b.pieces)}</h3>; case 'text': return <p key={i}>{inside(b.pieces)}</p>; case 'list': return <ul key={i}>{points(b.items)}</ul>; case 'steps': return <ol key={i}>{points(b.items)}</ol>; } })}</div>;
