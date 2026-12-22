import assert from 'node:assert/strict';

import {confirmation, guard} from '../src/engine/binding';
import {classify, match, semantic} from '../src/engine/compatibility';
import type {Metadata} from '../src/engine/compatibility';
import {allowed, detect} from '../src/engine/property-detector';
import {resolve} from '../src/engine/resolver';
import {scan} from '../src/plugin/scanner';
import {candidates} from '../src/plugin/variables';
import {coverage, defaults, equalValue, formatValue, groups, IGNORE_KEY, merge, migrate, plural, settle} from '../src/shared/model';
import type {Property, Row, Settings} from '../src/shared/model';

const settings: Settings = {
  ...defaults,
  groups: [...groups],
  roles: {sem: 'Semantic', base: 'Primitive'},
  mappings: [{prefix: 'layout/gap', category: 'Spacing', collection: 'sem'}]
};
const property: Property = {
  field: 'paddingTop',
  category: 'Spacing',
  group: 'Spacing',
  value: 16,
  fingerprint: '16',
  binding: 'alias'
};
const meta: Metadata = {
  name: 'layout/gap/md',
  collection: 'sem',
  type: 'FLOAT',
  scopes: ['ALL_SCOPES']
};
function fixture(values: Record < string, unknown >= {}): SceneNode {
  return {
    type: 'FRAME',
    id: 'frame',
    name: 'Frame',
    visible: true,
    layoutMode: 'HORIZONTAL',
    paddingTop: 16,
    paddingBottom: 4,
    paddingLeft: 8,
    paddingRight: 8,
    itemSpacing: 4,
    children: [],
    parent: null,
    ...values
  } as unknown as SceneNode;
}
for (const [name, collection, expected] of [
         ['semantic', 'sem', 'Valid Semantic Token'], ['primitive', 'base', 'Primitive Token'],
         ['other', 'arbitrary', 'Other Collection']] as const)
  test(
      name + ' collection classification',
      () => assert.equal(classify(property, {...meta, collection}, settings, true), expected));
test(
    'missing raw binding',
    () => assert.equal(
        classify({...property, binding: undefined}, null, settings, false), 'Missing Token'));
test(
    'unreadable binding',
    () => assert.equal(classify(property, null, settings, false), 'Unverified'));
test(
    'unknown float role stays unverified',
    () => assert.equal(classify(property, {...meta, name: 'n/16'}, settings, true), 'Unverified'));
test(
    'incompatible Figma type',
    () => assert.equal(
        classify(property, {...meta, type: 'COLOR'}, settings, true), 'Mismatched Token'));
test(
    'radius and gap stay distinct at equal values',
    () => assert.equal(
        match(property, {...meta, name: 'r/md', scopes: ['CORNER_RADIUS']}, settings).compatibility,
        'incompatible'));
test(
    'frame fill is incompatible with text',
    () => assert.equal(
        match(
            {...property, group: 'Color', category: 'Text Color'},
            {...meta, name: 'b', type: 'COLOR', scopes: ['FRAME_FILL']}, settings)
            .compatibility,
        'incompatible'));
test(
    'broad fills remain uncertain',
    () => assert.equal(
        match(
            {...property, group: 'Color', category: 'Text Color'},
            {...meta, name: 'b', type: 'COLOR', scopes: ['ALL_FILLS']}, settings)
            .compatibility,
        'unknown'));
test(
    'explicit mapping precedes scopes',
    () => assert.equal(
        match(property, {...meta, scopes: ['CORNER_RADIUS']}, settings).compatibility,
        'compatible'));
test(
    'path segment boundary',
    () => assert.equal(
        match(property, {...meta, name: 'layout/gapped/md'}, settings).compatibility, 'unknown'));
test(
    'conflicting explicit mappings remain uncertain',
    () => assert.equal(
        match(property, meta, {
          ...settings,
          mappings:
              [...settings.mappings, {prefix: 'layout/gap', collection: 'sem', category: 'Radius'}]
        }).compatibility,
        'unknown'));
test(
    'primitive and unconfigured roles excluded',
    () => assert.deepEqual(
        ['Semantic', 'Primitive', 'Other', undefined].map(r => semantic(r as never)),
        [true, false, false, false]));
const fields = (s: SceneNode) => detect(s, settings).props.map(p => p.field);
const flowChildren = [{visible: true}, {visible: true}];
test(
    'four independent padding sides',
    () => assert.equal(fields(fixture()).filter(f => f.startsWith('padding')).length, 4));
test(
    'packed and wrap gaps detected',
    () => assert.ok(
        fields(fixture({children: flowChildren, layoutWrap: 'WRAP', counterAxisSpacing: 12}))
            .includes('counterAxisSpacing') &&
        fields(fixture({children: flowChildren})).includes('itemSpacing')));
test('distributed gaps excluded', () => assert.ok(!fields(fixture({
                                                     children: flowChildren,
                                                     primaryAxisAlignItems: 'SPACE_BETWEEN'
                                                   })).includes('itemSpacing')));
test(
    'no spacing from freeform width',
    () => assert.equal(
        detect(fixture({layoutMode: 'NONE', width: 16}), settings)
            .props.filter(p => p.group === 'Spacing')
            .length,
        0));
test('hug and fill dimensions excluded', () => assert.ok(!fields(fixture({
                                                            layoutSizingHorizontal: 'HUG',
                                                            layoutSizingVertical: 'FILL',
                                                            width: 40,
                                                            height: 30
                                                          })).includes('width')));
test(
    'mixed paints counted outside coverage',
    () => assert.equal(detect(fixture({fills: Symbol('mixed')}), settings).unsupported, 1));
test(
    'independent corners have no duplicate aggregate',
    () => assert.equal(
        detect(fixture({cornerRadius: Symbol(), topLeftRadius: 0, bottomRightRadius: 8}), settings)
            .props.filter(p => p.group === 'Radius')
            .length,
        2));
const solid = {
  type: 'SOLID',
  color: {r: 1, g: 0, b: 0},
  opacity: 0.5,
  blendMode: 'MULTIPLY'
};
test('multiple paints retain original indices and binding identity', () => {
  const r = detect(
      fixture(
          {fills: [solid, {type: 'IMAGE'}, {...solid, boundVariables: {color: {id: 'paint'}}}]}),
      settings);
  assert.deepEqual(
      r.props.filter(p => p.group === 'Color').map(p => [p.index, p.binding]),
      [[0, undefined], [2, 'paint']]);
  assert.equal(r.unsupported, 1);
});
test(
    'style-backed paints excluded from writes',
    () => assert.equal(
        detect(fixture({fills: [solid], fillStyleId: 'S:123'}), settings).unsupported, 1));
test(
    'hidden and locked ancestors excluded',
    () => assert.equal(
        allowed([fixture({locked: true})], settings) ||
            allowed([fixture({visible: false})], settings),
        false));
test('overlapping selection roots deduplicated', async () => {
  const child = fixture({id: 'child'}), parent = fixture({children: [child]});
  const a = await scan([parent, child], settings, () => true, () => {});
  assert.equal(a.layers, 2);
  assert.equal(new Set(a.rows.map(r => r.key)).size, a.rows.length);
});
test(
    'zero verified denominator',
    () => assert.equal(coverage({layers: 0, unsupported: 3, rows: []}).percentage, null));
test('coverage excludes unverified, unsupported and duplicate rows', () => {
  const rows = ['Valid Semantic Token', 'Unverified', 'Missing Token'].map(
      (status, i) => ({...property, status, key: String(i), editable: true} as Row));
  const s = coverage({layers: 1, unsupported: 10, rows: [...rows, rows[0]]});
  assert.equal(s.percentage, 50);
  assert.equal(s.eligible, 3);
  assert.equal(s.actionable, 2);
});
const consumer = fixture({resolvedVariableModes: {s: 'dark', p: 'custom'}});
function variable(id: string, collection: string, values: Record<string, unknown>, value = 24) {
  return {
    id,
    variableCollectionId: collection,
    valuesByMode: values,
    resolveForConsumer: (n: SceneNode) => {
      assert.equal(n, consumer);
      return {value, resolvedType: 'FLOAT'};
    }
  } as unknown as Variable;
}
const alias = (id: string) => ({type: 'VARIABLE_ALIAS', id});
test('recursive cross-collection aliases follow effective consumer modes', async () => {
  const vars = [
    variable('a', 's', {light: 0, dark: alias('b')}), variable('b', 'p', {custom: alias('c')}),
    variable('c', 'p', {custom: 24})
  ];
  const visits: string[] = [];
  const value = await resolve(vars[0], consumer, async id => {
    visits.push(id);
    return vars.find(v => v.id === id) ?? null;
  });
  assert.deepEqual(visits, ['b', 'c']);
  assert.equal(value, 24);
});
test('circular alias yields unverified', async () => {
  const v = variable('a', 's', {dark: alias('a')});
  assert.equal(await resolve(v, consumer, async () => v), null);
});
test(
    'missing alias yields unverified',
    async () => assert.equal(
        await resolve(variable('a', 's', {dark: alias('gone')}), consumer, async () => null),
        null));
test(
    'Figma resolution exception yields unverified',
    async () => assert.equal(
        await resolve(
            {
              ...variable('a', 's', {}),
              resolveForConsumer() {
                throw Error();
              }
            },
            consumer, async () => null),
        null));
test('live guard rejects stale values and bindings', () => {
  for (const changed of [{...property, fingerprint: '24'}, {...property, binding: 'b'}, undefined])
    assert.throws(() => guard(property, changed, meta, settings, false), /changed/);
});
test('expanded picker never permits primitives or wrong data types', () => {
  for (const m of [{...meta, collection: 'base'}, {...meta, type: 'COLOR'}])
    assert.throws(() => guard(property, property, m, settings, true), /eligible/);
});
test(
    'compatible manual binding allowed',
    () => assert.doesNotThrow(() => guard(property, property, meta, settings, false)));
test('uncertain compatibility requires explicit expanded selection', () => assert.throws(
         () => guard(property, property, {...meta, name: 'n'}, settings, false), /compatibility/));
test('confirmation specific to values and variable', () => {
  assert.equal(confirmation('k', 'a', 16, 16, 's'), undefined);
  const proof = confirmation('k', 'a', 16, 24, 's');
  assert.ok(proof);
  assert.notEqual(proof, confirmation('k', 'a', 16, 32, 's'));
  assert.notEqual(proof, confirmation('k', 'b', 16, 24, 's'));
});
test(
    'color comparisons include alpha',
    () => assert.equal(equalValue({r: 1, g: 0, b: 0, a: 1}, {r: 1, g: 0, b: 0, a: 0.5}), false));
test('real picker filtering uses variable collection identity', async () => {
  const vars = ['sem', 'base', 'u'].map(
      k =>
          ({...variable(k, k, {}), name: 'layout/gap/md', resolvedType: 'FLOAT', scopes: ['GAP']}));
  Object.assign(globalThis, {
    figma: {
      variables: {
        getLocalVariablesAsync: async () => vars,
        getVariableCollectionByIdAsync: async (key: string) => ({key})
      }
    }
  });
  assert.deepEqual(
      (await candidates(consumer, property, settings, [])).candidates.map(x => x.id), ['sem']);
});

import {bind} from '../src/plugin/binding-service';
import type {Command} from '../src/shared/messages';
function bindingFixture(color = false) {
  const page = {id: 'page', type: 'PAGE', name: 'Test page', parent: null};
  const n = fixture({
    parent: page,
    resolvedVariableModes: {sem: 'm'},
    fills: [solid, {...solid, blendMode: 'SCREEN'}],
    boundVariables: {}
  });
  const variables = new Map<string, Variable>();
  let undo = 0;
  const host = {
    currentPage: page,
    commitUndo: () => {
      undo++;
    },
    variables: {
      getVariableByIdAsync: async (id: string) => variables.get(id) ?? null,
      getVariableCollectionByIdAsync: async (key: string) => ({key, defaultModeId: 'm'}),
      setBoundVariableForPaint: (p: SolidPaint, _field: string, v: Variable) =>
          ({...p, boundVariables: {color: alias(v.id)}})
    }
  };
  Object.assign(globalThis, {figma: host});
  Object.assign(n, {
    setBoundVariable(field: string, v: Variable) {
      Object.assign(n, {boundVariables: {[field]: alias(v.id)}});
    }
  });
  const v = {
    id: 'candidate',
    variableCollectionId: 'sem',
    valuesByMode: {m: 24},
    resolvedType: color ? 'COLOR' : 'FLOAT',
    name: color ? 'surface/brand' : 'layout/gap/md',
    scopes: color ? ['FRAME_FILL'] : ['GAP'],
    resolveForConsumer() {
      return {value: color ? {r: 1, g: 0, b: 0, a: .5} : 24};
    }
  } as unknown as Variable;
  variables.set(v.id, v);
  const p = detect(n, settings).props.find(p => p.field === (color ? 'fills' : 'paddingTop'))!;
  const row = {
    ...p,
    key: 'target',
    node: n.id,
    name: 'Test',
    path: 'Page',
    status: 'Missing Token',
    editable: true
  } as Row;
  const msg: Extract < Command,
      {type: 'apply'} >= {type: 'apply', id: v.id, key: row.key, expanded: false};
  return {row, n, v, msg, host, undo: () => undo};
}
test('numeric change requires a round trip before write and verifies identity', async () => {
  const {row, n, v, msg, undo} = bindingFixture();
  const pending = await bind(row, n, msg, settings, () => {});
  assert.equal(pending?.after, 24);
  assert.equal(undo(), 0);
  assert.deepEqual(n.boundVariables, {});
  assert.equal(
      await bind(row, n, {...msg, confirmation: pending!.confirmation}, settings, () => {}), null);
  assert.equal(n.boundVariables?.paddingTop?.id, v.id);
  assert.equal(undo(), 1);
});
test('stale live property blocks confirmed mutation', async () => {
  const {row, n, msg} = bindingFixture();
  const pending = await bind(row, n, msg, settings, () => {});
  Object.assign(n, {paddingTop: 10});
  await assert.rejects(
      bind(row, n, {...msg, confirmation: pending!.confirmation}, settings, () => {}), /changed/);
  assert.deepEqual(n.boundVariables, {});
});
test('paint binding preserves opacity, blend mode and sibling paint', async () => {
  const {row, n, msg, undo} = bindingFixture(true);
  const frame = n as FrameNode;
  const original = frame.fills as SolidPaint[];
  assert.equal(await bind(row, n, msg, settings, () => {}), null);
  const paints = frame.fills as SolidPaint[];
  assert.equal(paints[0].boundVariables?.color?.id, msg.id);
  assert.equal(paints[0].opacity, .5);
  assert.equal(paints[0].blendMode, 'MULTIPLY');
  assert.equal(paints[1], original[1]);
  assert.equal(undo(), 1);
});
test('silent write failure never returns success', async () => {
  const {row, n, msg, undo} = bindingFixture(true);
  Object.defineProperty(n, 'fills', {get: () => [solid], set: () => {}});
  const p = detect(n, settings).props.find(p => p.field === 'fills')!;
  await assert.rejects(bind({...row, ...p}, n, msg, settings, () => {}), /verified/);
  assert.equal(undo(), 0);
});
test('locked or moved target rejects writes', async () => {
  const {row, n, msg} = bindingFixture();
  Object.assign(n, {locked: true});
  await assert.rejects(bind(row, n, msg, settings, () => {}), /locked/);
  Object.assign(n, {locked: false, parent: null});
  await assert.rejects(bind(row, n, msg, settings, () => {}), /page/);
});
test('default-mode alias cycle is detected when consumer has no override', async () => {
  const v = variable('a', 's', {dark: alias('a')});
  assert.equal(
      await resolve(v, fixture({resolvedVariableModes: {}}), async () => v, async () => 'dark'),
      null);
});

test(
    'inactive single-child gap excluded',
    () => assert.ok(!fields(fixture({
                       children: [{visible: true}, {visible: true, layoutPositioning: 'ABSOLUTE'}]
                     })).includes('itemSpacing')));

import {certain, snapTarget, valueSuggestions} from '../src/engine/suggestion-engine';
import type {Candidate} from '../src/shared/model';
const option = (id: string, value: Candidate['value'], compatibility: Candidate['compatibility'] = 'compatible') =>
    ({id, name: id, collection: 'Semantic', category: 'Spacing', compatibility, value} as Candidate);
test('exact matches rank first and hide approximate ones', () => {
  const s = valueSuggestions.suggest({value: 16}, [option('lg', 24), option('md', 16), option('md-2', 17)]);
  assert.deepEqual(s.map(x => [x.id, x.match]), [['md', 'exact']]);
  assert.equal(certain(s)?.id, 'md');
});
test('ambiguous exact matches are never certain', () => {
  const s = valueSuggestions.suggest({value: 16}, [option('a', 16), option('b', 16)]);
  assert.equal(s.length, 2);
  assert.equal(certain(s), null);
});
test('suggestions skip incompatible, current and distant candidates', () => {
  assert.deepEqual(valueSuggestions.suggest({value: 16, binding: 'cur'},
      [option('cur', 16), option('wrong', 16, 'unknown'), option('far', 64)]), []);
  const near = valueSuggestions.suggest({value: 16}, [option('sm', 12), option('md', 18)]);
  assert.deepEqual(near.map(x => [x.id, x.match, x.explanation]), [['md', 'approximate', '+2 px'], ['sm', 'approximate', '-4 px']]);
  assert.equal(certain(near), null);
});
test('color suggestions compare alpha', () => {
  const red = {r: 1, g: 0, b: 0, a: 1};
  const s = valueSuggestions.suggest({value: red}, [option('half', {...red, a: .5}), option('red', red)]);
  assert.deepEqual(s.map(x => x.id), ['red']);
});
test('bulk writes defer undo commit to the caller', async () => {
  const {row, n, msg, undo} = bindingFixture(true);
  assert.equal(await bind(row, n, msg, settings, () => {}, false), null);
  assert.equal(undo(), 0);
});

test('size is opt-in and stored settings migrate once', () => {
  assert.ok(!defaults.groups.includes('Size'));
  const old = {...defaults, groups: [...groups], schema: undefined};
  assert.deepEqual(migrate(old)?.groups, ['Color', 'Typography', 'Spacing', 'Radius', 'Stroke', 'Opacity']);
  assert.deepEqual(migrate({...defaults, groups: ['Color'], schema: 3})?.groups, ['Color', 'Stroke', 'Opacity']);
  const chosen = {...defaults, groups: [...groups], schema: 4};
  assert.equal(migrate(chosen), chosen);
  assert.equal(migrate(undefined), undefined);
});
test('ignored properties stay out of coverage', () => {
  const rows = ['Valid Semantic Token', 'Missing Token', 'Missing Token'].map(
      (status, i) => ({...property, status, key: String(i), editable: true, ignored: i === 2 ? 'property' : undefined} as Row));
  const s = coverage({layers: 1, unsupported: 0, rows});
  assert.equal(s.percentage, 50);
  assert.equal(s.ignored, 1);
  assert.equal(s.eligible, 2);
  assert.equal(s.actionable, 1);
});
test('undone bindings lose their bound label', () => {
  const r = (key: string, status: string) => ({key, status}) as unknown as Row;
  const done = settle(new Map(), new Map([['a', 'bg/surface'], ['b', 'space/sm']]),
      [r('a', 'Valid Semantic Token'), r('b', 'Valid Semantic Token')]);
  assert.deepEqual([...done], [['a', 'bg/surface'], ['b', 'space/sm']]);
  assert.deepEqual([...settle(done, new Map(), [r('a', 'Missing Token')])], [['b', 'space/sm']]);
});
test('notices pluralize properties and layers', () => {
  assert.deepEqual([plural(1, 'property'), plural(5, 'property'), plural(2, 'layer')], ['1 property', '5 properties', '2 layers']);
});
test('patches replace rows in place', () => {
  const r = (key: string) => ({key} as Row);
  assert.deepEqual(merge([r('a'), r('b'), r('c')], new Set(['b']), [r('b2'), r('b3')]).map(x => x.key),
      ['a', 'b2', 'b3', 'c']);
  assert.deepEqual(merge([r('a')], new Set(), [r('n')]).map(x => x.key), ['a', 'n']);
});
import {inspect} from '../src/plugin/scanner';
function withData(node: SceneNode, data: Record<string, string>) {
  return Object.assign(node, {getPluginData: (k: string) => data[k] ?? ''});
}
test('property and layer ignores come from plugin data', async () => {
  const page = {id: 'page', type: 'PAGE', name: 'P', parent: null};
  const group = withData(fixture({id: 'g', type: 'GROUP', parent: page}), {[IGNORE_KEY]: '{"layer":true}'});
  const inner = withData(fixture({id: 'inner', parent: group}), {});
  const own = withData(fixture({id: 'own', parent: page}), {[IGNORE_KEY]: '{"props":["paddingTop"]}'});
  const a = (await inspect(inner, settings)).rows;
  assert.ok(a.every(r => r.ignored === 'layer' && r.ignoreOwner === 'g'));
  assert.deepEqual(a[0].trail, ['g']);
  const b = (await inspect(own, settings)).rows;
  assert.deepEqual(b.filter(r => r.ignored).map(r => r.field), ['paddingTop']);
});

test('snap picks the single nearest token within a tight range', () => {
  const near = valueSuggestions.suggest({value: 15}, [option('md', 16), option('lg', 24)]);
  assert.equal(snapTarget(15, near)?.id, 'md');
  // 20 is within suggestion range of 24 (+4) but beyond 10 % for a snap.
  assert.equal(snapTarget(20, valueSuggestions.suggest({value: 20}, [option('lg', 24)])), null);
  // Equidistant tokens are ambiguous.
  assert.equal(snapTarget(14, valueSuggestions.suggest({value: 14}, [option('sm', 12), option('md', 16)])), null);
  // Exact matches are binds, not snaps.
  assert.equal(snapTarget(16, valueSuggestions.suggest({value: 16}, [option('md', 16)])), null);
});
test('color snap only for barely visible shifts', () => {
  const brand = {r: 13 / 255, g: 153 / 255, b: 1, a: 1};
  const off = {...brand, b: 254 / 255}, far = {...brand, g: 120 / 255};
  assert.equal(snapTarget(off, valueSuggestions.suggest({value: off}, [option('brand', brand)]))?.id, 'brand');
  assert.equal(snapTarget(far, valueSuggestions.suggest({value: far}, [option('brand', brand)])), null);
});

import {typoOf} from '../src/engine/property-detector';
import {bindTextStyle} from '../src/plugin/binding-service';
const font = (style = 'Regular', size = 16, extra: Record<string, unknown> = {}) => ({
  fontName: {family: 'Inter', style}, fontSize: size, lineHeight: {unit: 'PIXELS', value: 24},
  letterSpacing: {unit: 'PERCENT', value: 0}, textCase: 'ORIGINAL', textDecoration: 'NONE', ...extra
});
function textNode(segments: Record<string, unknown>[], extra: Record<string, unknown> = {}) {
  const page = {id: 'page', type: 'PAGE', name: 'P', parent: null};
  const chars = segments.reduce((n, s) => n + (s.end as number) - (s.start as number), 0);
  const n = {
    type: 'TEXT', id: 't', name: 'Label', visible: true, parent: page, characters: 'x'.repeat(chars),
    hasMissingFont: false, fills: [], strokes: [], strokeWeight: 0,
    getStyledTextSegments: () => segments.map(s => ({...s})),
    getPluginData: () => '', ...extra
  };
  return n as unknown as SceneNode;
}
test('typography normalizes units and compares exactly', () => {
  const t = typoOf(font() as never);
  assert.equal(formatValue(t), 'Inter Regular · 16/24');
  assert.ok(equalValue(t, typoOf(font() as never)));
  assert.ok(!equalValue(t, typoOf(font('Regular', 16, {textCase: 'UPPER'}) as never)));
});
test('text ranges group by style or raw appearance', () => {
  const n = textNode([
    {start: 0, end: 5, textStyleId: 'S:body', ...font()},
    {start: 5, end: 9, textStyleId: '', ...font('Bold')},
    {start: 9, end: 12, textStyleId: 'S:body', ...font()},
    {start: 12, end: 14, textStyleId: '', ...font('Bold')}
  ]);
  const props = detect(n, settings).props.filter(p => p.group === 'Typography');
  assert.deepEqual(props.map(p => [p.binding, p.ranges, p.index]), [
    ['S:body', [[0, 5], [9, 12]], 0], [undefined, [[5, 9], [12, 14]], 1]
  ]);
});
test('typography statuses: style, variables, raw and missing style', async () => {
  Object.assign(globalThis, {figma: {getStyleByIdAsync: async (id: string) => id === 'S:ok' ? {type: 'TEXT', name: 'Body'} : null}});
  const status = async (seg: Record<string, unknown>) =>
      (await inspect(textNode([{start: 0, end: 3, ...font(), ...seg}]), settings)).rows.find(r => r.group === 'Typography')!;
  assert.equal((await status({textStyleId: 'S:ok'})).status, 'Valid Semantic Token');
  assert.equal((await status({textStyleId: 'S:gone'})).status, 'Unverified');
  assert.equal((await status({textStyleId: '', boundVariables: {fontSize: {}, fontFamily: {}}})).status, 'Valid Semantic Token');
  assert.equal((await status({textStyleId: ''})).status, 'Missing Token');
});
test('typography never snaps and only suggests within the same font', () => {
  const t = typoOf(font() as never);
  const s = valueSuggestions.suggest({value: t}, [
    {...option('h', 0), value: typoOf(font('Regular', 17) as never)},
    {...option('b', 0), value: typoOf(font('Bold', 16) as never)}
  ]);
  assert.deepEqual(s.map(x => [x.id, x.match]), [['h', 'approximate']]);
  assert.equal(snapTarget(t, s), null);
});
test('text style applies to its ranges only, after confirmation when the look changes', async () => {
  const applied: [number, number, string][] = [];
  let undo = 0;
  const styles: Record<string, unknown> = {
    'S:same': {id: 'S:same', type: 'TEXT', ...font('Bold')},
    'S:big': {id: 'S:big', type: 'TEXT', ...font('Bold', 20)}
  };
  Object.assign(globalThis, {figma: {
    getStyleByIdAsync: async (id: string) => styles[id] ?? null, loadFontAsync: async () => {},
    commitUndo: () => undo++, currentPage: null
  }});
  const segs = [{start: 0, end: 4, textStyleId: 'S:body', ...font()}, {start: 4, end: 8, textStyleId: '', ...font('Bold')}];
  const n = textNode(segs, {
    setRangeTextStyleIdAsync: async (a: number, b: number, id: string) => { applied.push([a, b, id]); },
    getRangeTextStyleId: (a: number) => applied.find(x => x[0] === a)?.[2] ?? ''
  });
  Object.assign(globalThis.figma, {currentPage: (n as unknown as {parent: unknown}).parent});
  const p = detect(n, settings).props.find(x => x.group === 'Typography' && !x.binding)!;
  const row = {...p, key: 'k', node: 't', name: 'Label', path: '', status: 'Missing Token', editable: true} as Row;
  const msg = {type: 'apply' as const, key: 'k', expanded: false};
  const pending = await bindTextStyle(row, n, {...msg, id: 'S:big'}, settings, () => {});
  assert.equal(pending?.type, 'confirm');
  assert.equal(applied.length, 0);
  assert.equal(await bindTextStyle(row, n, {...msg, id: 'S:same'}, settings, () => {}), null);
  assert.deepEqual(applied, [[4, 8, 'S:same']]);
  assert.equal(undo, 1);
});

const stroke = {type: 'SOLID', color: {r: 0, g: 0, b: 0}, visible: true};
test('stroke width: uniform, per side, or skipped without a visible stroke', () => {
  const props = (v: Record<string, unknown>) => detect(fixture(v), settings).props.filter(p => p.group === 'Stroke');
  assert.deepEqual(props({strokes: [stroke], strokeWeight: 1}).map(p => [p.field, p.value, p.category]),
      [['strokeWeight', 1, 'Stroke Width']]);
  const sides = props({strokes: [stroke], strokeWeight: Symbol('mixed'), strokeTopWeight: 1, strokeRightWeight: 0,
    strokeBottomWeight: 2, strokeLeftWeight: 0});
  assert.deepEqual(sides.map(p => p.field), ['strokeTopWeight', 'strokeBottomWeight']);
  assert.equal(props({strokes: [{...stroke, visible: false}], strokeWeight: 1}).length, 0);
  // A binding reported on all four sides counts as bound.
  const bound = props({strokes: [stroke], strokeWeight: 1, boundVariables: Object.fromEntries(
      ['strokeTopWeight', 'strokeRightWeight', 'strokeBottomWeight', 'strokeLeftWeight'].map(f => [f, {id: 'w'}]))});
  assert.equal(bound[0].binding, 'w');
});
test('opacity is checked as a percentage only when it is a decision', () => {
  const op = (v: Record<string, unknown>) => detect(fixture(v), settings).props.filter(p => p.group === 'Opacity');
  assert.equal(op({opacity: 1}).length, 0);
  assert.deepEqual(op({opacity: 0.5}).map(p => [p.value, p.category]), [[50, 'Opacity']]);
  assert.equal(op({opacity: 1, boundVariables: {opacity: {id: 'o'}}})[0].binding, 'o');
  assert.equal(formatValue(50, '%'), '50%');
});
test('stroke and opacity scopes map to their categories', () => {
  const p = (category: 'Stroke Width'|'Opacity') => ({...property, category, group: category === 'Opacity' ? 'Opacity' as const : 'Stroke' as const});
  assert.equal(match(p('Stroke Width'), {...meta, name: 'border/thin', scopes: ['STROKE_FLOAT']}, settings).compatibility, 'compatible');
  assert.equal(match(p('Opacity'), {...meta, name: 'opacity/muted', scopes: ['OPACITY']}, settings).compatibility, 'compatible');
  assert.equal(match(p('Opacity'), {...meta, name: 'border/thin', scopes: ['STROKE_FLOAT']}, settings).compatibility, 'incompatible');
  const s = valueSuggestions.suggest({value: 48, category: 'Opacity'}, [option('muted', 50)]);
  assert.equal(s[0].explanation, '+2%');
});
test('opacity binds a percentage variable without a value-change prompt', async () => {
  const page = {id: 'page', type: 'PAGE', name: 'P', parent: null};
  const n = fixture({parent: page, opacity: 0.5, boundVariables: {}, layoutMode: 'NONE', resolvedVariableModes: {sem: 'm'}});
  const v = {id: 'muted', variableCollectionId: 'sem', valuesByMode: {m: 50}, resolvedType: 'FLOAT', name: 'opacity/muted',
    scopes: ['OPACITY'], resolveForConsumer: () => ({value: 50})} as unknown as Variable;
  let undo = 0;
  Object.assign(globalThis, {figma: {currentPage: page, commitUndo: () => undo++, variables: {
    getVariableByIdAsync: async () => v, getVariableCollectionByIdAsync: async (key: string) => ({key, defaultModeId: 'm'})}}});
  Object.assign(n, {setBoundVariable(field: string, x: Variable) { Object.assign(n, {boundVariables: {[field]: alias(x.id)}}); }});
  const p = detect(n, settings).props.find(x => x.field === 'opacity')!;
  const row = {...p, key: 'o', node: n.id, name: 'N', path: '', status: 'Missing Token', editable: true} as Row;
  assert.equal(await bind(row, n, {type: 'apply', key: 'o', id: 'muted', expanded: false}, settings, () => {}), null);
  assert.equal(n.boundVariables?.opacity?.id, 'muted');
  assert.equal(undo, 1);
});

import {buildReport, toCsv, toMarkdown, type PagedRow} from '../src/shared/report';
function reportRows(): PagedRow[] {
  const r = (key: string, node: string, status: string, extra: Partial<PagedRow> = {}) =>
      ({...property, key, node, name: 'L' + node, path: 'Top', status, editable: true, trail: ['top'], page: 'Home', ...extra} as PagedRow);
  return [
    r('1', 'a', 'Valid Semantic Token'),
    r('2', 'a', 'Missing Token', {value: 15}),
    r('3', 'b', 'Missing Token', {value: 15}),
    r('4', 'b', 'Primitive Token', {variable: 'space/16'}),
    r('5', 'c', 'Missing Token', {value: 15, ignored: 'property'}),
    r('6', 'x', 'Valid Semantic Token', {trail: [], name: 'Other', page: 'Settings'})
  ];
}
test('report aggregates coverage, frames, raw values and primitives', () => {
  const rep = buildReport({
    file: 'DS', scope: 'file', pages: 2, layers: 4, unsupported: 0, rows: reportRows(),
    frames: new Map([['top', 'Feed']]), date: new Date('2026-12-13T00:00:00Z'),
    suggestions: new Map([['Spacing|15 px', [{id: 'md', name: 'space/md', collection: 'S', value: 16, match: 'approximate', explanation: '+1 px'}]]])
  });
  assert.deepEqual([rep.total.valid, rep.total.eligible, rep.total.ignored], [2, 5, 1]);
  assert.equal(Math.round(rep.total.percentage!), 40);
  assert.deepEqual(rep.frames.map(f => [f.page, f.frame, Math.round(f.percentage!)]), [['Home', 'Feed', 25], ['Settings', 'Other', 100]]);
  assert.deepEqual(rep.raw.map(v => [v.value, v.count, v.layers, v.suggestion?.name]), [['15 px', 2, 2, 'space/md']]);
  assert.deepEqual(rep.primitives, [{variable: 'space/16', count: 1}]);
  const md = toMarkdown(rep);
  assert.ok(md.includes('**Coverage 40%**') && md.includes('15 px (Spacing) ×2: nearest space/md (+1 px)'));
});
test('csv quotes commas and neutralizes formulas in names', () => {
  const rows = reportRows().slice(0, 1).map(r => ({...r, name: '=HYPERLINK("x")', path: 'A, B'}));
  const csv = toCsv(buildReport({file: 'F', scope: 'page', pages: 1, layers: 1, unsupported: 0, rows, frames: new Map()}));
  const line = csv.split('\n')[1];
  assert.ok(line.includes('"\'=HYPERLINK(""x"")"') && line.includes('"A, B"'));
});
