-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "cancellationReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledBy" INTEGER,
ADD COLUMN     "couponCode" TEXT,
ADD COLUMN     "discount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "supportReply" TEXT,
ADD COLUMN     "supportRequest" TEXT;

-- AlterTable
ALTER TABLE "MeasurementProfile" ADD COLUMN     "modelVersion" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "refundAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "refundId" TEXT,
ADD COLUMN     "refundNext" TIMESTAMP(3),
ADD COLUMN     "refundState" TEXT,
ADD COLUMN     "refundedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "pushHandled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Coupon" (
    "code" TEXT NOT NULL,
    "percent" BOOLEAN NOT NULL,
    "value" INTEGER NOT NULL,
    "minimum" INTEGER NOT NULL,
    "cap" INTEGER NOT NULL,
    "starts" TIMESTAMP(3) NOT NULL,
    "ends" TIMESTAMP(3) NOT NULL,
    "active" BOOLEAN NOT NULL,
    "maxUses" INTEGER NOT NULL,
    "perUser" INTEGER NOT NULL,
    "services" TEXT[],

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "PushPreference" (
    "userId" INTEGER NOT NULL,
    "token" TEXT NOT NULL,
    "enabledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushPreference_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "GarmentCategory" (
    "key" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GarmentCategory_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "PushPreference_token_key" ON "PushPreference"("token");

-- CreateIndex
CREATE INDEX "Order_couponCode_customerId_idx" ON "Order"("couponCode", "customerId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_refundId_key" ON "Payment"("refundId");

-- CreateIndex
CREATE INDEX "Payment_refundState_refundNext_idx" ON "Payment"("refundState", "refundNext");

-- CreateIndex
CREATE INDEX "Notification_pushHandled_createdAt_idx" ON "Notification"("pushHandled", "createdAt");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_couponCode_fkey" FOREIGN KEY ("couponCode") REFERENCES "Coupon"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushPreference" ADD CONSTRAINT "PushPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

