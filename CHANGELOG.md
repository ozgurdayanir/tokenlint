# TokenLint changelog

## 0.8.0

- Added the TokenLint logo: a raw value (dashed ring) snapping onto a token (green dot) where the guides cross. Source in `assets/logo.svg`, 128 px plugin icon in `assets/icon-128.png`.
- Added a three-step tour: lint live, fix in one click, point it at your tokens. It opens before setup on first run and any time from the help button in the header.
- Raised the contrast of the Other… and Choose token… buttons and of the difference values in the token picker, set small labels to 10 px, and gave the tour's sample suggestion the same border as the real one.
- Fixed the panel after an undo: undone bindings are listed as issues again, and undoing a layer ignore restores its children.
- Issues without a close match now say "No token nearby" instead of leaving the suggestion empty.
- Fixed bound rows showing "Token" instead of the token name, and "propertys" in notices.

## 0.7.0

- Added Report mode for design system owners, next to Fix. It is read-only and never changes the Fix results.
- Reports cover this page or the whole file, with per-page progress and cancel.
- A report shows coverage overall and by category, the frames with the lowest coverage, the most repeated raw values with the nearest semantic token or "No token nearby", and primitives bound directly.
- Export a Markdown summary to the clipboard, or every checked property as CSV. CSV neutralizes spreadsheet formulas in layer and page names.

## 0.6.0

- Added Stroke width checks for layers with a visible stroke: one property for a uniform stroke, or one per side when sides differ. Variables scoped to stroke width match.
- Added Opacity checks for layers whose opacity is not 100 %. Values are shown and compared as percentages, like Figma's opacity variables. Variables scoped to opacity match.
- Both are on by default, and stored settings gain them once. Exact matches, bulk bind and snap work as for spacing.

## 0.5.0

- Added Typography checks, on by default. Text without a text style is flagged as No style; text whose font family and size are bound to variables counts as tokenized.
- Text with several typographies is checked per part. Applying a style changes only that part's characters, so a bold word in a styled paragraph keeps the paragraph's style.
- Suggests text styles whose font, size, line height, letter spacing, case and decoration match exactly; Apply and bulk Apply work like variable binding. Different styles ask for confirmation and are never snapped.
- Style suggestions use local styles plus library styles already used on the page, because Figma's plugin API cannot list a library's text styles.
- Stored settings gain Typography once.

## 0.4.0

- Added Select on canvas for value groups: one click selects every layer that uses the value, without refocusing or rechecking.
- Added Snap to nearest: values a few pixels or a barely visible shade off a single nearest token can be snapped in bulk. A preview lists every change first; only the previewed change is written and one Undo reverts the batch. Ties and larger gaps are never snapped.
- Value view lists fixable groups first. The summary counts near misses and links to them.

## 0.3.0

- Selection mode is live: TokenLint checks the canvas selection as it changes, with no Scan button. Page checks stay explicit.
- Canvas edits update the results in place, including created and deleted layers inside the checked scope.
- Selecting a layer inside the checked scope focuses the list on it instead of rescanning.
- Added Ignore for a property, a value group or a whole layer and its children. Ignores are stored in the file, shared with the team, excluded from coverage, reviewable under the Ignored filter and undoable.
- Size checks are now opt-in. Stored settings migrate once; category tabs follow the enabled checks.

## 0.2.0

- Added exact-match suggestions: open issues show the matching semantic token with a one-click Bind. Ambiguous or approximate matches open the picker instead.
- Added bulk binding for unambiguous exact matches, per value group or for the whole scan. Values never change, and one Undo reverts the batch.
- Binding now updates only the affected layer instead of rescanning, and keeps scroll position and filters.
- Redesigned the UI: status badges with severity, faceted category and status filters with counts, group by layer or by value, click a row to locate it, canvas selection highlighting, and a resizable window.
- Picker: suggested tokens first, value difference per option, resolved mode, and keyboard navigation (↑ ↓ ↵, Esc).
- Settings: segmented role controls grouped by source, library loading state, and advanced options collapsed.
- Errors no longer discard the current audit.

## 0.1.0

- Added recursive selection and page audits with cancellation, property filters and coverage.
- Added explicit semantic and primitive collection settings, team library discovery and configurable semantic path mappings.
- Added consumer-aware alias resolution, manual variable previews, conditional value-change confirmation, verified binding writes and layer navigation.
- Added local builds, automated audit and binding tests, and desktop QA instructions.

## Planned after desktop verification

0.2.0 exact matches, 0.3.0 context-aware suggestions, 0.4.0 safe bulk fixes, 0.5.0 audit exports, 1.0.0 production release.
