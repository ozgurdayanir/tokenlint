// Pure, replaceable suggestion module. It receives candidates that were already
// filtered by semantic collection and data type and resolved in the consumer's
// mode, and only ranks them. No AI or remote services.
import {type Candidate, equalValue, isTypo, type Property, unitFor, type Value} from '../shared/model';

export type Match = 'exact'|'approximate';
export interface Suggestion {
  id: string;
  name: string;
  collection: string;
  value: Value;
  match: Match;
  explanation: string;
}
export interface SuggestionEngine {
  suggest(property: Pick<Property, 'value'|'binding'> & {category?: string}, candidates: readonly Candidate[]):
      readonly Suggestion[];
}

const LIMIT = 3;

/** Distance between two values, or null when they cannot be compared. */
export function distance(a: Value, b: Value): number|null {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b);
  if (typeof a === 'number' || typeof b === 'number') return null;
  // Typography is only comparable within the same font; size drives the distance.
  if (isTypo(a) || isTypo(b)) {
    if (!isTypo(a) || !isTypo(b) || a.family !== b.family || a.style !== b.style) return null;
    return Math.abs(a.size - b.size) + (a.lineHeight === b.lineHeight ? 0 : .5) +
        (a.letterSpacing === b.letterSpacing ? 0 : .5) + (a.textCase === b.textCase ? 0 : .5);
  }
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b, a.a - b.a);
}

/** Approximate matches must stay close enough to be a plausible intent. */
function near(target: Value, d: number) {
  if (typeof target === 'number') return d <= Math.max(2, Math.abs(target) * 0.25);
  if (isTypo(target)) return d <= 2;
  return d <= 0.06;
}

function explain(target: Value, candidate: Value, category?: string) {
  if (equalValue(target, candidate)) return 'Same value';
  if (typeof target === 'number' && typeof candidate === 'number') {
    const delta = Number((candidate - target).toFixed(2));
    return (delta > 0 ? '+' : '') + delta + (unitFor(category) === '%' ? '%' : ' px');
  }
  if (isTypo(target) && isTypo(candidate)) {
    const delta = Number((candidate.size - target.size).toFixed(2));
    return delta ? 'Size ' + (delta > 0 ? '+' : '') + delta : 'Line height or spacing differs';
  }
  return 'Similar color';
}

export const valueSuggestions: SuggestionEngine = {
  suggest(property, candidates) {
    const eligible = candidates.filter(
        c => c.compatibility === 'compatible' && c.id !== property.binding);
    const ranked = eligible
                       .map(c => ({c, d: distance(property.value, c.value)}))
                       .filter((x): x is {c: Candidate; d: number} => x.d !== null)
                       .sort((a, b) => a.d - b.d || a.c.name.localeCompare(b.c.name));
    const exact = ranked.filter(x => equalValue(property.value, x.c.value));
    const pool = exact.length ? exact : ranked.filter(x => near(property.value, x.d));
    return pool.slice(0, LIMIT).map(({c}) => ({
                                       id: c.id,
                                       name: c.name,
                                       collection: c.collection,
                                       value: c.value,
                                       match: exact.length ? 'exact' : 'approximate',
                                       explanation: explain(property.value, c.value, property.category)
                                     }));
  }
};

/** A suggestion that can be applied without review: one unambiguous exact match. */
export function certain(list: readonly Suggestion[]|undefined) {
  return list?.length === 1 && list[0].match === 'exact' ? list[0] : null;
}

/**
 * A nearby token safe to snap to in bulk: the single closest approximate match,
 * within a tighter range than suggestions use (2 px or 10 %, or a barely
 * visible color shift). Ties are ambiguous and never snap.
 */
export function snapTarget(value: Value, list: readonly Suggestion[]|undefined) {
  const best = list?.[0];
  // Applying a different text style is a design decision, never a bulk snap.
  if (!best || best.match !== 'approximate' || isTypo(value)) return null;
  const d0 = distance(value, best.value);
  if (d0 === null) return null;
  const next = list![1] ? distance(value, list![1].value) : null;
  if (next !== null && Math.abs(next - d0) < 1e-9) return null;
  const close = typeof value === 'number' ? d0 <= Math.max(2, Math.abs(value) * 0.1) : d0 <= 0.03;
  return close ? best : null;
}
