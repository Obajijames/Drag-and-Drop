import type { Metadata } from "next";
import type { Book } from "@prisma/client";
import { cookies } from "next/headers";
import { verifySession } from "@/src/lib/session";
import { UserRepository } from "@/src/db/user-repository";
import { EmailVerificationRepository } from "@/src/db/email-verification-repository";
import { BookRepository } from "@/src/db/book-repository";
import { SubscriptionRepository } from "@/src/db/subscription-repository";
import { CONFIG } from "@/src/config";
import { SourceImageRepository } from "@/src/db/source-image-repository";
import DashboardShell from "./dashboard-shell";
import DashboardContent from "./dashboard-content";

export const metadata: Metadata = {
  title: "Dashboard",
  description:
    "Manage your digital books, uploads, and settings on NotesToBook.",
  robots: {
    index: false,
    follow: true,
  },
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ celebrated?: string; view?: string; book?: string }>;
}) {
  const session = await verifySession();
  const user = session?.userId
    ? await UserRepository.findById(session.userId)
    : null;
  const needsVerification = !!user && !user.emailVerified;
  // The pending code and its expiry live in EmailVerification; reading it also
  // drops an expired code so the table never holds stale rows (R26).
  const emailVerification = user
    ? await EmailVerificationRepository.findForUser(user.id)
    : null;
  const verifyEmailDismissed = user?.id
    ? (await cookies()).get(`verifyEmailDismissed_${user.id}`)?.value === "1"
    : false;
  const freeLimits = CONFIG.limits.free;
  const books: Book[] = user
    ? await BookRepository.findManyByUserId(user.id)
    : [];
  const booksCount = books.length;
  const imagesThisMonth = user
    ? await BookRepository.countImagesThisMonth(user.id)
    : 0;
  const bookImageCounts = user ? await SourceImageRepository.countByBook(user.id) : {};
  // Plan truth lives in the Subscription row, read fresh (money-and-billing.md
  // rule 10), never on User.plan or a cached flag. The billing interval of the
  // live plan is passed down so the upgrade modal can mark the current plan.
  const subscription = user ? await SubscriptionRepository.findByUser(user.id) : null;
  // A CANCELED subscription keeps granting benefits until its paid period ends,
  // so a cancelled user keeps PRO features until currentPeriodEnd (never locked
  // out of time already paid for). The header pill, however, reflects an active
  // (billing) subscription only: no active plan -> "Upgrade Plan".
  const hasLive =
    !!subscription &&
    (subscription.status === 'ACTIVE' || subscription.status === 'CANCELED') &&
    subscription.currentPeriodEnd > new Date();
  const isProActive =
    !!subscription &&
    subscription.status === 'ACTIVE' &&
    subscription.currentPeriodEnd > new Date();
  const currentBillingInterval = hasLive ? subscription.billingInterval : null;
  const planLimits = hasLive ? CONFIG.limits.pro : CONFIG.limits.free;
  const atBookLimit = !hasLive && booksCount >= freeLimits.booksTotal;
  const { celebrated } = await searchParams;

  return (
    <DashboardShell
      celebrated={celebrated}
      needsVerification={needsVerification}
      verifyEmailDismissed={verifyEmailDismissed}
      userEmail={user?.email ?? undefined}
      emailVerificationExpires={emailVerification?.row?.expires ?? null}
      userName={user?.name ?? undefined}
      books={books.map((book) => ({ id: book.id, title: book.title }))}
      imagesThisMonth={imagesThisMonth}
      bookImageCounts={bookImageCounts}
      limits={{
        imagesPerMonth: planLimits.imagesPerMonth,
        perBookCap: planLimits.perBookCap,
      }}
      batchCeiling={CONFIG.limits.batchCeiling}
      maxFileSizeBytes={CONFIG.limits.maxFileSizeBytes}
      proMonthlyMinor={CONFIG.pricing.proMonthlyMinor}
      proYearlyMinor={CONFIG.pricing.proYearlyMinor}
      isPro={isProActive}
      hasLiveBenefits={hasLive}
      currentBillingInterval={currentBillingInterval}
      currentPeriodEnd={hasLive ? subscription?.currentPeriodEnd ?? null : null}
      subscriptionStatus={subscription?.status ?? null}
    >
      <DashboardContent
        books={books}
        pricing={{
          proMonthlyMinor: CONFIG.pricing.proMonthlyMinor,
          proYearlyMinor: CONFIG.pricing.proYearlyMinor,
        }}
        homeViewProps={{
          booksCount,
          imagesThisMonth,
          bookImageCounts,
          freeLimits,
          planLimits: {
            imagesPerMonth: planLimits.imagesPerMonth,
            perBookCap: planLimits.perBookCap,
          },
          atBookLimit,
          userPlan: hasLive ? "PRO" : "FREE",
        }}
      />
    </DashboardShell>
  );
}
