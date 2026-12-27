# Reproduce the 0.4.0 observations

Use Node 24, npm, Git, tar and the Chromium build for the fixture's Playwright 1.63.0. Set `KIT` to a separate, clean Harness checkout at `523f0605ebceff3687616f3d73ab8a9ad335ce1d`. Set `CHECKER` to the fresh installation created by running `node profiles/greenfield/start/setup.mjs install-navigation "$CHECKER"` in that checkout. To install the fixture browser, run `npm ci` and `npx playwright install chromium` in its `profiles/greenfield/navigation/fixture` directory. Linux workers may need Playwright's `--with-deps` option.

From this evidence directory, run the commands below. The reproduction checks the release pins, extracts the original public fixture into a disposable directory and changes one input at a time. Chromium and the two-page host run locally.

```sh
actual=$(mktemp)
node reproduce.mjs "$KIT" "$CHECKER" > "$actual" && diff -u observed-0.4.0.json "$actual"
```

The two browser captures share the same built admin. The HTTP probe records the normalized media type and status, and the browser report records typed failures. In the compiler cases, `localNotice` renders a local JSX constant in the shell and `pageList` maps an array to paragraphs inside one page. Each case starts from the original source.
