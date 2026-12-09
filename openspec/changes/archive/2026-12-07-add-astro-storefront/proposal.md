# Proposal

## Why

A public catalog should show its first screen to a reader or crawler as soon as the HTML arrives. Today a project that uses Astro for that screen cannot adopt the greenfield profile without supplying an unrelated React entry, and the installed contract checker only knows how to regenerate one file of client types.

## What Changes

- Offer an opt-in Astro storefront for the supported Hono/OpenAPI stack. A landing page and a public catalog are uses of the same frontend. Qualify an Astro frontend both alone and alongside a separate React application.
- Generate a framework-independent Fetch SDK with Hey API from the actual backend registrations. Check the complete committed output, the real callers, and their behavior against a running API.
- Exercise a synthetic public catalog with prerendered HTML, an interactive filter, crawlable product pages and a real HTTP 404. Expose SEO and first-screen evidence from the production build.
- Carry the storefront into installed Harness verification and affected Nx application CI. Prove the existing library profile still works with its adopted generator and settings.

## Capabilities

### New Capabilities

- `astro-storefront` covers storefront adoption, rendering, generated HTTP access and affected CI for a public site.

### Modified Capabilities

- `greenfield-typescript-profile` extends public-contract verification to the actual callers of each adopted frontend and its configured generator.

## Impact

Changes will touch workspace discovery, protected project and contract bindings, the installed driver and toolchain, starter documentation and the Nx rehearsal. The new reference will use synthetic catalog data and a pinned Astro and Hey API toolchain. Approval covers these obligations for opt-in consumers. Each real project still adopts its own pins, public routes, rendering decisions and any hard budgets.
