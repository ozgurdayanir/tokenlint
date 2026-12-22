import type {Suggestion} from '../engine/suggestion-engine';
import type {Audit, Candidate, Collection, Row, Settings, Value} from './model';
import type {Report, ReportScope} from './report';
export type Scope = 'selection'|'page';
export type Command = {type: 'init'}|{type: 'cancel'}|{type: 'settings'; settings: Settings}|
    {type: 'scan'; scope: Scope}|
    // Selection scope follows the canvas selection and rescans on its own.
    {type: 'live'; scope: Scope}|
    {type: 'locate'; key: string}|{type: 'pick'; key: string}|
    {type: 'apply'; key: string; id: string; expanded: boolean; confirmation?: string}|
    // Bulk writes accept only unambiguous exact matches; anything else is skipped.
    // Snaps carry the before/after the user previewed; a different change is skipped.
    {type: 'applyMany'; items: {key: string; id: string; before?: Value; after?: Value}[]}|
    {type: 'select'; keys: string[]}|
    {type: 'ignore'; keys: string[]; scope: 'property'|'layer'; on: boolean}|
    {type: 'resize'; width: number; height: number}|
    // Read-only aggregate of the current page or every page; never changes the Fix results.
    {type: 'report'; scope: ReportScope};
export type Event = {type: 'collections'; collections: Collection[]; warning: string}|
    {type: 'located'}|
    {type: 'setup'; collections: Collection[]; settings: Settings; first: boolean; warning: string}|
    // `within`: every selected layer is inside the scanned layers (focus, no rescan).
    {type: 'selection'; count: number; nodes: string[]; origin: 'user'|'plugin'; within: boolean}|
    {type: 'scanning'; scope: Scope}|{type: 'progress'; layers: number; page?: string; step?: number; of?: number}|
    {type: 'report'; report: Report}|
    {type: 'audit'; audit: Audit; scope: Scope; notice: string}|
    // Rows with keys in `drop` are replaced by `rows`, in place.
    {type: 'patch'; drop: string[]; rows: Row[]; applied: string[]; notice: string}|
    {type: 'suggestions'; items: Record<string, Suggestion[]>; done: boolean}|
    {type: 'error'|'cancelled'|'reset'; message: string; report?: boolean}|
    {type: 'picker'; key: string; candidates: Candidate[]; skipped: number}|
    {type: 'confirm'; key: string; id: string; before: Value; after: Value; confirmation: string};
