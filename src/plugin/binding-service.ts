import {confirmation, guard} from '../engine/binding';
import {allowed, ancestry, detect} from '../engine/property-detector';
import {resolve} from '../engine/resolver';
import type {Command, Event} from '../shared/messages';
import type {Row, Settings} from '../shared/model';
import {equalValue} from '../shared/model';

import {defaultMode, lookup, metadata} from './variables';
import {typoOf} from '../engine/property-detector';

export function readTarget(n: SceneNode, row: Row, settings: Settings) {
  const chain = ancestry(n);
  if (n.removed || !chain.includes(figma.currentPage))
    throw Error('Layer is no longer on the scanned page.');
  if (!allowed(chain, settings) || chain.some(p => 'locked' in p && p.locked))
    throw Error('Layer is locked or excluded.');
  return detect(n, settings).props.find(p => p.field === row.field && p.index === row.index);
}
type Apply = Extract<Command, {type: 'apply'}>;
type Confirmation = Extract<Event, {type: 'confirm'}>;
export async function bind(
    row: Row, n: SceneNode, msg: Apply, settings: Settings, checkActive: () => void,
    commit = true): Promise<Confirmation|null> {
  const v = await lookup(msg.id);
  if (!v) throw Error('Variable is unavailable.');
  const meta = await metadata(v);
  if (!meta) throw Error('Collection is unavailable.');
  const beforeVariable = row.binding ? await lookup(row.binding) : null;
  const previous = beforeVariable ? await resolve(beforeVariable, n, lookup, defaultMode) : null;
  const value = await resolve(v, n, lookup, defaultMode);
  if (value === null) throw Error('Variable could not be resolved in this mode.');
  checkActive();
  const live = readTarget(n, row, settings);
  guard(row, live, meta, settings, msg.expanded);
  if (!live) throw Error('Property is unavailable.');
  const before = previous ?? live.value;
  if (!equalValue(before, row.value)) throw Error('The effective value changed. Scan again.');
  const proof = confirmation(row.key, v.id, before, value, live.fingerprint);
  if (proof && proof !== msg.confirmation) {
    return {type: 'confirm', key: row.key, id: v.id, before, after: value, confirmation: proof};
  }
  const field = live.field;
  if (field === 'fills' || field === 'strokes') {
    const paints = field === 'fills' && 'fills' in n ? n.fills :
        field === 'strokes' && 'strokes' in n        ? n.strokes :
                                                       null;
    const i = live.index;
    if (!Array.isArray(paints) || i === undefined || paints[i]?.type !== 'SOLID')
      throw Error('Paint is unavailable.');
    const copy: Paint[] = paints.slice();
    copy[i] = figma.variables.setBoundVariableForPaint(paints[i], 'color', v);
    if (field === 'fills' && 'fills' in n)
      n.fills = copy;
    else if (field === 'strokes' && 'strokes' in n)
      n.strokes = copy;
    else
      throw Error('Unsupported paint target.');
  } else if (field !== 'textStyle')
    n.setBoundVariable(field, v);
  else
    throw Error('Text uses text styles, not variables.');
  if (readTarget(n, row, settings)?.binding !== v.id)
    throw Error('Binding could not be verified. Check the layer and scan again.');
  // Bulk writes commit once at the end so a single Undo reverts the batch.
  if (commit) figma.commitUndo();
  return null;
}

/**
 * Applies a text style to the ranges of one typography group. Same contract as
 * bind(): re-read the live text, confirm a value change, write, then verify.
 */
export async function bindTextStyle(
    row: Row, n: SceneNode, msg: Apply, settings: Settings, checkActive: () => void,
    commit = true): Promise<Confirmation|null> {
  const style = await figma.getStyleByIdAsync(msg.id);
  if (!style || style.type !== 'TEXT') throw Error('Text style is unavailable.');
  checkActive();
  if (n.type !== 'TEXT') throw Error('This layer is no longer text.');
  const live = readTarget(n, row, settings);
  if (!live || live.fingerprint !== row.fingerprint || !live.ranges)
    throw Error('This text changed. Check again.');
  if (n.hasMissingFont) throw Error('This text uses a missing font. Install it or replace it first.');
  const text = style as TextStyle;
  const after = typoOf(text);
  const proof = confirmation(row.key, style.id, live.value, after, live.fingerprint);
  if (proof && proof !== msg.confirmation) {
    return {type: 'confirm', key: row.key, id: style.id, before: live.value, after, confirmation: proof};
  }
  const fonts = new Map<string, FontName>([[JSON.stringify(text.fontName), text.fontName]]);
  for (const seg of n.getStyledTextSegments(['fontName'])) fonts.set(JSON.stringify(seg.fontName), seg.fontName);
  try {
    await Promise.all([...fonts.values()].map(f => figma.loadFontAsync(f)));
  } catch {
    throw Error('The font ' + text.fontName.family + ' ' + text.fontName.style + ' is not available.');
  }
  checkActive();
  for (const [start, end] of live.ranges) await n.setRangeTextStyleIdAsync(start, end, style.id);
  if (live.ranges.some(([start, end]) => n.getRangeTextStyleId(start, end) !== style.id))
    throw Error('Text style could not be verified. Check the layer and try again.');
  if (commit) figma.commitUndo();
  return null;
}

/** Writes a variable or a text style, depending on the property. */
export function bindAny(row: Row, n: SceneNode, msg: Apply, settings: Settings, checkActive: () => void, commit = true) {
  return row.group === 'Typography' ? bindTextStyle(row, n, msg, settings, checkActive, commit) :
                                      bind(row, n, msg, settings, checkActive, commit);
}
