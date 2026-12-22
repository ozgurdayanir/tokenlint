import {useState} from 'react';
import {categories, groups, type Category, type Collection, type Role, type Settings} from '../shared/model';
import {Icon} from './ui';

const roles: {role: Role; hint: string}[] = [
  {role: 'Semantic', hint: 'Tokens you apply to layers. Offered when binding.'},
  {role: 'Primitive', hint: 'Base values. Flagged when used directly, never offered.'},
  {role: 'Other', hint: 'Ignored for suggestions.'}
];
const scanOptions = [
  ['hidden', 'Hidden layers'], ['locked', 'Locked layers (read-only)'],
  ['instances', 'Instances and their children'], ['controlled', 'Sizes set by Auto Layout (hug / fill)']
] as const;

export function Setup({initial, collections, librariesLoading, first, save, close}: {
  initial: Settings;
  collections: Collection[];
  librariesLoading: boolean;
  first: boolean;
  save: (s: Settings) => void;
  close: () => void;
}) {
  const [s, set] = useState(initial);
  function change<K extends keyof Settings>(k: K, v: Settings[K]) {
    set({...s, [k]: v});
  }
  const mappings = s.mappings;
  const sources = new Map<string, Collection[]>();
  for (const c of collections) {
    const k = c.library || 'This file';
    if (!sources.has(k)) sources.set(k, []);
    sources.get(k)!.push(c);
  }
  const semanticCount = collections.filter(c => s.roles[c.key] === 'Semantic').length;

  return <section className={first ? 'page' : 'sheet'}>
    <header className="sheet-head">
      {!first && <button className="icon-button" onClick={close} aria-label="Back to audit"><Icon name="back"/></button>}
      <div>
        <h2>{first ? 'Set up TokenLint' : 'Settings'}</h2>
        <p className="meta">{first ? 'Tell TokenLint which collections hold your semantic tokens.' : 'Saving clears the current results.'}</p>
      </div>
    </header>
    <div className="sheet-body">
      <h3>Collection roles</h3>
      <ul className="legend">{roles.map(r => <li key={r.role}><b>{r.role}</b> {r.hint}</li>)}</ul>
      {!collections.length && !librariesLoading && <p className="empty">No variable collections in this file or its enabled libraries.</p>}
      {[...sources].map(([source, list]) => <div key={source} className="group">
        <h4>{source}</h4>
        {list.map(c => <div className="role-row" key={c.key}>
          <span className="name truncate" title={c.name}>{c.name}</span>
          <div className="seg" role="group" aria-label={'Role for ' + c.name}>
            {roles.map(({role}) => <button key={role} aria-pressed={(s.roles[c.key] || 'Other') === role}
              onClick={() => change('roles', {...s.roles, [c.key]: role})}>{role}</button>)}
          </div>
        </div>)}
      </div>)}
      {librariesLoading && <p className="meta pulse">Looking for enabled team libraries…</p>}

      <h3>Check these properties</h3>
      <div className="chips">{groups.map(g => <button key={g} className="chip" aria-pressed={s.groups.includes(g)}
        onClick={() => change('groups', s.groups.includes(g) ? s.groups.filter(x => x !== g) : [...s.groups, g])}>
        {s.groups.includes(g) && <Icon name="check"/>}{g}</button>)}</div>
      <p className="meta">Size is off by default: fixed widths and heights are rarely meant to be tokens.</p>

      <h3>Include in scans</h3>
      <div className="checks">{scanOptions.map(([k, title]) => <label key={k} className="toggle">
        <input type="checkbox" checked={s[k]} onChange={e => change(k, e.target.checked)}/>{title}</label>)}</div>

      <details className="advanced" open={mappings.length > 0 || !!s.iconPrefix || undefined}>
        <summary>Advanced</summary>
        <h3>Semantic path mappings</h3>
        <p className="meta">Use when variables have broad Figma scopes. Maps a path and everything below it to a category; the longest match wins.</p>
        {mappings.map((m, i) => {
          const update = (v: Partial<typeof m>) => change('mappings', mappings.map((x, j) => j === i ? {...x, ...v} : x));
          return <div className="mapping" key={i}>
            <input aria-label="Variable path prefix" placeholder="e.g. layout/gap" value={m.prefix} onChange={e => update({prefix: e.target.value})}/>
            <select aria-label="Semantic category" value={m.category} onChange={e => update({category: e.target.value as Category})}>
              {categories.filter(c => c !== 'Typography').map(c => <option key={c}>{c}</option>)}</select>
            <select aria-label="Mapping collection" value={m.collection} onChange={e => update({collection: e.target.value})}>
              <option value="">All semantic collections</option>
              {collections.filter(c => s.roles[c.key] === 'Semantic').map(c => <option key={c.key} value={c.key}>{c.name}</option>)}</select>
            <button className="icon-button" aria-label="Remove mapping" onClick={() => change('mappings', mappings.filter((_, j) => i !== j))}>
              <Icon name="close"/></button>
          </div>;
        })}
        <button className="ghost" onClick={() => change('mappings', [...mappings, {prefix: '', category: 'Spacing', collection: ''}])}>+ Add mapping</button>
        <h3>Icon layers</h3>
        <label className="stack"><span className="meta">Fills inside layers whose name starts with this prefix count as Icon Color.</span>
          <input placeholder="e.g. Icon/" value={s.iconPrefix} onChange={e => change('iconPrefix', e.target.value)}/>
        </label>
      </details>
    </div>
    <footer className="sheet-foot row-actions">
      {!semanticCount && <p className="hint warn">Mark at least one collection as Semantic to bind tokens.</p>}
      <div className="actions">
        {!first && <button onClick={close}>Cancel</button>}
        <button className="primary" onClick={() => save({
          ...s, mappings: mappings.map(m => ({...m, prefix: m.prefix.trim().replace(/\/+$/, '')})).filter(m => m.prefix)
        })}>{first ? 'Finish setup' : 'Save settings'}</button>
      </div>
    </footer>
  </section>;
}
