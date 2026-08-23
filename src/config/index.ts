// src/config/index.ts
// R30: Plan limit values, batch ceiling, and per-book cost ceiling.
// Provisional values from PRD section 8.

export const CONFIG = {
  verification: {
    codeTtlMinutes: 15,
    maxAttempts: 5,
    resendCooldownSeconds: 60,
  },
  passwordReset: {
    codeTtlMinutes: 15,
    maxAttempts: 5,
    resendCooldownSeconds: 60,
  },
  limits: {
    free: {
      imagesPerMonth: 30,
      booksTotal: 3,
      perBookCap: 20,
    },
    pro: {
      imagesPerMonth: 150,
      perBookCap: 300,
    },
    // Technical batch ceiling
    batchCeiling: 50,
    // Per-file size ceiling for uploaded note images (R1 intake limit).
    maxFileSizeBytes: 10 * 1024 * 1024,
  },
  cost: {
    // Blended cost estimate across AI calls per image (in Naira)
    perImageEstimatedNaira: 20,
    // Per-book AI cost ceiling in minor units (kobo). Example: 3000 Naira = 300000 kobo
    perBookCeilingMinor: 300000, 
  },
  storage: {
    // Short-lived signed URLs handed to the client for object access
    // (uploads-and-storage.md rule 6, security.md rule 8).
    signedUrlTtlSeconds: 3600,
  },
  pricing: {
    proMonthlyMinor: 500000, // 5,000 NGN per month
    proYearlyMinor: 5000000, // 50,000 NGN per year (12 months for the price of 10)
    creditPackPriceMinor: 300000, // 3,000 NGN
    creditPackImages: 100,
  },
  payment: {
    flutterwave: {
      apiBaseUrl: 'https://api.flutterwave.com/v3',
      txPrefix: 'ntb_sub_',
      // The webhook handler verifies with FLW_VERIF_HASH before applying any
      // subscription change (money-and-billing.md rule 5). Nothing is granted
      // from the checkout route itself.
      checkoutRedirectPath: '/dashboard?status=processing',
    },
    // Per-user throttle for starting checkouts and cancelling subscriptions
    // (security.md rule 3 style).
    rateLimit: {
      checkoutPerUser: { limit: 5, windowMs: 60_000 },
      cancelPerUser: { limit: 5, windowMs: 60_000 },
      // Polled after a checkout redirect; must tolerate the confirming poll.
      confirmPerUser: { limit: 30, windowMs: 60_000 },
    },
  }
};
