# Design

## Context

The [criteria](https://github.com/alta7700/architecture-harness/blob/572aec892ad329eeb92c58150f5d71ea2314b4ff/docs/research/criteria.md) supply the question, expected evidence and product timing for every assignment. The [ADR](https://github.com/alta7700/architecture-harness/blob/572aec892ad329eeb92c58150f5d71ea2314b4ff/docs/adr/0001-bootstrap-direction.md) records accepted direction. A later capability still deserves research when its priority for delivery is low.

## Goals / Non-Goals

Produce a reviewable answer or a specific evidence gap for every criterion. Constitution owns policy choices. Architecture owns interface and analyzer selection.

## Decisions

1. Assign an investigator to each ID. Keep the assignment and the identity of the independent reviewer in the findings. Group files for readability while preserving criterion-level authorship. A separate synthesis agent can trace every recommendation back to a verdict.
2. Record candidate, immutable revision, license and location, maintenance and maturity indicators, relevant source and tests, probe environment and command, observations, limitations and disposition. Use distinct labels for proposal, documentation, inspected implementation and reproduction. A failed setup or an unavailable implementation is itself a record with a reason.
3. Use a public fixture with known owners, a clean revision and five independent mutations. Keep the answer key with the evaluator. Separate tool failures, hits, misses and false alarms. A tool with narrow coverage may support a single criterion even where the full workflow fails.
4. Compare isolated runs with the same task, revision, instructions, agent conditions and constraints. Record elapsed time, cost or tokens where observable, and actual maintainer participation. Use ten minutes of owner time and a trial ceiling of 30% elapsed overhead, the upper endpoint in the agreed range. Missing measurements stay unknown.
5. The reviewer follows the pinned links and reruns material, feasible probes. Return a finding for correction when the evidence only supports a narrower claim. Preserve disagreements. The synthesis cites verdicts alongside recommendations to adopt an idea, integrate, defer or reject.

## Risks / Trade-offs

A narrow checker can pass a clean control while missing an ownership violation. Classify each detection as mechanical or semantic and require independent conformance review. Common agent credentials can invalidate a claimed approval guarantee. Record who controls the policy, evidence and exception. The maintainer reviews the brief before any Phase 2 scope becomes binding.
