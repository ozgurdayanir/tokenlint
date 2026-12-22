import {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import type {Suggestion} from '../engine/suggestion-engine';
import type {Command, Event, Scope} from '../shared/messages';
import {type Audit, formatValue, merge, settle} from '../shared/model';
import {type Actions, AuditView, type BulkItem, type BulkKind} from './Audit';
import {Onboarding} from './Onboarding';
import {Picker} from './Picker';
import {type Progress, ReportView} from './Report';
import {Setup} from './Settings';
import type {Report, ReportScope} from '../shared/report';
import css from './styles.css';
import {Icon, Logo, Preview, send, type Tone} from './ui';

const sheet = document.createElement('style');
sheet.textContent = css;
document.head.append(sheet);

type SetupEvent = Extract<Event, {type: 'setup'}>;
type Notice = {text: string; tone: Tone|'info'; action?: {label: string; run: () => void}}|null;
type IgnoreRequest = Extract<Command, {type: 'ignore'}>;
const LOADING = 'Loading collections…';

function App() {
  const [setup, setSetup] = useState<SetupEvent|null>(null), [settingsOpen, openSettings] = useState(false);
  const [librariesLoading, setLibrariesLoading] = useState(true);
  // The tour opens on first run (no saved settings yet) and from the help button.
  const [tour, setTour] = useState(false);
  const [mode, setMode] = useState<Scope>('selection');
  const [count, setCount] = useState(0), [selected, setSelected] = useState<Set<string>>(new Set());
  // Focus narrows the list to the canvas selection when it sits inside the checked layers.
  const [focus, setFocus] = useState(false);
  const [audit, setAudit] = useState<Audit|null>(null), [auditScope, setAuditScope] = useState<Scope>('selection');
  const [scanning, setScanning] = useState(false);
  const [view, setView] = useState<'fix'|'report'>('fix');
  const [report, setReport] = useState<Report|null>(null), [reportBusy, setReportBusy] = useState(false);
  const [reportProgress, setReportProgress] = useState<Progress>({layers: 0});
  const [suggestions, setSuggestions] = useState<Record<string, Suggestion[]>>({});
  const [suggesting, setSuggesting] = useState(false);
  const [done, setDone] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState(LOADING), [progress, setProgress] = useState(0);
  const [notice, setNotice] = useState<Notice>(null);
  const [picker, setPicker] = useState<Extract<Event, {type: 'picker'}>|null>(null);
  const [confirm, setConfirm] = useState<Extract<Event, {type: 'confirm'}>|null>(null);
  const [bulk, setBulk] = useState<{items: BulkItem[]; kind: BulkKind}|null>(null);
  // Token name per pending write, so a finished bind can show what it bound.
  const pending = useRef(new Map<string, string>());
  const lastIgnore = useRef<IgnoreRequest|null>(null);
  const pickerRef = useRef(picker);
  pickerRef.current = picker;

  useEffect(() => {
    function receive(e: MessageEvent<{pluginMessage?: Event}>) {
      const m = e.data?.pluginMessage;
      if (!m) return;
      switch (m.type) {
        case 'collections':
          setLibrariesLoading(false);
          setSetup(previous => previous && {...previous, collections: m.collections, warning: m.warning});
          if (m.warning) setNotice({text: m.warning, tone: 'warning'});
          return;
        case 'selection':
          setCount(m.count);
          setSelected(new Set(m.nodes));
          if (!m.count || (m.origin === 'user' && !m.within)) setFocus(false);
          else if (m.origin === 'user' && m.within) setFocus(true);
          return;
        case 'scanning':
          setScanning(true);
          setProgress(0);
          setPicker(null);
          setConfirm(null);
          return;
        case 'progress':
          setProgress(m.layers);
          setReportProgress(m);
          return;
        case 'report':
          setReport(m.report);
          setReportBusy(false);
          break;
        case 'suggestions':
          setSuggestions(previous => ({...previous, ...m.items}));
          setSuggesting(!m.done);
          return;
        case 'located': break;
        case 'setup':
          setSetup(m);
          openSettings(m.first);
          if (m.first) setTour(true);
          setAudit(null);
          setNotice(m.warning ? {text: m.warning, tone: 'warning'} : null);
          break;
        case 'audit':
          setScanning(false);
          setFocus(false);
          setAuditScope(m.scope);
          setAudit(m.audit);
          setSuggestions({});
          setSuggesting(true);
          setDone(new Map());
          setPicker(null);
          setConfirm(null);
          setNotice(m.notice ? {text: m.notice, tone: 'info'} : null);
          break;
        case 'patch': {
          setAudit(a => a && {...a, rows: merge(a.rows, new Set(m.drop), m.rows)});
          // Read the names now: React may run the updater after pending is cleared.
          const names = new Map(m.applied.map(key => [key, pending.current.get(key) ?? 'Token']));
          setDone(previous => settle(previous, names, m.rows));
          if (m.applied.length) {
            pending.current.clear();
            setPicker(null);
            setConfirm(null);
          }
          // Silent patches come from canvas edits; only answered requests carry a notice.
          if (!m.notice) return;
          const undo = lastIgnore.current;
          lastIgnore.current = null;
          setNotice({
            text: m.notice, tone: m.applied.length || undo ? 'success' : 'warning',
            ...(undo ? {action: {label: 'Undo', run: () => {
              const reverse = {...undo, on: !undo.on};
              lastIgnore.current = reverse;
              send(reverse);
            }}} : {})
          });
          break;
        }
        case 'picker':
          setPicker(m);
          setConfirm(null);
          setNotice(null);
          break;
        case 'confirm':
          if (pickerRef.current?.key === m.key) setConfirm(m);
          else setNotice({text: 'That token would change the value. Use Other… to review it.', tone: 'warning'});
          break;
        case 'error':
          // Keep the audit: most errors concern one property, not the whole scan.
          setScanning(false);
          setReportBusy(false);
          lastIgnore.current = null;
          setConfirm(null);
          setNotice({text: m.message, tone: 'danger'});
          break;
        case 'reset':
        case 'cancelled':
          if (m.report) {
            setReportBusy(false);
            setNotice({text: m.message, tone: 'info'});
            break;
          }
          setScanning(false);
          setAudit(null);
          setPicker(null);
          setConfirm(null);
          setSuggesting(false);
          setNotice({text: m.message, tone: 'info'});
          break;
        default: return;
      }
      setBusy('');
    }
    window.addEventListener('message', receive);
    send({type: 'init'});
    return () => window.removeEventListener('message', receive);
  }, []);

  useEffect(() => {
    if (setup || busy !== LOADING) return;
    const timer = window.setTimeout(() => {
      setBusy('');
      setNotice({text: 'TokenLint has not received a startup response from Figma.', tone: 'danger'});
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [setup, busy]);

  const live = !!setup && !(setup.first && settingsOpen);
  useEffect(() => {
    if (live) send({type: 'live', scope: mode});
  }, [live, mode, setup?.settings]);

  useEffect(() => {
    if (notice?.tone !== 'success' && notice?.tone !== 'info') return;
    const timer = window.setTimeout(() => setNotice(null), notice.action ? 6000 : 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function request(m: Command, label: string) {
    if (busy || scanning) return;
    setNotice(null);
    setBusy(label);
    send(m);
  }

  const hasSemantic = !!setup?.collections.some(c => setup.settings.roles[c.key] === 'Semantic');
  const row = picker && audit?.rows.find(r => r.key === picker.key);
  const actions: Actions = {
    locate: key => request({type: 'locate', key}, 'Locating…'),
    pick: key => request({type: 'pick', key}, 'Loading tokens…'),
    apply: (key, s) => {
      pending.current.set(key, s.name);
      request({type: 'apply', key, id: s.id, expanded: false}, 'Binding…');
    },
    select: keys => request({type: 'select', keys}, 'Selecting…'),
    bulk: (items, kind) => setBulk({items, kind}),
    ignore: (keys, scope, on) => {
      const m: IgnoreRequest = {type: 'ignore', keys, scope, on};
      lastIgnore.current = m;
      request(m, on ? 'Ignoring…' : 'Restoring…');
    }
  };
  const firstRun = !!setup?.first && settingsOpen;
  const scan = (scope: Scope) => send({type: 'scan', scope});

  return <div className={'app' + (busy ? ' is-busy' : '')} aria-busy={!!busy || scanning}>
    <header className="top">
      <div className="brand"><Logo/><strong>TokenLint</strong></div>
      {setup && !firstRun && <div className="seg modes" role="tablist" aria-label="Mode">
        {(['fix', 'report'] as const).map(v => <button key={v} role="tab" aria-selected={view === v} aria-pressed={view === v}
          disabled={reportBusy && v === 'fix'} onClick={() => setView(v)}>{v === 'fix' ? 'Fix' : 'Report'}</button>)}
      </div>}
      {!firstRun && <button className="icon-button" onClick={() => setTour(true)} aria-label="How TokenLint works"
        title="How TokenLint works"><Icon name="help"/></button>}
      {!firstRun && <button className="icon-button" disabled={!setup || !!busy} onClick={() => {
        setPicker(null);
        openSettings(true);
      }} aria-label="Settings" title="Settings"><Icon name="sliders"/></button>}
      {busy && !scanning && busy !== LOADING && <div className="loading-bar" role="status" aria-label={busy}/>}
    </header>

    {setup && !firstRun && view === 'fix' && <section className="scanbar">
      <div className="seg" role="group" aria-label="What to check">
        <button aria-pressed={mode === 'selection'} onClick={() => setMode('selection')}>Selection</button>
        <button aria-pressed={mode === 'page'} onClick={() => setMode('page')}>Page</button>
      </div>
      {scanning ? <div className="scan-state">
        <span className="meta pulse">Checking {progress ? progress + ' layers' : '…'}</span>
        <button onClick={() => send({type: 'cancel'})}>Cancel</button>
      </div> : mode === 'selection' ? <div className="scan-state">
        <span className="meta live" data-on={count > 0 || undefined}>
          {count ? 'Live · ' + count + ' selected' : audit && auditScope === 'selection' ? 'Showing last selection' : 'Waiting for a selection'}</span>
        {audit && <button className="icon-button" title="Check again" aria-label="Check again" disabled={!!busy || !count}
          onClick={() => scan('selection')}><Icon name="refresh"/></button>}
      </div> : <button className="primary" disabled={!!busy} onClick={() => scan('page')}>
        {audit && auditScope === 'page' ? 'Check page again' : 'Check page'}</button>}
    </section>}

    <main className="content">
      {busy === LOADING && <section className="empty"><p className="pulse">Loading collections…</p></section>}
      {!setup && !busy && <section className="empty">
        <button onClick={() => request({type: 'init'}, LOADING)}>Retry setup</button></section>}
      {setup && firstRun && <Setup first initial={setup.settings} collections={setup.collections}
        librariesLoading={librariesLoading} close={() => openSettings(false)}
        save={s => request({type: 'settings', settings: s}, 'Saving…')}/>}
      {setup && !firstRun && view === 'report' && <ReportView report={report} busy={reportBusy} progress={reportProgress}
        run={(scope: ReportScope) => {
          if (busy || scanning || reportBusy) return;
          setReportBusy(true);
          setReportProgress({layers: 0});
          setNotice(null);
          send({type: 'report', scope});
        }} cancel={() => send({type: 'cancel'})} notify={(text, ok) => setNotice({text, tone: ok ? 'success' : 'warning'})}/>}
      {setup && !firstRun && view === 'fix' && <>
        {!hasSemantic && <p className="banner" data-tone="warning">No collection is marked Semantic, so nothing can be bound.
          <button className="link" onClick={() => openSettings(true)}>Open settings</button></p>}
        {audit ? <div className={scanning ? 'is-stale' : undefined}>
          <AuditView audit={audit} enabled={setup.settings.groups} suggestions={suggestions} suggesting={suggesting} done={done}
            selected={selected} focus={focus} clearFocus={() => setFocus(false)} canBind={hasSemantic} actions={actions}/>
        </div> : scanning ? <section className="empty" role="status">
          <p className="pulse"><b>Checking…</b></p><p className="meta">{progress} layers</p>
        </section> : <section className="empty intro">
          <h2>{mode === 'selection' ? 'Select a frame to check it' : 'Check the whole page'}</h2>
          <p className="meta">{mode === 'selection' ?
            'TokenLint follows your selection and flags colors, spacing and radii that use raw values or primitives instead of semantic tokens.' :
            'Large pages can take a while. Click a layer on the canvas afterwards to focus the list on it.'}</p>
        </section>}
      </>}

      {picker && row && <Picker key={picker.key} row={row} items={picker.candidates} skipped={picker.skipped}
        confirm={confirm} busy={!!busy} close={() => {
          setPicker(null);
          setConfirm(null);
        }} apply={(id, expanded, confirmation) => {
          pending.current.set(row.key, picker.candidates.find(c => c.id === id)?.name ?? 'Token');
          request({type: 'apply', id, key: row.key, expanded, confirmation}, 'Binding…');
        }}/>}
      {settingsOpen && setup && !firstRun && <Setup first={false} initial={setup.settings} collections={setup.collections}
        librariesLoading={librariesLoading} close={() => openSettings(false)}
        save={s => request({type: 'settings', settings: s}, 'Saving…')}/>}
    </main>

    {bulk ? <BulkDock bulk={bulk} cancel={() => setBulk(null)} select={() => actions.select(bulk.items.map(i => i.key))}
      confirm={() => {
        setBulk(null);
        for (const i of bulk.items) pending.current.set(i.key, i.name);
        request({type: 'applyMany', items: bulk.items.map(({key, id, before, after}) => ({key, id, before, after}))},
            bulk.kind === 'snap' ? 'Snapping…' : 'Binding…');
      }}/>
 : notice && <div className="dock toast" data-tone={notice.tone} role="status">
      <p>{notice.text}</p>
      {notice.action && <button className="link" onClick={() => {
        notice.action!.run();
        setNotice(null);
      }}>{notice.action.label}</button>}
      <button className="icon-button" aria-label="Dismiss" onClick={() => setNotice(null)}><Icon name="close"/></button>
    </div>}
    {tour && <Onboarding first={firstRun} done={() => setTour(false)}/>}
    <Resizer/>
  </div>;
}

/** Confirms a bulk action. Snaps list each distinct change before anything is written. */
function BulkDock({bulk, cancel, confirm, select}: {
  bulk: {items: BulkItem[]; kind: BulkKind}; cancel: () => void; confirm: () => void; select: () => void
}) {
  const n = bulk.items.length, noun = n === 1 ? 'property' : 'properties';
  const changes = new Map<string, {item: BulkItem; count: number}>();
  for (const i of bulk.items) {
    const k = formatValue(i.before ?? 0) + '|' + i.name;
    changes.set(k, {item: i, count: (changes.get(k)?.count ?? 0) + 1});
  }
  const names = [...new Set(bulk.items.map(i => i.name))];
  return <div className="dock" role="dialog" aria-label={bulk.kind === 'snap' ? 'Review snap' : 'Confirm bulk binding'}>
    {bulk.kind === 'bind' ? <p><b>Bind {n} {noun}</b> to {names.length === 1 ? names[0] : 'their exact matches'}?
      <span className="meta"> Values stay the same. One ⌘Z undoes all.</span></p> : <>
      <p><b>Snap {n} {noun}</b> to the nearest token? <span className="meta">These values change.</span></p>
      <ul className="changes">{[...changes.values()].slice(0, 4).map(({item, count}) =>
        <li key={formatValue(item.before!) + item.name}>
          <Preview value={item.before!} unit={item.unit}/><span aria-hidden="true">→</span><Preview value={item.after!} strong unit={item.unit}/>
          <span className="token truncate">{item.name}</span>{count > 1 && <span className="meta">{count}×</span>}
        </li>)}
        {changes.size > 4 && <li className="meta">and {changes.size - 4} more changes</li>}
      </ul>
      <p className="meta">Layouts may shift slightly. One ⌘Z undoes all.</p>
    </>}
    <div className="actions">
      {bulk.kind === 'snap' && <button className="ghost" onClick={select}><Icon name="target"/>Select on canvas</button>}
      <span className="spacer"/>
      <button onClick={cancel}>Cancel</button>
      <button className="primary" autoFocus onClick={confirm}>{bulk.kind === 'snap' ? 'Snap' : 'Bind'} {n}</button>
    </div>
  </div>;
}

function Resizer() {
  const frame = useRef(0);
  return <div className="resizer" aria-hidden="true" onPointerDown={e => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => send({type: 'resize', width: ev.clientX + 6, height: ev.clientY + 6}));
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  }}/>;
}

createRoot(document.getElementById('root')!).render(<App/>);
