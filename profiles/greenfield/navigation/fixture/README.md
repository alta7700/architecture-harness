# Synthetic React navigation fixture

This npm workspace serves a two-page staff desk on loopback. The approved route vocabulary, accessible names, public statuses, host entry and artifact path are in the [example contract](../contract.json).

From this directory, install, build and run the browser checks with Node 24.

```sh
npm ci
npm run build
npx playwright install chromium
npm test
```

On an empty Linux worker, install the browser and its system libraries with `npx playwright install --with-deps chromium`. The workspace lock pins the router, browser driver and build tools. A warm npm cache also supports `npm ci --offline`.

To run the application against its own built output, use synthetic credentials.

```sh
PORT=4173 ADMIN_BUILD_DIR=apps/admin/dist \
HARNESS_NAV_USER=fixture-staff HARNESS_NAV_PASSWORD=fixture-password \
npm run --silent fixture
```

Open `http://127.0.0.1:4173/desk/returns`. Signing in and reloading both keep the original page. `/sentinel` contains a document link to the router index. Opening it makes Loans the default and one Back returns to the sentinel. Set `PORT=0` for an ephemeral port. The host writes one JSON record with its port when ready.

The host owns the sign-in form and validates both fields. The browser receives a session cookie scoped to `/desk`. The test-only authenticated endpoint `/desk/session-note` supplies staff text. Set `HARNESS_NAV_DOM_MARKER` or `HARNESS_NAV_ERROR_MARKER` to seed a private note or browser error for output-redaction checks. The values stay out of the Vite artifact.

## Client-rendered session guard

The 0.4.1 qualification uses `guarded/routes.tsx` as the route module in a fresh copy. The host serves the built React shell on a cold deep link. React checks the server session, renders the sign-in form and submits it to the same URL. The server validates the credentials and issues its session cookie. After sign-in React renders the literal route tree, including a JSX notice and a page fragment containing an inline list. The qualification configures the unknown document and missing JavaScript asset to return separate `404 text/plain` responses.

The browser controls compile a second copy with only the sign-in heading changed. The two logged-out observations must detect the mismatch while the authenticated route inventory stays valid. Other controls exercise a different status, a media-type mismatch, a lost response and HTML heading mismatches. Run the existing packaged navigation suite from the kit root after building the fixture.

## Failure controls

Set `NAV_FIXTURE_FAULTS` to a comma-separated selection and start a fresh host with the same build.

| Switch | Observable outcome |
| --- | --- |
| `missing-fallback` | Signed-in direct entry or reload at Returns gets the unknown-page 404. |
| `asset-html` | The absent JS asset returns the HTML shell with status 200. |
| `wrong-unknown` | The unknown page returns the HTML shell with status 200. |
| `drop-returns` | The server drops document requests for Returns. Loans remains reachable. |
| `forget-deep-link` | Signing in from Returns redirects through the index to Loans. |
| `browser-error` | The sign-in page raises the configured synthetic error in the browser. |

For a source-level control, copy the fixture manifests and source into a disposable directory and apply one change from the original directory. For example, with `fixture_copy` set to that copy's path:

```sh
node scripts/source-control.mjs wrong-link "$fixture_copy"
(cd "$fixture_copy" && npm ci && npm run build)
```

| Control | Change in the compiled application |
| --- | --- |
| `missing-page`, `duplicate-page`, `extra-page` | Omit Returns, declare Loans twice or add an unbound desk. |
| `wrong-link` | The link named Returns points to Loans. |
| `unused-second-router` | A dormant function has the expected basename, while the mounted router uses another. |
| `dynamic-page` | One path comes from the current browser address. |
| `index-push`, `replace-link` | The index pushes a history entry or Returns replaces one. |
| `duplicate-landmark`, `extra-active` | Returns has two matching headings or navigation has an additional active link. |

The browser tests cover each cold visit, sign-in, authenticated reload, the exact served HTML, menu history in both directions, the index history, and the two distinct 404 outcomes. They exercise a mixed host failure and build a wrong-link variant to check its behavior with Chromium.
