import {type KeyboardEvent, useEffect, useMemo, useRef, useState} from 'react';
import {distance, valueSuggestions} from '../engine/suggestion-engine';
import {type Candidate, equalValue, formatValue, isTypo, type Row, unitFor} from '../shared/model';
import type {Event} from '../shared/messages';
import {Badge, fieldLabel, Icon, Preview} from './ui';

type Confirm = Extract<Event, {type: 'confirm'}>;

function delta(row: Row, c: Candidate) {
  if (equalValue(row.value, c.value)) return {text: 'Same value', exact: true};
  if (typeof row.value === 'number' && typeof c.value === 'number') {
    const d = Number((c.value - row.value).toFixed(2));
    return {text: (d > 0 ? '+' : '') + d + (unitFor(row.category) === '%' ? '%' : ' px'), exact: false};
  }
  if (isTypo(row.value) && isTypo(c.value) && row.value.family === c.value.family && row.value.style === c.value.style) {
    const d = Number((c.value.size - row.value.size).toFixed(2));
    return {text: d ? 'Size ' + (d > 0 ? '+' : '') + d : 'Spacing differs', exact: false};
  }
  return {text: 'Different', exact: false};
}

export function Picker({row, items, skipped, apply, confirm, close, busy}: {
  row: Row;
  items: Candidate[];
  skipped: number;
  apply: (id: string, expanded: boolean, proof?: string) => void;
  confirm: Confirm|null;
  close: () => void;
  busy: boolean;
}) {
  const [query, setQuery] = useState(''), [collection, setCollection] = useState('');
  const [expanded, setExpanded] = useState(false);
  const text = row.group === 'Typography';
  const unit = unitFor(row.category);
  const suggested = useMemo(() => valueSuggestions.suggest(row, items), [row, items]);
  const [id, select] = useState(suggested[0]?.id ?? '');
  const list = useRef<HTMLDivElement>(null);

  const eligible = items.filter(x => expanded || x.compatibility === 'compatible');
  const q = query.trim().toLowerCase();
  const filtered = eligible.filter(x => (!collection || collection === x.collection) &&
      [x.name, x.category, x.collection, formatValue(x.value, unitFor(x.category))].join(' ').toLowerCase().includes(q));
  const groups = new Map<string, Candidate[]>();
  for (const x of [...filtered].sort((a, b) => a.name.localeCompare(b.name))) {
    const k = text ? x.collection : x.collection + ' · ' + x.category;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(x);
  }
  const top = q || collection ? [] : suggested.map(s => items.find(x => x.id === s.id)!).filter(Boolean);
  const sections: [string, Candidate[]][] = [
    ...(top.length ? [['Suggested', top] as [string, Candidate[]]] : []),
    ...[...groups].sort(([a], [b]) => a.localeCompare(b))
  ];
  const order = [...new Set(sections.flatMap(([, l]) => l.map(x => x.id)))];
  const selected = items.find(x => x.id === id && filtered.includes(x));
  const review = confirm && selected?.id === confirm.id ? confirm : null;
  const mode = items.find(x => x.mode)?.mode;

  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block: 'nearest'});
  }, [id]);

  function keys(e: KeyboardEvent) {
    if (e.key === 'Escape') return close();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const i = order.indexOf(id), step = e.key === 'ArrowDown' ? 1 : -1;
      const next = order[Math.max(0, Math.min(order.length - 1, i < 0 ? 0 : i + step))];
      if (next) select(next);
    }
    if (e.key === 'Enter' && selected && !busy) {
      e.preventDefault();
      apply(selected.id, expanded, review?.confirmation);
    }
  }

  return <section className="sheet" onKeyDown={keys}>
    <header className="sheet-head">
      <button className="icon-button" onClick={close} aria-label="Back to audit"><Icon name="back"/></button>
      <div className="min-w-0">
        <h2>{text ? 'Choose text style' : 'Choose token'}</h2>
        <p className="meta truncate">{row.path ? row.path + ' / ' : ''}{row.name}</p>
      </div>
    </header>
    <div className="target">
      <span className="field">{fieldLabel(row)}</span>
      <Preview value={row.value} unit={unit}/>
      <Badge status={row.status} group={row.group}/>
      {mode && <span className="meta">Resolved in {mode}</span>}
    </div>
    <div className="search">
      <input autoFocus type="search" placeholder={text ? 'Search style name, font or size' : 'Search name, path or value'} aria-label="Search tokens"
        value={query} onChange={e => setQuery(e.target.value)}/>
      <select aria-label="Filter collection" value={collection} onChange={e => setCollection(e.target.value)}>
        <option value="">All collections</option>
        {[...new Set(items.map(x => x.collection))].map(c => <option key={c}>{c}</option>)}
      </select>
    </div>
    <div className="options" ref={list} role="listbox" aria-label="Tokens">
      {sections.map(([title, l]) => <section key={title}>
        <h3>{title}</h3>
        {l.map(x => {
          const d = delta(row, x);
          return <button key={title + x.id} role="option" aria-selected={x.id === id} className="option"
            onClick={() => select(x.id)} onDoubleClick={() => !busy && apply(x.id, expanded)}>
            <Preview value={x.value} unit={unit}/>
            <span className="name">{x.name}
              {x.id === row.binding && <small>Current</small>}
              {x.compatibility !== 'compatible' && <small className="warn">
                {x.compatibility === 'unknown' ? 'Unverified category' : 'Other category'}</small>}
            </span>
            <span className={'delta' + (d.exact ? ' is-exact' : '')}>{d.text}</span>
          </button>;
        })}
      </section>)}
      {!filtered.length && <p className="empty">
        {eligible.length ? 'No matches for this search.' : text ? 'No text styles in this file or on this page yet.' :
          'No compatible tokens. Check collection roles and path mappings in Settings.'}</p>}
      {text ? <p className="hint">Figma does not let plugins list a library's text styles. Library styles appear here once they are used on this page.</p> :
      <label className="toggle">
        <input type="checkbox" checked={expanded} onChange={e => setExpanded(e.target.checked)}/>
        Show tokens from other categories
      </label>}
      {expanded && <p className="hint warn">These can bind a different semantic role. Use them deliberately.</p>}
      {skipped > 0 && <p className="hint">{skipped} unavailable variables or libraries skipped.</p>}
    </div>
    <footer className="sheet-foot">
      {selected ? <>
        <div className="comparison">
          <Preview value={review?.before ?? row.value} unit={unit}/>
          <span aria-hidden="true">→</span>
          <Preview value={review?.after ?? selected.value} strong unit={unit}/>
          <span className="name truncate">{selected.name}</span>
        </div>
        {(review || distance(row.value, selected.value) !== 0) &&
          <p className="hint warn">{review ? 'This changes the design value. Confirm to continue.' : (text ? 'The text will look different.' : 'The value will change.') + ' You will be asked to confirm.'}</p>}
        <button className="primary w-full" disabled={busy} onClick={() => apply(selected.id, expanded, review?.confirmation)}>
          {review ? 'Confirm value change' : text ? 'Apply style' : 'Bind token'}<kbd>↵</kbd></button>
      </> : <p className="meta">Select a token. Use ↑ ↓ and ↵ to move faster.</p>}
    </footer>
  </section>;
}
