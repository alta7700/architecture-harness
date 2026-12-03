# Receipt design D1

Synthetic baseline for the [worked review](receipt-review.md).

## Ownership

Loans owns each checkout receipt. Catalog owns titles and the lending eligibility decision.

## Checkout boundary

Loans requests the title and the lending decision through Catalog's public operation. Loans records the receipt and returns its ID and the title to the caller. A refusal by Catalog prevents checkout.
