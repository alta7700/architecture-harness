# Maintainer acceptance of the remote TypeScript baseline

On 2026-12-27 the maintainer accepted `56292053f29b0b2d07a6377fe7b64780b59e35e7` following [independent review](evidence/implementation-review.md) and [qualification](evidence/qualification.md). This closes the six requirements and sixteen scenarios approved in [design `24d4552`](evidence/approval.md).

The accepted 0.4.3 installation uses kit `89f7ba68827f23e7316791347d8fd962befd40e4` and producer `8b95d4e068ac73272737ed573022c292e1dc857b`. The three commits after the kit and through the accepted revision contain only guidance, evidence and task tracking. The installer reconstructs the pair from Git. Consumers keep the exact reviewed pins even after the development branch is retired.

The separate consumer operator obtained project approval and repeated the normal baseline with both clean installations and two independently prepared databases. All eight uncached application tasks, eight HTTP operations and twelve transaction outcomes passed. Application, architecture and join each returned 0. Mixing successful reports from different revisions failed. The complexity warning remains visible under the existing budget.

The maintainer authorized model synchronization, archive and integration into `main`. This decision covers the tested SSH execution and bounded analysis described in the [design](design.md). It grants no policy relaxation or deployment authority. The PostgreSQL delivery verifier remains separate work.
