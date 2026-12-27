# Qualify finite React routes behind a session screen

## Why

Harness 0.4.0 requires an HTML heading even when the project serves a plain-text 404 for an unknown admin address. Its compiler also loses literal routes when their component first returns a sign-in screen or a page element wraps its heading in a JSX fragment. An application can therefore satisfy the browser behavior while its real contract cannot be adopted.

The [neutral reproduction](evidence/README.md) isolates these cases against the published package and compares the HTTP and compiler observations.

## What Changes

- Allow an unknown page to declare a plain-text 404 with no heading. Preserve the existing HTML contract and its visible heading.
- Recognize a single mounted navigation tree behind a presentation-only early return. Support fragment page elements and ordinary presentation surrounding the finite routes, including local JSX values and lists.
- Qualify the compiler and browser independently, then verify the packaged candidate and the transferred admin build together in both supported layouts.

## Capabilities

### Modified Capabilities

- `greenfield-typescript-profile` extends the optional React admin route inventory.

## Impact

The proposed patch is Harness 0.4.1. Contract validation and compiler evidence are part of the driver. Browser observation and join run from the project-pinned kit. Consumers review adoption of the package pair, kit and their own settings. The implementation uses the existing TypeScript compiler and Chromium installation.
