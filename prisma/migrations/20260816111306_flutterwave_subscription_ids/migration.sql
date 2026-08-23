-- AlterEnum
ALTER TYPE "SubscriptionStatus" ADD VALUE 'PENDING';

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "providerPaymentMethodId" TEXT;
