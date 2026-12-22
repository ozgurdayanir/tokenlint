export const categories = [
  'Spacing', 'Radius', 'Size', 'Text Color', 'Background Color', 'Border Color', 'Icon Color',
  'Typography', 'Stroke Width', 'Opacity', 'Other'
] as const;
export type Category = typeof categories[number];
export const groups = ['Color', 'Typography', 'Spacing', 'Radius', 'Stroke', 'Opacity', 'Size'] as const;
export type Group = typeof groups[number];
export type Role = 'Semantic'|'Primitive'|'Other';
export type Settings = {
  roles: Record<string, Role>; mappings: {prefix: string; category: Category; collection: string}[];
  iconPrefix: string;
  groups: Group[];
  hidden: boolean;
  locked: boolean;
  instances: boolean;
  controlled: boolean;
  /** Settings format version, used to migrate stored settings. */
  schema?: number;
};
export const defaults: Settings = {
  roles: {},
  iconPrefix: '',
  mappings: [],
  // Fixed sizes are rarely meant to be tokens, so Size is opt-in.
  groups: ['Color', 'Typography', 'Spacing', 'Radius', 'Stroke', 'Opacity'],
  hidden: false,
  locked: false,
  instances: false,
  controlled: false,
  schema: 4
};
/**
 * Upgrades stored settings once per schema step.
 * 2: Size checks became opt-in. 3: Typography checks were added, on by default.
 * 4: Stroke width and opacity checks were added, on by default.
 */
export function migrate(saved: Settings|undefined): Settings|undefined {
  if (!saved) return saved;
  let next = saved;
  if ((next.schema ?? 1) < 2) next = {...next, groups: next.groups.filter(g => g !== 'Size'), schema: 2};
  if ((next.schema ?? 1) < 3)
    next = {...next, groups: [...new Set([...next.groups, 'Typography' as const])], schema: 3};
  if ((next.schema ?? 1) < 4)
    next = {...next, groups: [...new Set([...next.groups, 'Stroke' as const, 'Opacity' as const])], schema: 4};
  return next;
}
export type Collection = {
  key: string; name: string;
  library?: string
};
export type Color = {r: number; g: number; b: number; a: number};
/** Text appearance a text style decides, normalized so equal styles compare equal. */
export type Typo = {
  family: string; style: string; size: number; lineHeight: string; letterSpacing: string;
  textCase: string; decoration: string
};
export type Value = number|Color|Typo;
export const isTypo = (v: Value): v is Typo => typeof v === 'object' && 'family' in v;
export const isColor = (v: Value): v is Color => typeof v === 'object' && 'r' in v;
export const statuses = [
  'Valid Semantic Token', 'Missing Token', 'Primitive Token', 'Mismatched Token',
  'Other Collection', 'Unverified'
] as const;
export type Status = typeof statuses[number];
export type Field = 'fills'|'strokes'|'paddingTop'|'paddingRight'|'paddingBottom'|'paddingLeft'|
    'itemSpacing'|'counterAxisSpacing'|'topLeftRadius'|'topRightRadius'|'bottomLeftRadius'|
    'bottomRightRadius'|'width'|'height'|'minWidth'|'minHeight'|'maxWidth'|'maxHeight'|'textStyle'|
    'strokeWeight'|'strokeTopWeight'|'strokeRightWeight'|'strokeBottomWeight'|'strokeLeftWeight'|'opacity';
export type Property = {
  field: Field;
  index?: number; category: Category; group: Group; value: Value;
  binding?: string; fingerprint: string;
  /** Text only: character ranges this typography covers. */
  ranges?: [number, number][];
  /** Text only: no style, but font family and size are bound to variables. */
  variables?: boolean
};
export type Row = Property&{
  key: string;
  node: string;
  name: string;
  path: string;
  status: Status;
  variable?: string;
  editable: boolean;
  /** Ancestor node ids, nearest first, excluding the page. */
  trail?: string[];
  /** Marked as intentional, on the property itself or on a containing layer. */
  ignored?: 'property'|'layer';
  /** The layer that carries a layer-level ignore. */
  ignoreOwner?: string
};
/** Stored on a layer with setPluginData, so ignores live in the file. */
export const IGNORE_KEY = 'tokenlint.ignore';
export type Ignore = {layer?: boolean; props?: string[]};
export const propId = (p: {field: Field; index?: number}) =>
    p.field + (p.index === undefined ? '' : '#' + p.index);
export function parseIgnore(raw: string): Ignore {
  try {
    const v = raw ? JSON.parse(raw) : {};
    return {layer: v.layer === true, props: Array.isArray(v.props) ? v.props.filter((x: unknown) => typeof x === 'string') : []};
  } catch {
    return {};
  }
}
export type Audit = {
  layers: number; unsupported: number; rows: Row[]
};
export type Candidate = {
  id: string; name: string; collection: string; category: string;
  compatibility: 'compatible' | 'unknown' | 'incompatible';
  value: Value;
  /** Mode name the value was resolved in, when the collection has several modes. */
  mode?: string
};
/** Removes rows by key and inserts replacements where the first removed row was. */
export function merge(rows: Row[], drop: Set<string>, fresh: Row[]) {
  const at = rows.findIndex(r => drop.has(r.key));
  const freshKeys = new Set(fresh.map(r => r.key));
  const kept = rows.filter(r => !drop.has(r.key) && !freshKeys.has(r.key));
  kept.splice(at < 0 ? kept.length : Math.min(at, kept.length), 0, ...fresh);
  return kept;
}
/** Labels of freshly bound rows. A row that turns into an issue again, for example after an undo, loses its label. */
export function settle(done: ReadonlyMap<string, string>, applied: ReadonlyMap<string, string>, fresh: Row[]) {
  const next = new Map(done);
  for (const r of fresh) if (r.ignored || r.status !== 'Valid Semantic Token') next.delete(r.key);
  for (const [key, name] of applied) next.set(key, name);
  return next;
}
export const plural = (n: number, word: string) =>
    n + ' ' + (n === 1 ? word : word.endsWith('y') ? word.slice(0, -1) + 'ies' : word + 's');
/** Opacity is a percentage, like Figma's opacity variables; other numbers are pixels. */
export type Unit = 'px'|'%';
export const unitFor = (category?: string): Unit => category === 'Opacity' ? '%' : 'px';
export function formatValue(v: Value, unit: Unit = 'px') {
  if (typeof v === 'number') return Number(v.toFixed(4)) + (unit === '%' ? '%' : ' px');
  if (isTypo(v)) {
    const extra = [v.letterSpacing !== '0' && v.letterSpacing + ' tracking',
      v.textCase !== 'ORIGINAL' && v.textCase.toLowerCase().replace('_', ' '),
      v.decoration !== 'NONE' && v.decoration.toLowerCase()].filter(Boolean);
    return v.family + ' ' + v.style + ' · ' + Number(v.size.toFixed(2)) + '/' + v.lineHeight +
        (extra.length ? ' · ' + extra.join(', ') : '');
  }
  return '#' +
      [v.r, v.g, v.b, ...(v.a === 1 ? [] : [v.a])]
          .map(c => Math.round(c * 255).toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase();
}
export function equalValue(a: Value, b: Value) {
  if (typeof a === 'number' || typeof b === 'number') return a === b;
  if (isTypo(a) || isTypo(b)) {
    if (!isTypo(a) || !isTypo(b)) return false;
    return a.family === b.family && a.style === b.style && Math.abs(a.size - b.size) < 1e-4 &&
        a.lineHeight === b.lineHeight && a.letterSpacing === b.letterSpacing &&
        a.textCase === b.textCase && a.decoration === b.decoration;
  }
  return (['r', 'g', 'b', 'a'] as const).every(k => Math.abs(a[k] - b[k]) < 1e-7);
}
export function coverage(audit: Audit) {
  const counts = Object.fromEntries(statuses.map(s => [s, 0])) as Record<Status, number>;
  const seen = new Set<string>();
  let actionable = 0, ignored = 0;
  for (const row of audit.rows) {
    if (seen.has(row.key)) continue;
    // Ignored properties are intentional: they never lower or raise coverage.
    if (row.ignored) {
      seen.add(row.key);
      ignored++;
      continue;
    }
    seen.add(row.key);
    counts[row.status]++;
    if (row.editable && row.status !== 'Valid Semantic Token') actionable++;
  }
  const verified = seen.size - ignored - counts.Unverified;
  return {
    counts,
    ignored,
    eligible: seen.size - ignored,
    actionable,
    percentage: verified ? 100 * counts['Valid Semantic Token'] / verified : null
  };
}
