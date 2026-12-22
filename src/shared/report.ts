// Pure report aggregation: shared by the plugin (build) and the UI (export).
import type {Suggestion} from '../engine/suggestion-engine';
import {coverage, formatValue, groups, type Group, type Row, type Status, unitFor} from './model';

export type ReportScope = 'page'|'file';
/** A scanned row with the page it came from. */
export type PagedRow = Row&{page: string};
export type Share = {eligible: number; valid: number; issues: number; percentage: number|null};
export type Report = {
  file: string;
  scope: ReportScope;
  date: string;
  pages: number;
  layers: number;
  unsupported: number;
  total: Share&{ignored: number};
  groups: (Share&{group: Group})[];
  /** Top-level frames, lowest coverage first. */
  frames: (Share&{page: string; frame: string})[];
  /** Raw values used most often, with the nearest semantic token if any. */
  raw: {category: string; value: string; count: number; layers: number; key: string; suggestion?: Pick<Suggestion, 'name'|'match'|'explanation'>}[];
  /** Primitive variables bound directly, most used first. */
  primitives: {variable: string; count: number}[];
  rows: {page: string; frame: string; path: string; layer: string; property: string; category: string;
    value: string; status: Status; variable: string; ignored: boolean}[];
};

const VALID: Status = 'Valid Semantic Token';
function share(rows: Row[]): Share {
  const c = coverage({layers: 0, unsupported: 0, rows});
  return {eligible: c.eligible, valid: c.counts[VALID], issues: c.eligible - c.counts[VALID], percentage: c.percentage};
}
/** Name of the top-level frame a row belongs to: its outermost ancestor, or itself. */
export const frameOf = (r: PagedRow, names: Map<string, string>) => {
  const top = r.trail?.length ? r.trail[r.trail.length - 1] : r.node;
  return names.get(top) ?? r.name;
};
export const rawKey = (r: Row) => r.category + '|' + formatValue(r.value, unitFor(r.category));

export function buildReport(input: {
  file: string; scope: ReportScope; pages: number; layers: number; unsupported: number; rows: PagedRow[];
  /** Node id → name for top-level frames. */
  frames: Map<string, string>;
  suggestions?: Map<string, Suggestion[]>;
  date?: Date;
}): Report {
  const counted = input.rows.filter(r => !r.ignored);
  const total = {...share(input.rows), ignored: input.rows.filter(r => r.ignored).length};

  const byGroup = groups.map(group => ({group, ...share(counted.filter(r => r.group === group))}))
                      .filter(g => g.eligible > 0);

  const frameRows = new Map<string, PagedRow[]>();
  for (const r of counted) {
    const k = r.page + '\u0000' + frameOf(r, input.frames);
    frameRows.set(k, [...(frameRows.get(k) ?? []), r]);
  }
  const frames = [...frameRows].map(([k, list]) => {
    const [page, frame] = k.split('\u0000');
    return {page, frame, ...share(list)};
  }).filter(f => f.percentage !== null)
    .sort((a, b) => a.percentage! - b.percentage! || b.issues - a.issues).slice(0, 50);

  const raw = new Map<string, PagedRow[]>();
  for (const r of counted) {
    if (r.status !== 'Missing Token') continue;
    const k = rawKey(r);
    raw.set(k, [...(raw.get(k) ?? []), r]);
  }
  const rawList = [...raw].sort(([, a], [, b]) => b.length - a.length).slice(0, 30).map(([key, list]) => {
    const s = input.suggestions?.get(key)?.[0];
    return {
      key, category: list[0].category, value: formatValue(list[0].value, unitFor(list[0].category)), count: list.length,
      layers: new Set(list.map(r => r.node)).size,
      ...(s ? {suggestion: {name: s.name, match: s.match, explanation: s.explanation}} : {})
    };
  });

  const prim = new Map<string, number>();
  for (const r of counted) if (r.status === 'Primitive Token' && r.variable) prim.set(r.variable, (prim.get(r.variable) ?? 0) + 1);

  return {
    file: input.file, scope: input.scope, date: (input.date ?? new Date()).toISOString(), pages: input.pages,
    layers: input.layers, unsupported: input.unsupported, total, groups: byGroup, frames,
    raw: rawList,
    primitives: [...prim].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([variable, count]) => ({variable, count})),
    rows: input.rows.map(r => ({
      page: r.page, frame: frameOf(r, input.frames), path: r.path, layer: r.name,
      property: r.field + (r.index !== undefined ? ' ' + (r.index + 1) : ''), category: r.category,
      value: formatValue(r.value, unitFor(r.category)), status: r.status, variable: r.variable ?? '', ignored: !!r.ignored
    }))
  };
}

const pct = (s: Share) => s.percentage === null ? '—' : Math.round(s.percentage) + '%';

export function toMarkdown(r: Report) {
  const lines = [
    '# Token report: ' + r.file, '',
    (r.scope === 'file' ? 'Whole file, ' + r.pages + (r.pages === 1 ? ' page' : ' pages') : 'One page') +
        ' · ' + r.date.slice(0, 10) + ' · ' + r.layers + ' layers', '',
    '**Coverage ' + pct(r.total) + '**: ' + r.total.valid + ' of ' + r.total.eligible + ' properties use semantic tokens' +
        (r.total.ignored ? ' (' + r.total.ignored + ' ignored)' : '') + '.', '',
    '| Category | Coverage | Issues |', '| --- | ---: | ---: |',
    ...r.groups.map(g => '| ' + g.group + ' | ' + pct(g) + ' | ' + g.issues + ' |')
  ];
  if (r.frames.length) lines.push('', '## Lowest coverage', '',
      ...r.frames.slice(0, 10).map((f, i) => (i + 1) + '. ' + (r.scope === 'file' ? f.page + ' / ' : '') + f.frame +
          ': ' + pct(f) + ' (' + f.issues + ' issues)'));
  if (r.raw.length) lines.push('', '## Most repeated raw values', '',
      ...r.raw.slice(0, 15).map(v => '- ' + v.value + ' (' + v.category + ') ×' + v.count + ': ' +
          (!v.suggestion ? 'no token nearby' : v.suggestion.match === 'exact' ? 'bind to ' + v.suggestion.name :
              'nearest ' + v.suggestion.name + ' (' + v.suggestion.explanation + ')')));
  if (r.primitives.length) lines.push('', '## Primitives used directly', '',
      ...r.primitives.slice(0, 10).map(p => '- ' + p.variable + ' ×' + p.count));
  return lines.join('\n') + '\n';
}

// Layer and page names are user content: neutralize spreadsheet formulas.
const safe = (s: string) => /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
const cell = (v: string|boolean) => {
  const s = String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export function toCsv(r: Report) {
  const head = ['Page', 'Frame', 'Path', 'Layer', 'Property', 'Category', 'Value', 'Status', 'Variable or style', 'Ignored'];
  return [head, ...r.rows.map(x => [safe(x.page), safe(x.frame), safe(x.path), safe(x.layer), x.property, x.category, x.value, x.status, safe(x.variable), x.ignored])]
             .map(line => line.map(cell).join(',')).join('\n') + '\n';
}
