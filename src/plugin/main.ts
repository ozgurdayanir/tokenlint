import {allowed, ancestry} from '../engine/property-detector';
import {type Suggestion, valueSuggestions} from '../engine/suggestion-engine';
import type {Command, Event, Scope} from '../shared/messages';
import {type Audit, type Collection, defaults, equalValue, merge, migrate, plural, propId, type Row, type Settings} from '../shared/model';
import {buildReport, type PagedRow, rawKey, type ReportScope} from '../shared/report';

import {bindAny, readTarget} from './binding-service';
import {styleCandidates, textStyles} from './text-styles';
import {inspect, readIgnore, scan, writeIgnore} from './scanner';
import {candidatesFor, discoverLibraries, localCollections, type Pool, pool, type ValueCache, within} from './variables';

const SIZE_KEY = 'tokenlint.size.v1';
const post = (e: Event) => figma.ui.postMessage(e);
let settings: Settings = defaults, collections: Collection[] = [];
let audit: Audit|null = null, roots: readonly SceneNode[] = [], rootIds = new Set<string>();
let mode: Scope = 'selection', scope: Scope = 'selection';
// `epoch` expires individual requests; `generation` expires an audit and the
// suggestions, pools and caches derived from it.
let epoch = 0, generation = 0, busy = false, ready = false, reporting = false;
let pools = new Map<'COLOR'|'FLOAT', Promise<Pool>>();
let values: ValueCache = new Map();
let styles: Promise<TextStyle[]>|null = null;

function invalidate() {
  generation++;
  audit = null;
  pools = new Map();
  values = new Map();
  styles = null;
}
/** Candidates for one property: text styles for text, semantic variables otherwise. */
async function candidatesOf(n: SceneNode, row: Row, cache?: ValueCache) {
  if (row.group === 'Typography') {
    if (!styles) {
      styles = textStyles();
      styles.catch(() => styles = null);
    }
    return styleCandidates(await styles);
  }
  return candidatesFor(n, row, settings, await source(row), cache);
}
function source(row: Row) {
  const type = row.group === 'Color' ? 'COLOR' : 'FLOAT';
  if (!pools.has(type)) {
    const loading = pool(type, settings, collections);
    loading.catch(() => pools.delete(type));
    pools.set(type, loading);
  }
  return pools.get(type)!;
}
const onPage = (n: BaseNode|null): n is SceneNode =>
    !!n && 'visible' in n && !n.removed && ancestry(n).includes(figma.currentPage);
const inScope = (n: BaseNode) => ancestry(n).some(a => rootIds.has(a.id));

/* ---------- Selection: focus inside the scanned layers, rescan outside ---------- */

let selfSelection = '';
let autoTimer: ReturnType<typeof setTimeout>|undefined;
function selection() {
  const nodes = figma.currentPage.selection;
  const ids = nodes.map(n => n.id);
  const signature = [...ids].sort().join(',');
  const origin = signature && signature === selfSelection ? 'plugin' : 'user';
  selfSelection = '';
  const same = ids.length === rootIds.size && ids.every(id => rootIds.has(id));
  const inside = !!audit && ids.length > 0 && !same && nodes.every(inScope);
  post({type: 'selection', count: ids.length, nodes: ids.slice(0, 500), origin, within: inside});
  if (ready && mode === 'selection' && origin === 'user' && ids.length && !same && !inside) autoScan();
}
function autoScan(delay = 250) {
  if (autoTimer !== undefined) clearTimeout(autoTimer);
  autoTimer = setTimeout(() => {
    if (busy) return autoScan(200);
    if (mode !== 'selection' || !figma.currentPage.selection.length) return;
    void run(ticket => startScan('selection', ticket));
  }, delay);
}

/* ---------- Live updates from canvas edits ---------- */

const changed = new Set<string>(), created = new Set<string>(), deleted = new Set<string>();
let changeTimer: ReturnType<typeof setTimeout>|undefined;
function onNodeChange(e: NodeChangeEvent) {
  if (!audit) return;
  for (const c of e.nodeChanges) {
    if (c.type === 'DELETE') deleted.add(c.id);
    else if (c.type === 'CREATE') created.add(c.id);
    else changed.add(c.id);
  }
  if (changeTimer !== undefined) clearTimeout(changeTimer);
  changeTimer = setTimeout(flushChanges, 400);
}
function flushChanges() {
  if (busy) {
    changeTimer = setTimeout(flushChanges, 300);
    return;
  }
  const ids = [...changed], adds = [...created], gone = [...deleted];
  changed.clear();
  created.clear();
  deleted.clear();
  if (!audit) return;
  void run(async () => {
    await patch([...ids, ...gone], {created: adds, silent: true});
  }, true);
}
let watched: PageNode|null = null;
function watch() {
  watched?.off('nodechange', onNodeChange);
  watched = figma.currentPage;
  watched.on('nodechange', onNodeChange);
}

figma.on('selectionchange', selection);
figma.on('currentpagechange', () => {
  epoch++;
  busy = false;
  invalidate();
  roots = [];
  rootIds = new Set();
  watch();
  post({type: 'reset', message: 'Page changed.'});
  selection();
});
watch();

/* ---------- Audit, suggestions and in-place patches ---------- */

const actionable = (r: Row) => r.editable && !r.ignored && r.status !== 'Valid Semantic Token';

/** Ranks semantic candidates for open issues in the background, in batches. */
async function suggest(rows: Row[], gen: number) {
  const byNode = new Map<string, Row[]>();
  for (const r of rows.filter(actionable)) {
    if (!byNode.has(r.node)) byNode.set(r.node, []);
    byNode.get(r.node)!.push(r);
  }
  let batch: Record<string, Suggestion[]> = {}, last = Date.now();
  const flush = (done: boolean) => {
    post({type: 'suggestions', items: batch, done});
    batch = {};
    last = Date.now();
  };
  try {
    for (const [id, list] of byNode) {
      if (gen !== generation) return;
      const n = await figma.getNodeByIdAsync(id);
      if (!n || !('visible' in n) || n.removed) continue;
      for (const row of list) {
        try {
          const found = await candidatesOf(n, row, values);
          batch[row.key] = [...valueSuggestions.suggest(row, found.candidates)];
        } catch { /* No suggestion; manual selection stays available. */
        }
      }
      if (Date.now() - last > 120) {
        if (gen !== generation) return;
        flush(false);
        await new Promise<void>(ok => setTimeout(ok, 0));
      }
    }
  } finally {
    if (gen === generation) flush(true);
  }
}

async function startScan(next: Scope, ticket: number) {
  figma.skipInvisibleInstanceChildren = !settings.hidden;
  const nodes = next === 'page' ? figma.currentPage.children : figma.currentPage.selection;
  if (next === 'selection' && !nodes.length) throw Error('Select at least one layer to check.');
  invalidate();
  roots = nodes;
  rootIds = new Set(nodes.map(n => n.id));
  scope = next;
  post({type: 'scanning', scope: next});
  const result =
      await scan(roots, settings, () => ticket === epoch, n => post({type: 'progress', layers: n}));
  if (ticket !== epoch) return;
  audit = result;
  post({type: 'audit', audit, scope, notice: ''});
  void suggest(audit.rows, generation);
}

/**
 * Re-reads the given layers and replaces their rows in place. Deleted layers
 * drop with their descendants; created layers inside the scanned scope are
 * scanned with their children.
 */
async function patch(ids: string[], opts: {created?: string[]; applied?: string[]; notice?: string; silent?: boolean} = {}) {
  if (!audit) return;
  const gen = generation;
  const known = new Set(audit.rows.map(r => r.node));
  const removed = new Set<string>(), fresh: Row[] = [], touched = new Set<string>();
  const queue = new Set(ids);
  for (const id of queue) {
    const n = await figma.getNodeByIdAsync(id);
    if (!onPage(n) || !allowed(ancestry(n), settings)) {
      removed.add(id);
      continue;
    }
    // Ignore edits to layers outside the audit unless they sit in its scope.
    if (!known.has(id) && !inScope(n)) continue;
    // A layer ignore covers its children, so toggling it (also by undo) refreshes them too.
    if (audit && audit.rows.some(r => r.ignoreOwner === id) !== !!readIgnore(n).layer)
      for (const r of audit.rows) if ((r.trail ?? []).includes(id)) queue.add(r.node);
    touched.add(id);
    fresh.push(...(await inspect(n, settings)).rows);
  }
  for (const id of opts.created ?? []) {
    const n = await figma.getNodeByIdAsync(id);
    if (!onPage(n) || !inScope(n)) continue;
    const sub = await scan([n], settings, () => gen === generation, () => {});
    for (const r of sub.rows) touched.add(r.node);
    fresh.push(...sub.rows);
  }
  if (gen !== generation || !audit) return;
  const drop = audit.rows.filter(r => touched.has(r.node) || removed.has(r.node) ||
      (r.trail ?? []).some(a => removed.has(a))).map(r => r.key);
  if (!drop.length && !fresh.length) return;
  audit = {...audit, rows: merge(audit.rows, new Set(drop), fresh)};
  post({type: 'patch', drop, rows: fresh, applied: opts.applied ?? [], notice: opts.notice ?? ''});
  void suggest(fresh, generation);
}

function active(ticket: number) {
  if (ticket !== epoch) throw Error('Request expired.');
}
async function target(row: Row) {
  const n = await figma.getNodeByIdAsync(row.node);
  if (!onPage(n)) throw Error('Layer moved or was removed.');
  return n;
}

/** Runs one exclusive task; later tasks expire earlier ones. */
async function run(task: (ticket: number) => Promise<void>, quiet = false) {
  // Background work (live patches) is short: user commands wait for it instead of being dropped.
  for (let waited = 0; busy && !quiet && waited < 15000; waited += 30)
    await new Promise<void>(ok => setTimeout(ok, 30));
  if (busy) {
    if (!quiet) post({type: 'error', message: 'TokenLint is busy. Try again in a moment.'});
    return;
  }
  busy = true;
  const ticket = ++epoch;
  try {
    await task(ticket);
  } catch (e) {
    if (ticket === epoch && !quiet)
      post({type: 'error', message: e instanceof Error ? e.message : String(e)});
  } finally {
    if (ticket === epoch) busy = false;
  }
}

async function ignore(msg: Extract<Command, {type: 'ignore'}>) {
  if (!audit) throw Error('Check a selection first.');
  const rows = msg.keys.map(k => audit!.rows.find(r => r.key === k)).filter((r): r is Row => !!r);
  if (!rows.length) throw Error('These properties changed. Check again.');
  const affected = new Set<string>();
  try {
    if (msg.scope === 'property') {
      const byNode = new Map<string, Row[]>();
      for (const r of rows) byNode.set(r.node, [...(byNode.get(r.node) ?? []), r]);
      for (const [, list] of byNode) {
        const n = await target(list[0]);
        const data = readIgnore(n), ids = list.map(propId);
        writeIgnore(n, {...data, props: msg.on ? [...(data.props ?? []), ...ids] : (data.props ?? []).filter(x => !ids.includes(x))});
        affected.add(n.id);
      }
    } else {
      const owners = new Set(rows.map(r => msg.on ? r.node : r.ignoreOwner ?? r.node));
      for (const id of owners) {
        const n = await figma.getNodeByIdAsync(id);
        if (!onPage(n)) continue;
        writeIgnore(n, {...readIgnore(n), layer: msg.on});
      }
      for (const r of audit.rows)
        if (owners.has(r.node) || (r.trail ?? []).some(a => owners.has(a))) affected.add(r.node);
    }
  } catch (e) {
    if (e instanceof Error && /instance/i.test(e.message))
      throw Error('Layers inside instances cannot be marked. Ignore the instance or its main component instead.');
    throw e;
  }
  figma.commitUndo();
  const what = msg.scope === 'layer' ? plural(new Set(rows.map(r => r.ignoreOwner ?? r.node)).size, 'layer') :
      plural(rows.length, 'property');
  await patch([...affected], {notice: (msg.on ? 'Ignored ' : 'Restored ') + what + '.'});
}

/** Scans the page or the whole file without touching the Fix audit, then aggregates. */
async function report(scope: ReportScope, ticket: number) {
  reporting = true;
  try {
    figma.skipInvisibleInstanceChildren = !settings.hidden;
    const pages = scope === 'file' ? [...figma.root.children] : [figma.currentPage];
    const rows: PagedRow[] = [], frames = new Map<string, string>();
    let layers = 0, unsupported = 0;
    for (const [i, page] of pages.entries()) {
      if (page !== figma.currentPage) await page.loadAsync();
      active(ticket);
      for (const c of page.children) frames.set(c.id, c.name);
      const base = layers;
      const a = await scan(page.children, settings, () => ticket === epoch,
          n => post({type: 'progress', layers: base + n, page: page.name, step: i + 1, of: pages.length}));
      active(ticket);
      layers += a.layers;
      unsupported += a.unsupported;
      for (const r of a.rows) rows.push({...r, page: page.name});
    }
    // Nearest semantic token for the most repeated raw values: one lookup per value.
    const firsts = new Map<string, PagedRow>(), counts = new Map<string, number>();
    for (const r of rows) {
      if (r.ignored || r.status !== 'Missing Token') continue;
      const k = rawKey(r);
      if (!firsts.has(k)) firsts.set(k, r);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const suggestions = new Map<string, Suggestion[]>();
    for (const [k] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 30)) {
      const r = firsts.get(k)!;
      try {
        const n = await figma.getNodeByIdAsync(r.node);
        if (!n || !('visible' in n)) continue;
        suggestions.set(k, [...valueSuggestions.suggest(r, (await candidatesOf(n, r, values)).candidates)]);
      } catch { /* No suggestion for this value. */
      }
      active(ticket);
    }
    post({type: 'report', report: buildReport({
      file: figma.root.name, scope, pages: pages.length, layers, unsupported, rows, frames, suggestions
    })});
  } finally {
    reporting = false;
  }
}

figma.ui.onmessage = async (msg: Command) => {
  if (msg.type === 'resize') {
    const size = {
      width: Math.round(Math.min(900, Math.max(360, msg.width))),
      height: Math.round(Math.min(1200, Math.max(420, msg.height)))
    };
    figma.ui.resize(size.width, size.height);
    void figma.clientStorage.setAsync(SIZE_KEY, size).catch(() => {});
    return;
  }
  if (msg.type === 'cancel') {
    epoch++;
    busy = false;
    if (reporting) {
      reporting = false;
      post({type: 'cancelled', message: 'Report cancelled.', report: true});
      return;
    }
    invalidate();
    post({type: 'cancelled', message: 'Check cancelled.'});
    return;
  }
  if (msg.type === 'live') {
    mode = msg.scope;
    ready = true;
    const ids = figma.currentPage.selection.map(n => n.id);
    const same = ids.length === rootIds.size && ids.every(id => rootIds.has(id));
    if (mode === 'selection' && ids.length && !(same && audit && scope === 'selection')) autoScan(0);
    return;
  }
  await run(async ticket => {
    if (msg.type === 'settings') {
      await within(figma.clientStorage.setAsync('tokenlint.settings.v1', msg.settings), 10000,
          'Settings could not be saved. Please retry.');
      active(ticket);
      settings = msg.settings;
      invalidate();
      rootIds = new Set();
      post({type: 'setup', collections, settings, first: false, warning: ''});
      selection();
      return;
    }
    if (msg.type === 'init') {
      const [saved, local] = await within(Promise.all([
        figma.clientStorage.getAsync('tokenlint.settings.v1') as Promise<Settings | undefined>,
        localCollections()
      ]), 10000, 'Figma did not finish loading local collections. Retry setup.');
      active(ticket);
      collections = local;
      settings = {...defaults, ...migrate(saved)};
      post({type: 'setup', collections, settings, first: !saved, warning: ''});
      selection();
      void discoverLibraries(local).then(data => {
        collections = data.collections;
        post({type: 'collections', ...data});
      });
      return;
    }
    if (msg.type === 'scan') return startScan(msg.scope, ticket);
    if (msg.type === 'report') return report(msg.scope, ticket);
    if (msg.type === 'ignore') return ignore(msg);
    if (msg.type === 'select') {
      const ids = [...new Set(msg.keys.map(k => audit?.rows.find(r => r.key === k)?.node).filter((x): x is string => !!x))];
      const nodes: SceneNode[] = [];
      for (const id of ids) {
        const n = await figma.getNodeByIdAsync(id);
        if (onPage(n)) nodes.push(n);
      }
      if (!nodes.length) throw Error('These layers moved or were removed.');
      active(ticket);
      selfSelection = nodes.map(n => n.id).sort().join(',');
      figma.currentPage.selection = nodes;
      figma.viewport.scrollAndZoomIntoView(nodes);
      post({type: 'located'});
      return;
    }
    if (msg.type === 'applyMany') {
      const written = new Set<string>(), applied: string[] = [];
      let skipped = 0;
      for (const item of msg.items) {
        try {
          const row = audit?.rows.find(r => r.key === item.key);
          if (!row || row.ignored) throw Error('stale');
          const n = await target(row);
          // Without a confirmation token, bind() refuses any write that changes
          // the value, so only exact matches go through.
          const msg1 = {type: 'apply' as const, key: item.key, id: item.id, expanded: false};
          let pending = await bindAny(row, n, msg1, settings, () => active(ticket), false);
          // A snap may change the value, but only to exactly what was previewed.
          if (pending && item.before !== undefined && item.after !== undefined &&
              equalValue(pending.before, item.before) && equalValue(pending.after, item.after))
            pending = await bindAny(row, n, {...msg1, confirmation: pending.confirmation}, settings, () => active(ticket), false);
          if (pending) throw Error('value change');
          written.add(n.id);
          applied.push(row.key);
        } catch {
          active(ticket);
          skipped++;
        }
      }
      if (applied.length) figma.commitUndo();
      await patch([...written], {
        applied,
        notice: (msg.items.some(i => i.after !== undefined) ? 'Snapped ' : 'Bound ') + plural(applied.length, 'property') +
            (skipped ? ' · ' + skipped + ' skipped because they changed or no longer match' : '') + '.'
      });
      return;
    }
    const row = audit?.rows.find(r => r.key === msg.key);
    if (!row) throw Error('This property changed. Check again.');
    const n = await target(row);
    active(ticket);
    if (msg.type === 'locate') {
      selfSelection = n.id;
      figma.currentPage.selection = [n];
      figma.viewport.scrollAndZoomIntoView([n]);
      post({type: 'located'});
      return;
    }
    if (msg.type === 'pick') {
      const live = readTarget(n, row, settings);
      if (!live || live.fingerprint !== row.fingerprint || live.binding !== row.binding)
        throw Error('This property changed. Check again.');
      // Fresh value cache: the picker always shows values as they are now.
      const result = await candidatesOf(n, {...row, ...live});
      active(ticket);
      post({type: 'picker', key: row.key, ...result});
      return;
    }
    const pending = await bindAny(row, n, msg, settings, () => active(ticket));
    if (pending) {
      post(pending);
      return;
    }
    await patch([n.id], {applied: [row.key], notice: 'Bound ' + row.name + '.'});
  });
};

figma.showUI(__html__, {width: 440, height: 680, themeColors: true});
void figma.clientStorage.getAsync(SIZE_KEY)
    .then((size?: {width: number; height: number}) => {
      if (size?.width && size?.height) figma.ui.resize(size.width, size.height);
    })
    .catch(() => {});
