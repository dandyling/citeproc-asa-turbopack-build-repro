# Turbopack prod minifier breaks citeproc `page_mangler` (ASA)

Minimal reproduction for a Next.js 16 / Turbopack prod-minifier bug that
causes [`citeproc-js`](https://www.npmjs.com/package/citeproc) to throw when
loading the **american-sociological-association** style with a CSL JSON entry
that has a `page` field:

```
TypeError: Cannot read properties of null (reading '2')
    at f.Engine.Fun.y [as page_mangler]
    at f.Engine.processNumber
    at f.getCite
    at f.getSortKeys
    at f.Registry.setsortkeys
    at f.Engine.updateItems
    at o.a [as format]
```

ASA is affected because it sets `page-range-format="chicago"`, which routes
through citeproc's `PageRangeMangler` — the same code path that
[chicago-author-date](https://github.com/dandyling/citeproc-chicago-author-date-turbopack-build-repro)
exercises.

## Steps to reproduce

1. `npm install`
2. `npm run dev` → bibliography renders.
3. `npm run build && npm run start` → throws the `TypeError` above.
4. Set `experimental.turbopackMinify: false` in `next.config.ts`, rebuild and
   restart → bibliography renders again.

`node test.cjs` runs all three checks end-to-end with puppeteer.

## Versions

- `next` 16.1.7
- `react` 19.2.3
- `@citation-js/core` 0.7.14
- `@citation-js/plugin-csl` 0.7.14
- `citeproc` 2.4.63
- Node 20+

## What the page does

`app/page.tsx` is a single client component. On mount it:

1. Fetches `public/american-sociological-association.csl` (the official CSL
   XML, copied verbatim from
   [citation-style-language/styles](https://github.com/citation-style-language/styles)).
2. Registers it with
   `plugins.config.get('@csl').templates.add('american-sociological-association', xml)`
   — the documented `@citation-js/plugin-csl` extension point.
3. Builds a `Cite` from one CSL JSON entry that has a `page: '45-67'` field.
4. Calls `cite.format('bibliography', { template: 'american-sociological-association', ... })`.

Expected: the bibliography HTML for that one entry. Actual in prod: the
`TypeError` above.
