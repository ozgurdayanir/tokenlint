# TokenLint 0.7.0 · Figma Desktop QA

Use a disposable design file. Keep all fixture documents, screenshots, real collection keys and customer data outside the repository.

| Check | Steps | Expected result |
| --- | --- | --- |
| Import and startup | Build, import manifest.json, open TokenLint | Themed 440 × 640 UI and collection onboarding |
| Role persistence | Create three arbitrarily named collections. Mark one Semantic, one Primitive, leave one Other. Close and reopen | Roles persist by key |
| Mapping | Give 16 px spacing, radius, size and font variables unrestricted scopes. Configure distinct path prefixes | Only spacing appears by default on padding. Broad variables need explicit expansion |
| Paint roles | Give text, background and border tokens identical RGBA; map each path | Text picker shows text candidates and strokes show border candidates |
| Library access | Enable a published library and configure it as semantic. Try another as primitive. Repeat offline | Accessible semantic variables resolve. Primitive picker entries stay absent. Local-only auditing works offline |
| Traversal | Scan an empty selection, then a nested Auto Layout frame, then the page | Empty selection is explained. Scanned layers and properties are distinct and deduplicated |
| Layout | Compare freeform, packed, distributed and wrapped frames. Include a HUG text layer and FILL child | Padding and gaps appear only where applicable. Managed sizes follow the setting |
| Corners | Use equal radii with different bindings, then independent radii | Four distinct targets preserve side-specific identities |
| Colors | Use multiple solid paints with opacity and blend mode, a gradient, linked style and mixed text fills | Bind one solid entry. Other entries, styles and unrelated paint fields survive |
| Effective modes | Create semantic aliases pointing into a second collection; set different inherited and explicit consumer modes | Preview follows that layer for both alias levels; identity remains the semantic variable |
| Statuses | Include raw, primitive, other, incompatible, unrestricted and valid bindings | All six states match the README. Unverified and unsupported observations do not lower coverage |
| Preserve value | Apply a semantic 16 px variable to 16 px padding | Binding verified, issue removed, totals refreshed, no value-change prompt |
| Change value | Apply 24 px to 16 px, dismiss, repeat and confirm | Before/after shown; only confirmation mutates the property. Figma Undo restores the prior binding/value |
| Stale target | Open picker, then edit the property, reorder paints, switch modes, lock, delete or move the layer before applying | Re-read blocks stale/ineligible edits or requests fresh confirmation. No false success |
| Layers | Include hidden ancestors, locked nodes and nested instances with preferences off/on | Excluded subtrees stay excluded. Locked rows have no write action. Instance overrides are intentional |
| Navigation | Locate an issue inside nested frames | Selection, zoom, breadcrumb and exact property agree |
| Scale | Scan a large page, cancel, change pages, rescan; filter and load more issues | Responsive progress. Cancelled or old-page results never replace the latest scan |
| UI states | Try no collections, no search hits, no compatible variables, no issues, no eligible properties, light/dark themes | Clear empty states, readable controls and no division errors |
| Exact suggestions | Scan raw values that equal exactly one semantic token, two tokens, and none | One match shows Bind; two show "2 exact matches" and open the picker; none shows Choose token… |
| Bulk binding | Bind all, then a value group's Bind N; edit one target before confirming | Values unchanged, changed targets skipped and reported, one ⌘Z reverts the whole batch |
| In-place update | Bind from the middle of a long list | List keeps scroll and filters; row shows Bound; coverage updates without a rescan |
| Picker keyboard | Open the picker, use ↑ ↓ ↵ and Esc | Selection moves and scrolls, Enter binds or asks to confirm, Esc returns |
| Resize | Drag the bottom-right corner, close and reopen | Window resizes within limits and keeps its size |
| Live selection | Select a frame, then a sibling, then a child of the first, then nothing | Sibling rechecks; child focuses the list without rechecking; empty selection keeps the last results |
| Live edits | With results open, change a padding, delete a child, paste a new layer inside the frame | Rows update within a second; deleted rows disappear; pasted layer appears. Edits outside the frame change nothing |
| Ignore | Ignore a property, a value group and a layer with children; close and reopen the file | Rows leave the issues and coverage, appear under Ignored, persist after reopening and for another user. Undo and Restore bring them back |
| Ignore in instances | Ignore a property on a layer inside an instance | Clear message to ignore the instance instead; nothing half-written |
| Size opt-in | Open with settings saved by 0.2.0 | Size is off once; re-enabling it in Settings persists |
| Select on canvas | In By value, click Select N on a group spread across frames | Exactly those layers are selected and zoomed to; the list does not refocus or recheck |
| Snap | Use 15 px paddings with a 16 px token, 14 px between 12 and 16 tokens, and #0D99FE next to #0D99FF | 15 and the color offer Snap with a preview; 14 offers no snap. Confirm changes only previewed values; one ⌘Z restores all |
| Stale snap | Open a snap preview, change one layer's value on the canvas, confirm | That layer is skipped and reported; the rest snap |
| Typography basics | Check styled text, unstyled text, text with family and size bound to variables, and text using a deleted library style | Valid, No style, Valid, Unverified |
| Mixed text | Style a paragraph, make one word bold without a style, apply a bold style to that part | Only the bold word changes; the paragraph keeps its style. One ⌘Z reverts |
| Style suggestions | Unstyled text identical to a local style; another identical to a library style used elsewhere on the page; one 1 px off | First two offer Apply; the third opens the picker and asks to confirm |
| Fonts | Apply a style whose font is not installed; check text with a missing font | Clear font message, nothing written |
| Settings migration | Open with 0.4.0 settings | Typography is on once; turning it off persists |
| Opacity scale | Create an opacity variable of 50, bind it in Figma to a layer, then check it; check a raw 50 % layer and Bind the suggested variable | First shows Valid at 50 %; the second binds without a value-change prompt and the layer stays at 50 %. If either shows 0.5 or asks to confirm, the percentage assumption is wrong |
| Stroke width | Check a 1 px uniform stroke, a frame with top 1 / bottom 2 strokes, and a hidden stroke | One Stroke width row; Stroke top and Stroke bottom rows; nothing for the hidden stroke. Binding a uniform stroke verifies |
| Opacity scope | Check layers at 100 % and at 40 % | Only the 40 % layer appears |
| Report scope | Create a page report, then a whole-file report in a file with several pages; switch back to Fix | Page counts match a Page check in Fix; the file report shows every page and its progress; Fix results are unchanged |
| Report content | Repeat a raw color that matches a token, a value 1 px off a token, and a value with no token | Exact token name; ≈ nearest token; No token nearby |
| Report cancel | Cancel a whole-file report midway | Report stops, previous report and Fix results stay |
| Export | Copy summary into a doc; download CSV and open it in a spreadsheet; name a layer =SUM(1) | Markdown renders as a table and lists; CSV opens with one row per property; the formula shows as text. If the download is blocked, the CSV is copied with a notice |
