# Independent design review

**Verdict.** Ready for maintainer approval at `3e3e0a597c8356024e556a2e62235c779532e6ad`. Codex `independent_review` found no design blocker.

I reproduced the 0.2.0 conversion failure with a synthetic backend and Astro report. The two exact entry shapes match the producers. Checking paths while preserving the ordered compiler list keeps bracketed routes valid and makes missing diagnostics visible. Cloning the input and retaining the existing normalization preserve the comparison boundary.

The proposed controls distinguish a valid but changed receipt with a recomputed digest (exit 1) from malformed evidence (exit 2). Qualification still needs a clean installation of both pinned archives, both storefront layouts through archive and relocated replay, and the backend with React as a regression control. Consumer adoption remains separate.

OpenSpec 2.2.0 passed `openspec validate repair-astro-receipts --strict --json`. This review covers the design only.
