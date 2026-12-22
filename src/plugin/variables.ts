import {match, semantic} from '../engine/compatibility';
import {resolve} from '../engine/resolver';
import type {Candidate, Collection, Property, Settings} from '../shared/model';
export const lookup = (id: string) => figma.variables.getVariableByIdAsync(id);
export async function defaultMode(id: string) {
  return (await figma.variables.getVariableCollectionByIdAsync(id))?.defaultModeId;
}
export async function within<T>(operation: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Error(message)), ms);
    })]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
export async function localCollections(): Promise<Collection[]> {
  return (await figma.variables.getLocalVariableCollectionsAsync()).map(c => ({key:c.key, name:c.name}));
}
export async function discoverLibraries(local: Collection[]) {
  const collections = [...local];
  let warning = '';
  try {
    const libraries = await within(figma.teamLibrary.getAvailableLibraryVariableCollectionsAsync(),
        8000, 'Library discovery timed out.');
    for (const c of libraries) {
      if (!collections.some(x => x.key === c.key))
        collections.push({key: c.key, name: c.name, library: c.libraryName});
    }
  } catch {
    warning = 'Team libraries are unavailable. Local collections are ready.';
  }
  return {collections, warning};
}
export async function metadata(v: Variable) {
  const c = await figma.variables.getVariableCollectionByIdAsync(v.variableCollectionId);
  return c ? {name: v.name, collection: c.key, type: v.resolvedType, scopes: v.scopes} : null;
}
type Kind = 'COLOR'|'FLOAT';
export type PoolEntry = {variable: Variable; meta: NonNullable<Awaited<ReturnType<typeof metadata>>>; label: string; modes: {modeId: string; name: string}[]; defaultMode: string};
export type Pool = {entries: PoolEntry[]; skipped: number};

/** Loads every semantic variable of one data type once, local and library. */
export async function pool(type: Kind, s: Settings, collections: Collection[]): Promise<Pool> {
  const entries: PoolEntry[] = [];
  const seen = new Set<string>();
  const byId = new Map<string, VariableCollection|null>();
  let skipped = 0;
  async function add(v: Variable) {
    if (seen.has(v.id) || v.resolvedType !== type) return;
    seen.add(v.id);
    if (!byId.has(v.variableCollectionId))
      byId.set(v.variableCollectionId,
          await figma.variables.getVariableCollectionByIdAsync(v.variableCollectionId));
    const collection = byId.get(v.variableCollectionId);
    if (!collection?.key || !semantic(s.roles[collection.key])) return;
    const c = collections.find(x => x.key === collection.key);
    entries.push({
      variable: v,
      meta: {name: v.name, collection: collection.key, type: v.resolvedType, scopes: v.scopes},
      label: c ? (c.library ? c.library + ' / ' : '') + c.name : collection.key,
      modes: collection.modes ?? [],
      defaultMode: collection.defaultModeId
    });
  }
  for (const v of await figma.variables.getLocalVariablesAsync(type)) {
    try {
      await add(v);
    } catch {
      skipped++;
    }
  }
  for (const c of collections.filter(c => c.library && semantic(s.roles[c.key]))) {
    try {
      const list = await figma.teamLibrary.getVariablesInLibraryCollectionAsync(c.key);
      for (const item of list.filter(i => i.resolvedType === type)) {
        try {
          await add(await figma.variables.importVariableByKeyAsync(item.key));
        } catch {
          skipped++;
        }
      }
    } catch {
      skipped++;
    }
  }
  return {entries, skipped};
}

/** Resolved values depend only on the consumer's modes, so cache by mode signature. */
export type ValueCache = Map<string, Candidate['value']|null>;
export async function candidatesFor(
    n: SceneNode, p: Property, s: Settings, source: Pool, cache: ValueCache = new Map()) {
  const items: Candidate[] = [];
  let skipped = source.skipped;
  let signature = '';
  try {
    signature = JSON.stringify(n.resolvedVariableModes ?? {});
  } catch { /* Fall back to an uncached resolution. */
  }
  for (const e of source.entries) {
    const key = signature && e.variable.id + '|' + signature;
    let value: Candidate['value']|null|undefined = key ? cache.get(key) : undefined;
    if (value === undefined) {
      try {
        value = await resolve(e.variable, n, lookup, defaultMode);
      } catch {
        value = null;
      }
      if (key) cache.set(key, value);
    }
    if (value === null) {
      skipped++;
      continue;
    }
    const modeId = n.resolvedVariableModes?.[e.variable.variableCollectionId] ?? e.defaultMode;
    const mode = e.modes.length > 1 ? e.modes.find(m => m.modeId === modeId)?.name : undefined;
    items.push({
      id: e.variable.id,
      name: e.variable.name,
      collection: e.label,
      value,
      ...(mode ? {mode} : {}),
      ...match(p, e.meta, s)
    });
  }
  return {candidates: items, skipped};
}

export async function candidates(
    n: SceneNode, p: Property, s: Settings, collections: Collection[]) {
  return candidatesFor(n, p, s, await pool(p.group === 'Color' ? 'COLOR' : 'FLOAT', s, collections));
}
