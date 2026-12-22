# TokenLint

**Keep your design system consistent.**  
Audit, validate, and bind design tokens directly in Figma.

TokenLint checks colors, typography, Auto Layout spacing, corner radii, stroke widths and layer opacity. Size checks are optional in Settings. Use it to find a raw value, see which layer uses it, and bind a semantic variable from your design system.

## Install in Figma Desktop

With Git and Node.js 24 LTS installed, build the plugin once:

```sh
git clone https://github.com/ozgurdayanir/tokenlint.git
cd tokenlint
npm ci
npm run build
```

Open a Figma Design file in the desktop app. Choose **Plugins → Development → Import plugin from manifest…** and select `manifest.json` from the cloned folder. Launch **Plugins → Development → TokenLint**.

## Run your first audit

1. **Choose your collections.** Mark collections containing tokens you apply to layers as **Semantic**. Mark collections containing base values as **Primitive**. Leave the rest as **Other**, then click **Finish setup**. You can change these choices in **Settings**.
2. **Select a frame.** In **Selection** mode TokenLint checks whatever you select and keeps the results up to date as you edit. Selecting a layer inside the checked frame focuses the list on it. To audit everything, switch to **Page** and click **Check page**.
3. **Find a property.** Filter the results by category or status, or group them **By value** to see how often a raw value repeats. Click a row to select and zoom to its layer. If a value is intentional, such as an illustration color, click **Ignore** on the property, **Ignore all** on a value group or **Ignore layer** on a layer. Ignores are saved in the file for everyone and can be restored from the **Ignored** filter.
4. **Bind a token.** When a semantic token has exactly the same value, the row shows it: click **Bind**. **Bind all** binds every unambiguous exact match at once; values stay the same and one Undo reverts the batch. Values a pixel or two off a token show **Snap N** in the **By value** view: review the before → after preview, then confirm. **Select N** selects every layer using a value on the canvas. For anything else, click **Choose token…**, pick a token (↑ ↓ ↵ work too) and review its value in the layer’s current mode. If this changes the design value, TokenLint asks you to confirm.

For example, if a frame has **16 px** of raw top padding, binding a spacing token that resolves to **16 px** keeps the padding as it is. Choosing a **24 px** token shows the change before you confirm.

## Report

Switch to **Report** to summarize **This page** or the **Whole file** without changing anything. A report shows coverage by category, the frames with the lowest coverage, the raw values that repeat most (with the nearest token, or "No token nearby", which often means the system is missing one) and primitives bound directly. **Copy summary** copies Markdown for a channel or doc; **Download CSV** exports every checked property.

## Typography

Text counts as tokenized when it uses a text style, or when its font family and size are bound to variables. Text with mixed typography is checked part by part, and applying a style changes only that part.

TokenLint suggests local text styles and library text styles already used on the current page: Figma does not let plugins list a library's text styles. To make a library style available, use it once on the page.

## If a token is missing from the picker

Check that its collection is marked **Semantic**. If your variables use broad Figma scopes, open **Settings → Semantic path mappings** and map a path such as `layout/gap` to **Spacing**. This makes a token like `layout/gap/small` eligible for padding. Primitive collections stay out of the picker.

## Development

Run `npm run dev` to rebuild on edits, then reopen TokenLint in Figma to try the changes. Run `npm run typecheck` and `npm test` to check the project. The test command reports when it uses the offline Node runner. Use `npm run test:vitest` to require Vitest.

See the [Figma Desktop QA checklist](QA.md) for manual verification.
