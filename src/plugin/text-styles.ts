import {typoOf} from '../engine/property-detector';
import type {Candidate} from '../shared/model';

/**
 * Text styles a layer can use. Figma's plugin API cannot list a library's
 * styles, so library styles join the pool once they are used on this page.
 */
export async function textStyles(): Promise<TextStyle[]> {
  const found = new Map<string, TextStyle>();
  for (const s of await figma.getLocalTextStylesAsync()) found.set(s.id, s);
  const ids = new Set<string>();
  const texts = figma.currentPage.findAllWithCriteria({types: ['TEXT']});
  for (const t of texts.slice(0, 5000)) {
    if (typeof t.textStyleId === 'string') {
      if (t.textStyleId) ids.add(t.textStyleId);
    } else {
      try {
        for (const seg of t.getStyledTextSegments(['textStyleId'])) if (seg.textStyleId) ids.add(seg.textStyleId);
      } catch { /* Skip unreadable text. */
      }
    }
  }
  for (const id of ids) {
    if (found.has(id)) continue;
    try {
      const s = await figma.getStyleByIdAsync(id);
      if (s?.type === 'TEXT') found.set(id, s as TextStyle);
    } catch { /* Missing or inaccessible style. */
    }
  }
  return [...found.values()];
}

export function styleCandidates(styles: TextStyle[]): {candidates: Candidate[]; skipped: number} {
  return {
    candidates: styles.map(s => ({
      id: s.id, name: s.name, collection: s.remote ? 'Library styles in use' : 'Local styles',
      category: 'Typography', compatibility: 'compatible' as const, value: typoOf(s)
    })),
    skipped: 0
  };
}
