import type {Category, Field, Group, Property, Settings, Typo} from '../shared/model';
const corners =
    ['topLeftRadius', 'topRightRadius', 'bottomLeftRadius', 'bottomRightRadius'] as const;
const dimensions = ['width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight'] as const;
const shapes =
    new Set(['RECTANGLE', 'ELLIPSE', 'POLYGON', 'STAR', 'VECTOR', 'LINE', 'BOOLEAN_OPERATION']);
const frames = new Set(['FRAME', 'COMPONENT', 'INSTANCE', 'COMPONENT_SET']);
export function ancestry(node: BaseNode) {
  const chain: BaseNode[] = [];
  for (let p: BaseNode|null = node; p && p.type !== 'DOCUMENT'; p = p.parent) chain.push(p);
  return chain;
}
export function allowed(chain: BaseNode[], s: Settings) {
  return !chain.some(
      p => ('visible' in p && !p.visible && !s.hidden) ||
          ('locked' in p && p.locked && !s.locked) || (p.type === 'INSTANCE' && !s.instances));
}
function fixedAxis(n: SceneNode, horizontal: boolean) {
  if (n.type === 'GROUP' || n.type === 'BOOLEAN_OPERATION' || n.type === 'LINE' && !horizontal)
    return false;
  if ('layoutSizingHorizontal' in n &&
      (horizontal ? n.layoutSizingHorizontal : n.layoutSizingVertical) !== 'FIXED')
    return false;
  if (n.type === 'TEXT' &&
      (n.textAutoResize === 'WIDTH_AND_HEIGHT' || (!horizontal && n.textAutoResize === 'HEIGHT')))
    return false;
  if (n.parent && 'layoutMode' in n.parent && n.parent.layoutMode === 'GRID' &&
      'layoutPositioning' in n && n.layoutPositioning !== 'ABSOLUTE')
    return false;
  if ('constraints' in n) {
    const axis = horizontal ? n.constraints.horizontal : n.constraints.vertical;
    if (axis === 'STRETCH' || axis === 'SCALE') return false;
  }
  return true;
}
type TypeSource = {
  fontName: FontName; fontSize: number; lineHeight: LineHeight; letterSpacing: LetterSpacing;
  textCase: TextCase; textDecoration: TextDecoration
};
const round = (v: number) => Number(v.toFixed(2));
/** Normalized appearance of a text segment or a text style. */
export function typoOf(t: TypeSource): Typo {
  const lh = t.lineHeight.unit === 'AUTO' ? 'auto' :
      round(t.lineHeight.value) + (t.lineHeight.unit === 'PERCENT' ? '%' : '');
  const ls = round(t.letterSpacing.value) === 0 ? '0' :
      round(t.letterSpacing.value) + (t.letterSpacing.unit === 'PERCENT' ? '%' : 'px');
  return {
    family: t.fontName.family, style: t.fontName.style, size: t.fontSize, lineHeight: String(lh),
    letterSpacing: ls, textCase: t.textCase, decoration: t.textDecoration
  };
}
const segmentFields = ['textStyleId', 'fontName', 'fontSize', 'lineHeight', 'letterSpacing', 'textCase',
  'textDecoration', 'boundVariables'] as const;
/**
 * One property per distinct typography in a text layer: ranges sharing a text
 * style, or sharing the same raw appearance, form one group. Applying a style
 * then targets exactly those ranges and leaves the rest of the text alone.
 */
function typography(n: TextNode, props: Property[]) {
  if (!n.characters.length) return 0;
  let segments;
  try {
    segments = n.getStyledTextSegments([...segmentFields]);
  } catch {
    return 1;
  }
  const found = new Map<string, Property>();
  for (const seg of segments) {
    const value = typoOf(seg);
    const style = seg.textStyleId || undefined;
    const variables = !style && !!seg.boundVariables?.fontSize && !!seg.boundVariables?.fontFamily;
    const k = style ? 'style:' + style : (variables ? 'var:' : 'raw:') + JSON.stringify(value);
    const existing = found.get(k);
    if (existing) {
      existing.ranges!.push([seg.start, seg.end]);
      continue;
    }
    found.set(k, {
      field: 'textStyle', category: 'Typography', group: 'Typography', value, binding: style,
      variables: variables || undefined, ranges: [[seg.start, seg.end]], fingerprint: ''
    });
  }
  const list = [...found.values()];
  list.forEach((p, i) => {
    if (list.length > 1) p.index = i;
    p.fingerprint = JSON.stringify([n.characters.length, p.ranges, p.value, p.binding ?? '']);
    props.push(p);
  });
  return 0;
}
export function detect(n: SceneNode, s: Settings) {
  const props: Property[] = [];
  let unsupported = 0;
  function numeric(field: Exclude<Field, 'fills'|'strokes'|'textStyle'|'opacity'>, group: Exclude<Group, 'Color'|'Typography'|'Opacity'>,
      category: Category = group === 'Stroke' ? 'Stroke Width' : group as Category, binding?: string) {
    if (!(field in n)) return;
    const value: unknown = Reflect.get(n, field);
    if (value == null) return;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      unsupported++;
      return;
    }
    props.push({
      field,
      category,
      group,
      value,
      binding: binding ?? n.boundVariables?.[field]?.id,
      fingerprint: String(value)
    });
  }
  if (s.groups.includes('Color'))
    for (const field of ['fills', 'strokes'] as const) {
      if (!(field in n)) continue;
      if (field === 'strokes' && 'strokeWeight' in n && n.strokeWeight === 0) continue;
      const paints = field === 'fills' && 'fills' in n ? n.fills :
          field === 'strokes' && 'strokes' in n        ? n.strokes :
                                                         null;
      if (!Array.isArray(paints)) {
        unsupported++;
        continue;
      }
      const styled = field === 'fills' ? 'fillStyleId' in n && n.fillStyleId :
                                         'strokeStyleId' in n && n.strokeStyleId;
      const icon = s.iconPrefix.trim().toLowerCase();
      const isIcon =
          icon && ancestry(n).some(a => a.type !== 'PAGE' && a.name.toLowerCase().startsWith(icon));
      const category: Category = field === 'strokes' ? 'Border Color' :
          n.type === 'TEXT'                          ? 'Text Color' :
          isIcon                                     ? 'Icon Color' :
          frames.has(n.type)                         ? 'Background Color' :
                                                       'Other';
      paints.forEach((paint: Paint, index: number) => {
        if (paint.visible === false) return;
        if (styled || paint.type !== 'SOLID') {
          unsupported++;
          return;
        }
        const value = {...paint.color, a: paint.opacity ?? 1};
        props.push({
          field,
          index,
          category,
          group: 'Color',
          value,
          binding: paint.boundVariables?.color?.id,
          fingerprint: JSON.stringify([paints.length, paint])
        });
      });
    }
  if (s.groups.includes('Typography') && n.type === 'TEXT') unsupported += typography(n, props);
  if (s.groups.includes('Spacing') && 'layoutMode' in n &&
      (n.layoutMode === 'HORIZONTAL' || n.layoutMode === 'VERTICAL')) {
    for (const f of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] as const)
      numeric(f, 'Spacing');
    let participating = 0;
    for (const child of n.children) {
      if (child.visible &&
          (!('layoutPositioning' in child) || child.layoutPositioning !== 'ABSOLUTE'))
        participating++;
      if (participating >= 2) break;
    }
    if (participating >= 2 && n.primaryAxisAlignItems !== 'SPACE_BETWEEN')
      numeric('itemSpacing', 'Spacing');
    if (participating >= 2 && n.layoutWrap === 'WRAP' &&
        n.counterAxisAlignContent !== 'SPACE_BETWEEN')
      numeric('counterAxisSpacing', 'Spacing');
  }
  if (s.groups.includes('Stroke') && 'strokes' in n && Array.isArray(n.strokes) &&
      n.strokes.some(p => p.visible !== false) && n.strokeWeight !== 0) {
    const sides = ['strokeTopWeight', 'strokeRightWeight', 'strokeBottomWeight', 'strokeLeftWeight'] as const;
    if (typeof n.strokeWeight === 'number') {
      // Binding strokeWeight may be reported on the four sides instead; one shared id counts as bound.
      const ids = sides.map(f => n.boundVariables?.[f]?.id);
      const shared = ids[0] && ids.every(id => id === ids[0]) ? ids[0] : undefined;
      numeric('strokeWeight', 'Stroke', 'Stroke Width', n.boundVariables?.strokeWeight?.id ?? shared);
    } else if (sides[0] in n) {
      for (const f of sides) if (((n as FrameNode)[f]) > 0) numeric(f, 'Stroke');
    } else unsupported++;
  }
  // Only non-default opacity is a decision worth tokenizing; 100 % is the absence of one.
  if (s.groups.includes('Opacity') && 'opacity' in n && (n.opacity !== 1 || n.boundVariables?.opacity)) {
    props.push({
      field: 'opacity', category: 'Opacity', group: 'Opacity', value: Number((n.opacity * 100).toFixed(2)),
      binding: n.boundVariables?.opacity?.id, fingerprint: String(n.opacity)
    });
  }
  if (s.groups.includes('Radius')) {
    for (const f of corners) numeric(f, 'Radius');
    if ('cornerRadius' in n && !(corners[0] in n)) unsupported++;
  }
  if (s.groups.includes('Size') &&
      (frames.has(n.type) || shapes.has(n.type) || n.type === 'TEXT' ||
       (s.controlled && n.type === 'GROUP'))) {
    for (const f of dimensions) {
      if (f === 'width' || f === 'height') {
        if (!s.controlled && !fixedAxis(n, f === 'width')) continue;
      } else if (
          !('layoutMode' in n && n.layoutMode !== 'NONE') &&
          !(n.parent && 'layoutMode' in n.parent && n.parent.layoutMode !== 'NONE'))
        continue;
      numeric(f, 'Size');
    }
  }
  return {props, unsupported};
}
