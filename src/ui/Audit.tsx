import {type MouseEvent, useMemo, useState} from 'react';
import {certain, snapTarget, type Suggestion} from '../engine/suggestion-engine';
import {coverage, formatValue, groups, type Audit, type Group, type Row, type Status, type Unit, unitFor, type Value} from '../shared/model';
import {Badge, Chip, fieldLabel, Icon, issueStatuses, Preview, statusMeta} from './ui';

/** Snaps carry the previewed change; plain binds keep the value. */
export type BulkItem = {key: string; id: string; name: string; before?: Value; after?: Value; unit?: Unit};
export type BulkKind = 'bind'|'snap';
export type Actions = {
  select: (keys: string[]) => void;
  locate: (key: string) => void;
  pick: (key: string) => void;
  apply: (key: string, s: Suggestion) => void;
  bulk: (items: BulkItem[], kind: BulkKind) => void;
  ignore: (keys: string[], scope: 'property'|'layer', on: boolean) => void;
};
type Filter = Status|'All'|'Ignored';
type View = 'layer'|'value';
const PAGE = 60;

export function AuditView({audit, enabled, suggestions, suggesting, done, selected, focus, clearFocus, canBind, actions}: {
  audit: Audit;
  enabled: readonly Group[];
  suggestions: Record<string, Suggestion[]>;
  suggesting: boolean;
  done: Map<string, string>;
  selected: Set<string>;
  focus: boolean;
  clearFocus: () => void;
  canBind: boolean;
  actions: Actions;
}) {
  const [group, setGroup] = useState<Group|'All'>('All');
  const [status, setStatus] = useState<Filter>('All');
  const [view, setView] = useState<View>('layer');
  const [limit, setLimit] = useState(PAGE);
  const summary = useMemo(() => coverage(audit), [audit]);

  // Focus: only layers selected on the canvas, or inside them.
  const focused = focus && selected.size > 0;
  // Highlight only while focused: when the selection is the checked scope, every card would light up.
  const highlight = focused ? selected : new Set<string>();
  const inFocus = (r: Row) => !focused || selected.has(r.node) || (r.trail ?? []).some(id => selected.has(id));
  // Open issues plus rows fixed in this session, so a fix confirms in place.
  const all = useMemo(() => audit.rows.filter(r => !r.ignored && (r.status !== 'Valid Semantic Token' || done.has(r.key))),
      [audit, done]);
  const ignored = useMemo(() => audit.rows.filter(r => r.ignored), [audit]);
  const open = all.filter(inFocus);
  const inGroup = (r: Row) => group === 'All' || r.group === group;
  const inStatus = (r: Row) => status === 'All' || r.status === status;
  const visible = status === 'Ignored' ? ignored.filter(r => inFocus(r) && inGroup(r)) : open.filter(r => inGroup(r) && inStatus(r));
  const ready = useMemo(() => fixes(all, 'bind', suggestions, done, canBind), [all, suggestions, done, canBind]);
  const near = useMemo(() => fixes(all, 'snap', suggestions, done, canBind), [all, suggestions, done, canBind]);

  const reset = (f: () => void) => {
    f();
    setLimit(PAGE);
  };
  const issueCount = all.filter(r => !done.has(r.key)).length;
  const focusCount = open.filter(r => !done.has(r.key)).length;
  const ignoredInFocus = ignored.filter(inFocus);

  return <>
    <section className="summary">
      <div className="score">
        <strong>{summary.percentage === null ? '—' : Math.round(summary.percentage) + '%'}</strong>
        <span>token coverage</span>
      </div>
      <div className="meter" role="meter" aria-label="Token coverage" aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.round(summary.percentage ?? 0)}>
        <i style={{width: (summary.percentage ?? 0) + '%'}}/>
      </div>
      <p className="meta">
        {audit.layers} layers · {summary.eligible} properties · {issueCount} {issueCount === 1 ? 'issue' : 'issues'}
        {summary.ignored > 0 && ' · ' + summary.ignored + ' ignored'}
        {audit.unsupported > 0 && <>{' · '}<span title="Gradients, image fills, style-backed paints and mixed values are not checked and do not affect coverage.">
          {audit.unsupported} not checked</span></>}
      </p>
      {ready.length > 0 ? <div className="callout">
        <span><b>{ready.length}</b> {ready.length === 1 ? 'issue has' : 'issues have'} an exact match</span>
        <button className="primary" onClick={() => actions.bulk(ready, 'bind')}>Bind all</button>
      </div> : suggesting && issueCount > 0 && <p className="meta pulse">Finding matching tokens…</p>}
      {near.length > 0 && <p className="near">
        <span><b>{near.length}</b> more {near.length === 1 ? 'is' : 'are'} a few pixels or shades off a token</span>
        {view !== 'value' && <button className="link" onClick={() => reset(() => setView('value'))}>Review by value</button>}
      </p>}
    </section>

    {focused && <div className="focusbar">
      <span><b>{focusCount}</b> {focusCount === 1 ? 'issue' : 'issues'} in the selected {selected.size === 1 ? 'layer' : 'layers'}</span>
      <button className="link" onClick={clearFocus}>Show all</button>
    </div>}
    <section className="filters">
      <nav className="tabs" aria-label="Property categories">
        {(['All', ...groups.filter(g => enabled.includes(g))] as const).map(g => <button key={g} aria-pressed={group === g} onClick={() => reset(() => setGroup(g))}>
          {g}<span className="count">{status === 'Ignored' ? ignoredInFocus.filter(r => g === 'All' || r.group === g).length :
            open.filter(r => (g === 'All' || r.group === g) && inStatus(r) && !done.has(r.key)).length}</span>
        </button>)}
      </nav>
      <div className="chips" aria-label="Status filter">
        <Chip pressed={status === 'All'} onClick={() => reset(() => setStatus('All'))}>All issues</Chip>
        {issueStatuses.map(s => {
          const n = open.filter(r => r.status === s && inGroup(r) && !done.has(r.key)).length;
          return (n > 0 || status === s) && <Chip key={s} tone={statusMeta[s].tone} pressed={status === s} count={n}
            onClick={() => reset(() => setStatus(status === s ? 'All' : s))}>{statusMeta[s].label}</Chip>;
        })}
        {(ignoredInFocus.length > 0 || status === 'Ignored') && <Chip pressed={status === 'Ignored'}
          count={ignoredInFocus.filter(inGroup).length} onClick={() => reset(() => setStatus(status === 'Ignored' ? 'All' : 'Ignored'))}>
          <Icon name="eyeOff"/>Ignored</Chip>}
      </div>
      <div className="viewbar">
        <span className="meta">{visible.length} shown</span>
        <div className="seg" role="group" aria-label="Group issues by">
          {(['layer', 'value'] as const).map(v => <button key={v} aria-pressed={view === v} onClick={() => reset(() => setView(v))}>
            By {v}</button>)}
        </div>
      </div>
    </section>

    {!visible.length ? <section className="empty">
      {status === 'Ignored' ? <p>Nothing ignored here.</p> :
        !summary.eligible ? <p>No properties to check here.</p> :
        !(focused ? focusCount : issueCount) ? <><Icon name="check"/><p><b>All checked properties use semantic tokens.</b></p></> :
          <p>No issues match these filters.</p>}
    </section> : view === 'layer' ?
      <LayerList rows={visible} limit={limit} selected={highlight} {...{suggestions, done, canBind, actions}}/> :
      <ValueList rows={visible} limit={limit} selected={highlight} {...{suggestions, done, canBind, actions}}/>}
    {(view === 'layer' ? visible.length : new Set(visible.map(valueKey)).size) > limit &&
      <button className="more" onClick={() => setLimit(limit + PAGE)}>Show more</button>}
  </>;
}

type ListProps = {
  rows: Row[]; limit: number; suggestions: Record<string, Suggestion[]>; done: Map<string, string>;
  selected: Set<string>; canBind: boolean; actions: Actions;
};

function LayerList({rows, limit, ...rest}: ListProps) {
  const layers = new Map<string, Row[]>();
  for (const r of rows.slice(0, limit)) {
    if (!layers.has(r.node)) layers.set(r.node, []);
    layers.get(r.node)!.push(r);
  }
  return <div className="list">{[...layers].map(([id, list]) =>
    <article key={id} className={'card' + (rest.selected.has(id) ? ' is-selected' : '')}>
      <div className="card-head">
        <button className="locate" onClick={() => rest.actions.locate(list[0].key)} title="Select and zoom to layer">
          <span className="title">{list[0].name}</span>
          {list[0].path && <span className="path">{list[0].path}</span>}
        </button>
        {!list[0].ignored && <button className="ghost reveal" onClick={() => rest.actions.ignore(list.map(r => r.key), 'layer', true)}
          title="Ignore this layer and everything inside it">Ignore layer</button>}
      </div>
      {list.map(r => <IssueRow key={r.key} row={r} label={fieldLabel(r)} {...rest}/>)}
    </article>)}
  </div>;
}

const valueKey = (r: Row) => r.category + '|' + formatValue(r.value);

/** Rows that a bulk action can fix: unambiguous exact matches, or safe snaps. */
function fixes(rows: Row[], kind: BulkKind, suggestions: Record<string, Suggestion[]>, done: Map<string, string>,
    canBind: boolean): BulkItem[] {
  if (!canBind) return [];
  return rows.flatMap(r => {
    if (!r.editable || r.ignored || done.has(r.key)) return [];
    const s = kind === 'bind' ? certain(suggestions[r.key]) : snapTarget(r.value, suggestions[r.key]);
    return s ? [{key: r.key, id: s.id, name: s.name, unit: unitFor(r.category), ...(kind === 'snap' ? {before: r.value, after: s.value} : {})}] : [];
  });
}

function ValueList({rows, limit, ...rest}: ListProps) {
  const buckets = new Map<string, Row[]>();
  for (const r of rows) {
    const k = valueKey(r);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k)!.push(r);
  }
  const groupsWithFixes = [...buckets].map(([k, list]) => {
    const bind = fixes(list, 'bind', rest.suggestions, rest.done, rest.canBind);
    const snap = fixes(list, 'snap', rest.suggestions, rest.done, rest.canBind);
    return {k, list, bind, snap, rank: bind.length ? 0 : snap.length ? 1 : 2};
  });
  // Fixable groups first, then by how often the value repeats.
  const sorted = groupsWithFixes.sort((a, b) => a.rank - b.rank || b.list.length - a.list.length).slice(0, limit);
  return <div className="list">{sorted.map(({k, list, bind, snap}) => {
    const items = bind.length ? bind : snap;
    const names = [...new Set(items.map(i => i.name))];
    const label = names.length === 1 ? names[0] : names.length + ' tokens';
    return <article key={k} className="card">
      <div className="card-head is-static">
        <Preview value={list[0].value} strong unit={unitFor(list[0].category)}/>
        <span className="path is-plain">{list[0].category} · {list.length}×</span>
        {!list[0].ignored && <button className="ghost reveal" onClick={() => rest.actions.ignore(list.map(r => r.key), 'property', true)}
          title="Mark every use of this value as intentional">Ignore all</button>}
        <button className="ghost" onClick={() => rest.actions.select(list.map(r => r.key))}
          title="Select these layers on the canvas"><Icon name="target"/>Select {new Set(list.map(r => r.node)).size}</button>
      </div>
      {items.length > 0 && <div className={'bulk' + (bind.length ? '' : ' is-snap')}>
        <span>{items.length === list.length ? 'All' : items.length} →{' '}
          {!bind.length && names.length === 1 && <><Preview value={items[0].after!} unit={items[0].unit}/>{' '}</>}<b>{label}</b></span>
        <button onClick={() => rest.actions.bulk(items, bind.length ? 'bind' : 'snap')}>
          {bind.length ? (list[0].group === 'Typography' ? 'Apply' : 'Bind') : 'Snap'} {items.length}</button>
      </div>}
      {list.map(r => <IssueRow key={r.key} row={r} label={r.name} sub={fieldLabel(r)} {...rest}/>)}
    </article>;
  })}</div>;
}

function IssueRow({row: r, label, sub, suggestions, done, selected, canBind, actions}: {
  row: Row; label: string; sub?: string; suggestions: Record<string, Suggestion[]>; done: Map<string, string>;
  selected: Set<string>; canBind: boolean; actions: Actions;
}) {
  if (r.ignored) return <div className="issue is-ignored" onClick={() => actions.locate(r.key)}>
    <div className="issue-main">
      <span className="field">{label}{sub && <small>{sub}</small>}</span>
      {!sub && <Preview value={r.value} unit={unitFor(r.category)}/>}
      <button className="ghost" onClick={e => {
        e.stopPropagation();
        actions.ignore([r.key], r.ignored!, false);
      }} title={r.ignored === 'layer' ? 'Restores the whole layer it was ignored with' : undefined}>
        {r.ignored === 'layer' ? 'Restore layer' : 'Restore'}</button>
    </div>
    {r.ignored === 'layer' && <div className="issue-action"><span className="meta">Ignored with its layer</span></div>}
  </div>;
  const list = suggestions[r.key];
  const exact = certain(list);
  const bound = done.get(r.key);
  const stop = (f: () => void) => (e: MouseEvent) => {
    e.stopPropagation();
    f();
  };
  return <div className={'issue' + (bound ? ' is-done' : '') + (sub && selected.has(r.node) ? ' is-selected' : '')}
    onClick={() => actions.locate(r.key)}>
    <div className="issue-main">
      <span className="field" title={sub ? undefined : r.path}>{label}{sub && <small>{sub}</small>}</span>
      {!sub && <Preview value={r.value} unit={unitFor(r.category)}/>}
      {bound ? <span className="badge" data-tone="success"><Icon name="check"/>Bound</span> : <Badge status={r.status} group={r.group}/>}
    </div>
    {bound ? <div className="issue-action"><span className="token">{bound}</span></div> :
      !r.editable ? <div className="issue-action"><span className="meta">Locked layer · read-only</span></div> :
      <div className="issue-action">
        {r.variable && <span className="current" title="Current variable">{r.variable}</span>}
        {canBind && (exact ? <button className="suggest" onClick={stop(() => actions.apply(r.key, exact))} title={exact.collection}>
          <span className="token">{exact.name}</span><span className="go">{r.group === 'Typography' ? 'Apply' : 'Bind'}</span>
        </button> : list?.length ? <button className="suggest is-soft" onClick={stop(() => actions.pick(r.key))}>
          {list[0].match === 'exact' ? list.length + ' exact matches' : 'Closest: ' + list[0].name + ' (' + list[0].explanation + ')'}
        </button> : list && <span className="meta" title="Nothing in your semantic collections is close to this value.">
          {r.group === 'Typography' ? 'No style nearby' : 'No token nearby'}
        </span>)}
        <span className="spacer"/>
        <button className="ghost reveal" onClick={stop(() => actions.ignore([r.key], 'property', true))}
          title="Mark as intentional. Stored in the file for everyone.">Ignore</button>
        {canBind && <button className="ghost" onClick={stop(() => actions.pick(r.key))}>{exact || list?.length ? 'Other…' : 'Choose token…'}</button>}
      </div>}
  </div>;
}
