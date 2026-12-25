import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-ext-400.css';
import '@fontsource/barlow/latin-ext-500.css';
import '@fontsource/barlow/latin-ext-600.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-ext-500.css';
import '@fontsource/barlow-semi-condensed/latin-ext-600.css';
import './css/tokens.css';
import './css/base.css';
import './css/parts.css';
import './css/shell.css';
import './css/list.css';
import './css/record.css';
import './css/desk.css';
import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ACTIONS } from './data/actions.gen.ts';
import { Trouble } from './data/api.ts';
import { Definitions, useDefs } from './data/defs.tsx';
import { go, Places, usePlace } from './route.tsx';
import { Empty, Failed, Loading } from './ui/base.tsx';
import { Toasts } from './ui/toast.tsx';
import { Language, useWords } from './words/index.tsx';
import { Shell, theme, usePlaces } from './shell/shell.tsx';

const List = lazy(() => import('./screens/list.tsx')), RecordScreen = lazy(() => import('./screens/record.tsx')), Approvals = lazy(() => import('./screens/approvals.tsx')), Audit = lazy(() => import('./screens/audit.tsx')), Admin = lazy(() => import('./screens/admin.tsx')), Article = lazy(() => import('./screens/article.tsx')), Articles = lazy(() => import('./screens/article.tsx').then((m) => ({ default: m.Articles }))), ActionForm = lazy(() => import('./shell/action-form.tsx'));

/** The empty address leads to the first screen of this person. */
function Home() { const { screens, records } = usePlaces(), to = screens.find((s) => s.to === '/ask')?.to ?? records[0]?.to ?? '/approvals'; useEffect(() => go(to, { replace: true }), []); return null; }
function Nowhere() { const w = useWords(); return <Empty title={w.state.noWay}>{w.state.noWayHelp}</Empty>; }
function Screen() {
  const { parts: [first, type, id] } = usePlace(), d = useDefs();
  switch (first) {
    case undefined: return <Home />;
    case 'list': return type && d.kinds.has(type) ? <List key={type} type={type} /> : <Nowhere />;
    case 'record': return type && id && d.kinds.has(type) ? <RecordScreen key={id} type={type} id={id} /> : <Nowhere />;
    case 'articles': return d.may('article.find') ? <Articles /> : <Nowhere />;
    case 'article': return type && d.may('article.find') ? <Article key={type} id={type} /> : <Nowhere />;
    case 'approvals': return <Approvals />;
    case 'audit': return d.may('audit.search') ? <Audit /> : <Nowhere />;
    case 'admin': return <Admin />;
    // A link to the form of one action, for help texts and for messages from an agent.
    case 'do': { const a = ACTIONS.find((x) => x.name === `${type}.${id}`); return a && d.may(a.name) ? <ActionForm key={a.name} action={a} onClose={() => (history.length > 1 ? history.back() : go('/'))} /> : <Nowhere />; }
    default: return <Nowhere />;
  }
}
/** A mistake in one screen leaves the rest of the app standing. After a new version the old parts are gone, so the page loads once more. */
class Boundary extends Component<{ children: ReactNode; at: string }, { bad?: Error | undefined }> {
  override state: { bad?: Error | undefined } = {};
  static getDerivedStateFromError(bad: Error) { return { bad }; }
  override componentDidCatch(e: Error) { if (/dynamically imported|module script|Failed to fetch/.test(e.message) && sessionStorage.getItem('loaded-again') !== e.message) { sessionStorage.setItem('loaded-again', e.message); location.reload(); } }
  override componentDidUpdate(was: { at: string }) { if (was.at !== this.props.at && this.state.bad) this.setState({ bad: undefined }); }
  override render() { const { bad } = this.state; return bad ? <Failed trouble={new Trouble({ status: 500, code: 'broken', title: bad.message })} again={() => this.setState({ bad: undefined })} /> : this.props.children; }
}
function Inside() { const { path } = usePlace(); return <Shell><Boundary at={path}><Suspense fallback={<Loading />}><Screen /></Suspense></Boundary></Shell>; }
function App() {
  return <Boundary at=""><Definitions waiting={<div className="screen"><Loading rows={8} /></div>} failed={(e, again) => <Failed trouble={e} again={again} />}><Inside /></Definitions><Toasts /></Boundary>;
}
theme.show();
createRoot(document.getElementById('app')!).render(<Language><Places><App /></Places></Language>);
