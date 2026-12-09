## Context

The maintainer authorized a narrow compatibility repair. The compiler emits config and files. Dependency-cruiser emits config, stdout and stderr. Treating every missing stdout as a compiler report hides lost diagnostics. Inserting a synthetic stdout confuses the formats.

## Goals / Non-Goals

Preserve the complete comparison and pre-existing host normalization on a clone. Keep the existing single-workspace object and React release unchanged. No policy exceptions or consumer-specific data.

## Decisions

Recognize only the two exact key sets in a workspace array. Check config and compiler paths with safePath. Allow compiler lists only in the Astro profile. Parse actual dependency diagnostics, keep stderr and normalize only the existing OS field. Retain the database placeholder. Reject malformed or ambiguous entries with an indexed error. Keep reportIdentity unchanged. Release both Astro archives as 0.2.1 using one version source, a separate producer commit and a subsequent release pin.

## Risks / Trade-offs

Strict shape checks require a conscious update when an analyzer adds fields. A generic skip would silently accept incomplete evidence. Exercise self-consistently rehashed adverse receipts against fresh comparison to avoid testing only the outer digest.

## Migration Plan

Reproduce on the installed 0.2.0 driver. Exercise the clean 0.2.1 installation on isolated synthetic histories through native archive and replay. Existing pins remain reproducible. Consumer adoption is a separate decision.
