# Stage 4 · initial review observations

The coordinator checked two synthetic reports captured by the independent reviewer using the installed producer `137c226f110f1fe0cc33e4cb14d0c999fb560470`. The review session ended before a verdict. These observations reopened [task 4.3](../tasks.md). No overall review or replay result is inferred from that interrupted session.

In the Lending repository an unexercised branch accepts a local query variable. The initial statement updates Lending permissions with a bound reader. The other statement updates Catalog titles with a bound title. The checker retained only the initial statement in these cases.

| Case | Project tree | Observed result |
| --- | --- | --- |
| Assign the second template after the call inside a two-iteration loop | `d3a28ba796652a2288f08a8fe9aa1731d6deb97f` | Exit 0 on the full job including all 22 command trials |
| Assign the second template at module scope below the function definition | `61e5d106103cd38d2543c8c7fa89e831bf4eee19` | Exit 0 in the effects-only probe |

The [extractor](../../../../../profiles/python/postgres/source.py) at that revision compared source line numbers to decide whether a definition could affect the call. The second iteration sees the new value. The function also observes the module binding at invocation. A lexically later assignment can therefore change the effective statement. Closed alternatives require complete ownership checks. Unsupported changes to a binding must yield a named gap. Review the corrected installed [SQL controls](../../../../../profiles/python/controls/bindings.mjs) and results separately.
