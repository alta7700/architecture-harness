from dataclasses import dataclass
from enum import StrEnum


class Refusal(StrEnum):
    INELIGIBLE = "ineligible"
    MISSING = "missing"
    UNAVAILABLE = "unavailable"
    KEY_CONFLICT = "key_conflict"


@dataclass(frozen=True)
class Facts:
    eligible: bool
    exists: bool
    on_loan: bool


def decide(facts: Facts) -> Refusal | None:
    if not facts.eligible:
        return Refusal.INELIGIBLE
    if not facts.exists:
        return Refusal.MISSING
    if facts.on_loan:
        return Refusal.UNAVAILABLE
    return None
