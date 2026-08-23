// Display formatting for money. The server keeps kobo as the single source of
// truth (money-and-billing.md rule 1); this only renders it as Naira for the
// user, never for any decision.
export function formatNairaFromKobo(amountMinor: number): string {
  const naira = amountMinor / 100;
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(naira);
}

// Converts kobo to Naira (major units) at the provider boundary. Flutterwave's
// API takes major units, so this is the one place kobo leaves the system —
// never in the database, config, or any internal payload (money-and-billing.md
// rule 1). The conversion is integer-exact: prices are whole Naira by
// construction, and a price that isn't fails loudly instead of rounding a
// customer's charge up or down.
export function koboToNaira(amountMinor: number): number {
  if (amountMinor % 100 !== 0) {
    throw new Error(`Price must be a whole number of Naira: ${amountMinor} kobo`);
  }
  return amountMinor / 100;
}
