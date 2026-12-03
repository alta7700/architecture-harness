# Replay the workshop from a clean checkout

Start a real project with the [first-run guide](../../profiles/greenfield/start/README.md). This rehearsal preserves an independent repair desk's Git history, including its initial brief, separate decisions, feature and two deliberately adverse branches. Replaying a decision verifies its history. Each new project needs its own decisions.

Use Node 24, Git, npm, Docker, the PostgreSQL client and OpenSpec 2.2.0. In a full Harness clone, start a fresh disposable PostgreSQL 18 database named `workshop_test`. Set `HARNESS_POSTGRES_URL` to its URL and run

```sh
export HARNESS_CHECKER="$(mktemp -d)/checker"
node profiles/greenfield/start/setup.mjs doctor
node profiles/greenfield/start/setup.mjs install "$HARNESS_CHECKER"
node examples/workshop-history/replay.mjs "$(mktemp -d)/replay"
```

The replay verifies the bundle digest, clones the independent history and migrates the database from the approved base. It runs the contract, build and application tests on the implementation. Each gate reads immutable project revisions. The output directory retains its checkout and a JSON report for each checkpoint, including the two blocking controls and the archive before and after model sync. The summary includes the normalized digest of each complete mechanical report for cross-host comparison. [Exact inputs](checkpoints.json)

Hosted replay also runs the real Chromium desk. To include it locally, give this run a separate browser cache before installation and keep both environment variables set for replay.

```sh
browser_tools=$(mktemp -d)
export PLAYWRIGHT_BROWSERS_PATH="$browser_tools/browsers"
export WORKSHOP_BROWSER_MODULE="$browser_tools/node_modules/playwright"
npm install --prefix "$browser_tools" --ignore-scripts --no-audit --no-fund playwright@1.63.0
"$browser_tools/node_modules/.bin/playwright" install chromium
```

## What the two independent runs establish

The [consumer PR receipts](hosted.json) link each actual GitHub Actions run to its exact event base, head, exit, head status and hashes. The private project hosted the PRs. The workshop bundle preserves their inputs and portable evidence here. Replay compares the entire normalized reports for these three revisions against those receipts.

A second operator used the entry guide on a different idea before receiving the workshop history. A festival takes short-film submissions in one business module. Its independently reviewed scaffold went from missing workspaces to successful discovery with no prefilled settings. [Cold-start observations and reproduction](cold-start/festival.md)

An independent operator reproduced all twelve workshop results, ran the desk in Chromium and replayed the native archive. [Observed results](cold-start/workshop-replay.md) · [Raw replay summary](cold-start/workshop-replay.json)
