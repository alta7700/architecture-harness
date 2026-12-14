# Guarded React route inventory and plain-text unknown pages

## Context

The opt-in check follows a real HTML entry and DOM root to one BrowserRouter. The 0.4.0 walker requires exactly one return expression in every component and restricts a named route's element to a JSX element or self-closing tag. The browser already checks the unknown document's actual status and media type, then always looks for a heading. A server may legitimately send a small text error for that address.

## Decisions

### Bind the unknown document to its actual representation

Keep the existing version 1 HTML form, including its validated status and required nonempty heading. Add the precise alternative `{path, status: 404, type: "text/plain"}`. Reject a heading on the text form and an omitted heading on the HTML form during policy resolution. Apply the same existing path, distinctness and policy digest rules. The text form checks the browser's main-document response, exact bound same-origin address, status and normalized media type (parameters such as charset are allowed). A text body supplies no proof of identity and need not be read, recorded or matched. HTML still requires exactly one visible bound heading. Keep page, login, build-identity and missing-asset probes independent.

### Follow the reachable tree through the guard

Resolve the actual React root and router symbols as today. For a component in its render path, additionally admit top-level `if (condition) return <presentation/>` exits, including an equivalent braced return, followed by one unconditional terminal render. Follow render expressions in each reachable exit separately. Accept one finite routing inventory in the terminal branch and presentation-only early exits. Nested callbacks, effects and event handlers have their own return scopes. An unconditional early exit cannot lend evidence from code after it. An alternative routing tree, a conditional declaration or an expression whose effect on the inventory cannot be resolved makes coverage incomplete. Retain any independently proved contradiction. The compiler establishes the shape of the branches. Cold browser trials establish that an unauthenticated visit reaches sign-in and that a valid session reaches each page.

### Separate presentation expressions from route declarations

Support shorthand JSX fragments at literal page elements. Walk their children, including resolved local components. Follow immutable local JSX aliases used by the shell or page, with cycle detection. Allow ordinary conditional presentation (`&&`, ternaries) and inline array mapping of presentation such as rows, labels and form elements, including the returned JSX of a block-bodied callback. Treat only proven presentation as neutral. A route or link generated in a variable-length or conditional branch cannot establish a fixed route or link inventory. Keep unresolved rendering expressions and lazy components incomplete. A whole-file text scan would count unused routes. Skipping entire fragments or callbacks would hide a reachable routing declaration.

Use a neutral combined example with a session guard, reused JSX notice, fragment with a heading and local child, and an inline list. For this combined fixture the test host serves the built React entry on a cold deep link. The mounted component itself renders the early sign-in form. The fixture establishes its synthetic session through that form and the same component reaches its terminal route at the original address. Change only the early branch's heading in a negative control and require the signed-out observation to fail despite an unchanged host and valid route inventory. Retain the previous server-rendered login fixture as a separate compatibility case. Each isolated construct also has its own compiler regression so a passing combined fixture can be diagnosed.

### Ship and qualify the package pair and kit

Publish a candidate manifest for 0.4.1 and make installation from an accepted 0.4.0 pin and from the candidate 0.4.1 pin work independently. Keep the 0.4.0 producer, archive hashes and generated workflow available for historical replay. Check reconstruction with `install-project`, including the two archive hashes, target shrinkwrap and toolchain fingerprints. The fresh workflow must pin the precise candidate kit containing the matching observer and join. Existing HTML settings remain valid under the candidate with the same contract digest. A project adopting a text contract gets a new effective setting and reviews its protected change.

## Verification and limits

Run the 0.4.0 neutral reproduction and the same controls on the candidate. Verify an extra and missing literal route, a wrong menu link, a clean-looking unused router with a wrong active mount, an alternative conditional inventory, a lazy page and a route constructed in a list. A proven mismatch yields 1, missing evidence yields 2, and unambiguous agreement yields 0. A known mismatch survives independent gaps.

For the text fixture, Chromium must complete the original 20 probes. Include wrong status, HTML returned to a text contract, text returned to an HTML contract, wrong or absent HTML heading, and missing response controls. Retain authenticated direct visits, reload, history, missing asset and transferred build checks. Run both a standalone React workspace and a mixed Astro project from fresh installations, locally and in CI. Use their real application workers and verify downloaded artifacts in independent joins. Public evidence contains synthetic identifiers and typed observations. The owning project separately verifies its own complex UI and decides adoption.

This patch covers the two declared unknown-document forms and one statically identifiable navigation tree. Arbitrary render factories and dynamic route registration would require a separate qualification.
