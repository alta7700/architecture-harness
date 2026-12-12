# Independent design review

| Item | Revision or result |
| --- | --- |
| Accepted Harness 0.3.2 kit | `7f213ea5f6cd823802b329f03e69e5b8cbbf7ab4` |
| Initial proposal | `da78c85268324d2d595da1e6b8d79f19946a3c05` |
| Design recommended for maintainer approval | `63d1929f0d65d2746e5e912630e26adbdbf49246` |

Both the transaction semantics reviewer and the acceptance reviewer independently reproduced the neutral example using PostgreSQL 18 and the installed 0.3.2 checker. The output matched the [committed report](evidence/observed-032.json), SHA-256 `8b63524ce83e5afd919a88015f18fef1e9cd20f05b6c1d76507e4aefa9294a8c`. With two real committed orders the comparison rejected B when B received number 2, and A when A received number 2. The reproduction isolates the return-value predicate; real command and CI qualification are implementation tasks.

The acceptance reviewer demonstrated that PostgreSQL can store and return a supplied historical timestamp despite a CURRENT_TIMESTAMP default, and accept a supplied number for a BY DEFAULT identity. The revised design binds the catalog declaration to the executed write and tracks the generated value up to the first committed observation. A demonstrated substitution is a violation even when the response matches storage.

The transaction reviewer identified two additional ways a trial could appear complete: a filtered observer query can hide an orphan, and starting or resuming one client first does not establish allocation order. The revised design requires a full row inventory and an independent coordinator witness at the bound SQL site for each allocation schedule. Reusing the same schedule twice leaves the coverage incomplete.

Both reviewers examined the corrected design, spec and tasks and recommended `63d1929` for approval. OpenSpec 2.2.0 strict validation passed for the change and all 13 active items. The maintainer's decision on this design is pending.
