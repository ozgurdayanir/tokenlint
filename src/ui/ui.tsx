import type {ReactNode} from 'react';
import {formatValue, type Field, type Group, isColor, isTypo, type Row, type Status, type Unit, type Value} from '../shared/model';
import type {Command} from '../shared/messages';

export function send(msg: Command) {
  parent.postMessage({pluginMessage: msg}, '*');
}

export type Tone = 'danger'|'warning'|'neutral'|'success';
export const statusMeta: Record<Status, {label: string; tone: Tone; hint: string}> = {
  'Missing Token': {label: 'Raw value', tone: 'danger', hint: 'No variable is bound to this property.'},
  'Primitive Token': {label: 'Primitive', tone: 'warning', hint: 'Bound to a primitive. Use a semantic token instead.'},
  'Mismatched Token': {label: 'Wrong role', tone: 'warning', hint: 'Bound to a semantic token from another category.'},
  'Other Collection': {label: 'Other collection', tone: 'neutral', hint: 'Bound to a collection that is not marked Semantic.'},
  'Unverified': {label: 'Unverified', tone: 'neutral', hint: 'The binding could not be resolved, or its category is unclear.'},
  'Valid Semantic Token': {label: 'Token', tone: 'success', hint: 'Bound to a compatible semantic token.'}
};
/** Issue statuses, most severe first. */
export const issueStatuses = ['Missing Token', 'Primitive Token', 'Mismatched Token', 'Other Collection', 'Unverified'] as const;

const fieldNames: Record<Field, string> = {
  fills: 'Fill', strokes: 'Stroke',
  paddingTop: 'Padding top', paddingRight: 'Padding right', paddingBottom: 'Padding bottom', paddingLeft: 'Padding left',
  itemSpacing: 'Gap', counterAxisSpacing: 'Row gap',
  topLeftRadius: 'Radius top left', topRightRadius: 'Radius top right',
  bottomLeftRadius: 'Radius bottom left', bottomRightRadius: 'Radius bottom right',
  textStyle: 'Text style',
  strokeWeight: 'Stroke width', strokeTopWeight: 'Stroke top', strokeRightWeight: 'Stroke right',
  strokeBottomWeight: 'Stroke bottom', strokeLeftWeight: 'Stroke left', opacity: 'Opacity',
  width: 'Width', height: 'Height', minWidth: 'Min width', minHeight: 'Min height', maxWidth: 'Max width', maxHeight: 'Max height'
};
export function fieldLabel(r: Pick<Row, 'field'|'index'>) {
  // Text with several typographies is split into parts, in reading order.
  if (r.field === 'textStyle') return 'Text style' + (r.index !== undefined ? ' · part ' + (r.index + 1) : '');
  return fieldNames[r.field] + (r.index !== undefined && r.index > 0 ? ' ' + (r.index + 1) : '');
}

export function Preview({value, strong, unit}: {value: Value; strong?: boolean; unit?: Unit}) {
  const formatted = formatValue(value, unit);
  if (isTypo(value)) return <span className={'value is-type' + (strong ? ' is-strong' : '')} title={formatted}>
    <i className="glyph" aria-hidden="true">Ag</i>{formatted}
  </span>;
  return <span className={'value' + (strong ? ' is-strong' : '')}>
    {isColor(value) && <i className="swatch" style={{backgroundColor: formatted}}/>}
    {formatted}
  </span>;
}

export function Badge({status, group}: {status: Status; group?: Group}) {
  const m = statusMeta[status];
  const text = group === 'Typography' && status === 'Missing Token';
  return <span className="badge" data-tone={m.tone} title={text ? 'This text uses no text style.' : m.hint}>
    {text ? 'No style' : m.label}</span>;
}

const paths = {
  back: 'M10 3.5 5.5 8l4.5 4.5',
  sliders: 'M2.5 5h6.5m2.5 0h2M2.5 11h2m2.5 0h6.5M10.25 3.5v3M5.75 9.5v3',
  target: 'M8 2.5v2M8 11.5v2M2.5 8h2M11.5 8h2M8 5.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5Z',
  check: 'm3.5 8.5 3 3 6-7',
  close: 'm4.5 4.5 7 7m0-7-7 7',
  chevron: 'm6 4 4 4-4 4',
  download: 'M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10',
  refresh: 'M12.5 8a4.5 4.5 0 1 1-1.32-3.18M12.5 3v2.5H10',
  help: 'M8 13.5A5.5 5.5 0 1 0 8 2.5a5.5 5.5 0 0 0 0 11ZM6.4 6.3a1.7 1.7 0 1 1 2.5 1.5c-.6.3-.9.7-.9 1.3M8 11.2v.1',
  eyeOff: 'M3 3l10 10M6.6 6.6a2 2 0 0 0 2.8 2.8M4.4 5.2C3.4 6 2.7 7 2.5 8c.6 2 3 4 5.5 4 1 0 1.9-.3 2.7-.8M7 4.1c.3-.1.7-.1 1-.1 2.5 0 4.9 2 5.5 4-.2.7-.6 1.4-1.1 2'
};
export function Icon({name}: {name: keyof typeof paths}) {
  return <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
    <path d={paths[name]} fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

/** TokenLint mark: a raw value (dashed) snapping onto a token (green) where the guides cross. */
export function Logo({size = 20}: {size?: number}) {
  // Below ~32px the dashes turn to mush, so small sizes get a solid ghost ring.
  const small = size < 32;
  return <svg className="logo" width={size} height={size} viewBox="0 0 128 128" fill="none" aria-hidden="true">
    <rect width="128" height="128" rx="30" fill="#141414"/>
    <path d="M76 20v88M20 76h88" stroke="#fff" strokeOpacity=".2" strokeWidth="4" strokeLinecap="round"/>
    <circle cx="46" cy="46" r="17" stroke="#fff" strokeOpacity={small ? .55 : .5} strokeWidth={small ? 7 : 5}
      {...(small ? {} : {strokeDasharray: '5 7.5', strokeLinecap: 'round' as const})}/>
    <circle cx="76" cy="76" r="17" fill="#2BD57F"/>
  </svg>;
}

export function Chip({pressed, onClick, count, children, tone}: {
  pressed: boolean; onClick: () => void; count?: number; children: ReactNode; tone?: Tone
}) {
  return <button className="chip" aria-pressed={pressed} data-tone={tone} onClick={onClick}>
    {tone && <i className="dot"/>}{children}{count !== undefined && <span className="count">{count}</span>}
  </button>;
}
