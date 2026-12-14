# React admin navigation

A project with a separately mounted React admin can adopt this rule on the TypeScript or mixed Astro profile. The driver resolves the actual workspace installation, the HTML module entry and its DOM container, then follows TypeScript symbols from React's root to the mounted router. A browser in the application job exercises the served build. Join rehashes the transferred admin directory and checks both reports against the Git event and adopted contract. A separate public Astro artifact keeps its own identity.

## Prepare a project candidate

1. From the pinned kit checkout, use Node 24 to run `node profiles/greenfield/start/setup.mjs install-navigation /tmp/checker-navigation` with a fresh destination. Adopt the driver, shrinkwrap, toolchain fingerprints and kit revision through the project's distribution review. The [release manifest](release.json) records both archive hashes.
2. Add `react-router-dom` to the React workspace's runtime dependencies and commit the npm lock. On projects whose ownership probe includes frontend code, classify the reviewed router dependency in its existing external-package inventory. Bind `greenfield.navigation` in the protected `.architecture/project.json` and add `react-admin-navigation` to `required["EVD-01"]`. The [example contract](contract.json) shows every field. The owner chooses the mount, public paths, accessible link names, distinct headings, document status and MIME type, and separate missing-page and missing-asset outcomes. Omit `session` for a public workspace.
3. Register the named target in the adopted `.architecture/nx-tasks.json` and Nx project definition. Its command must build the admin in the contract's generated output directory. Register frontend, HTML, lock, asset, host and shared inputs. For full checks and changes outside approved documentation the supervisor requires a fresh navigation build. It adds that target and its prerequisites to the normal affected selection if necessary. A successful build has a separate browser verdict.
4. Bind the real test host entry module in `host`. The supervisor launches it in a disposable application worker with `PORT`, `ADMIN_BUILD_DIR` and a synthetic session's `HARNESS_NAV_USER` and `HARNESS_NAV_PASSWORD`. The host serves the actual app, its login flow, a sentinel with a document link to the mount index, unknown pages and missing assets. A worker can supply its own synthetic credentials. Only the observer and the host receive them. The protocol expects same-origin literal URLs and an HTML form with the agreed accessible controls. Runtime-only values stay in the worker.
5. Generate the two-job project workflow and its independent join with `node profiles/greenfield/start/setup.mjs workflow-navigation`. Review the generated diff, contract and task settings under GOV-01. Run a candidate through the ordinary architecture check, application job and join. Pass the downloaded admin directory as the last positional argument to `astro/join.mjs`, after the optional site and mode (empty strings for a React-only feature). Existing project versions continue using their pinned kits.

The supported source shape is one HTML module entry, one React root mounted on a unique DOM ID, one BrowserRouter and declarative Routes with finite literal paths. Unsupported dynamic declarations and unverifiable builds report incomplete evidence. The browser checks the observed document, address, unique page heading, current navigation link, direct entry, reload, history and both failure outcomes. After an independent failure, subsequent usable probes still run. Join returns 1 for a proved violation and 2 for missing or inconsistent evidence, retaining independently observed violations in its report.

### Guarded pages and unknown documents

A mounted component can return a sign-in or loading screen before its terminal route tree. Its named pages can use fragments, local JSX constants and inline array mapping of presentation. The compiler checks the reachable tree and reports incomplete coverage when a conditional branch or list constructs routing declarations. The browser observes cold entry through the real sign-in form and checks the requested page after authentication. Both client-rendered and server-rendered sign-in forms are supported.

For an HTML unknown page, bind its path, status, `text/html` media type and visible heading as in the example. For a plain-text 404, use the following shape. The browser checks the main-document address, status and media type. Parameters such as `charset=utf-8` are allowed.

```json
{"path": "/desk/missing", "status": 404, "type": "text/plain"}
```

To reconstruct an accepted project, run `node profiles/greenfield/start/setup.mjs install-project NEW_DIRECTORY PROJECT_DIR ACCEPTED_SHA` from the kit checkout. Its manifest lookup supports the [historical 0.4.0 distribution](release-0.4.0.json) and the [current distribution](release.json). When proposing adoption, review the new runner, driver shrinkwrap, toolchain fingerprints and generated workflow together with the actual project contract.

## Repeat the neutral qualification

Install the [fixture](fixture/README.md) dependencies and build it with Node 24. With the fixture's Chromium installed, run `node --test profiles/greenfield/navigation/checks.test.mjs` from the kit. Use `HARNESS_CHECKER` for a packaged installation. The local source test uses the built driver and separately installed greenfield toolchain dependencies. Run `npm test` in the kit for the driver regression suite.
