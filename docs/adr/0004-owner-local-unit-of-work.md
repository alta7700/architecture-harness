# ADR 0004 · Owner-local Unit of Work

On 2026-12-03 the maintainer adopted the [UOW-01 catalog amendment](https://github.com/alta7700/architecture-harness/blob/025697f2266665ca973fee1c7b1c5274acc1c508/openspec/changes/deliver-greenfield-library-profile/uow-catalog.patch.json) and the [library's Storage intake binding](https://github.com/alta7700/architecture-harness/blob/7ceaccd9b125bba25657d2b6fc21232b47eb21f8/examples/library/.architecture/uow.json) at standalone revision `590e4bceeac701d08ac1227ff79cb0cbf56a5ea6`, following [independent review](https://github.com/alta7700/architecture-harness/blob/1f630d1ccc6c7b8b4deaba3d6921eaeae5585fba/openspec/changes/deliver-greenfield-library-profile/uow-onboarding-review.md).

Catalog revision 2 adds UOW-01. Storage protects the shelf capacity decision and copy insertion through the same local transaction. Its application port defines the scope and the adapter owns commit, rollback and release. A query can still use the owner's read adapter. A future amendment follows GOV-01 if the business outcome, command inventory or evidence requirement changes.

The decision binds the existing intake command. The greenfield runner and its toolchain require a separate immutable project adoption before transfer implementation.
