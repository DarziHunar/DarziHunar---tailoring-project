ALTER TYPE "Role" ADD VALUE 'DELIVERY_PARTNER';
ALTER TABLE "User" ADD COLUMN "partnerApplied" BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN "partnerAvailable" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Order" ADD COLUMN "deliveryPlan" JSONB;
CREATE TYPE "JobStage" AS ENUM ('REQUESTED','ASSIGNED','ACCEPTED','PICKED_UP','IN_TRANSIT','DELIVERED','FAILED','CANCELLED');
CREATE TYPE "DeliveryLeg" AS ENUM ('PICKUP','DROP','RETURN');
CREATE TABLE "DeliveryJob" (
 "id" SERIAL PRIMARY KEY,
 "orderId" INTEGER NOT NULL REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "leg" "DeliveryLeg" NOT NULL,
 "stage" "JobStage" NOT NULL DEFAULT 'REQUESTED',
 "partnerId" INTEGER REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "day" TEXT NOT NULL, "slot" TEXT NOT NULL, "reason" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "DeliveryJob_partnerId_stage_idx" ON "DeliveryJob"("partnerId","stage");
CREATE INDEX "DeliveryJob_orderId_leg_idx" ON "DeliveryJob"("orderId","leg");
-- Preserve failed attempts but prevent duplicate live or successful legs.
CREATE UNIQUE INDEX "one_live_leg" ON "DeliveryJob"("orderId","leg") WHERE stage NOT IN ('FAILED','CANCELLED');
CREATE UNIQUE INDEX "one_live_assignment" ON "DeliveryJob"("partnerId") WHERE stage IN ('ASSIGNED','ACCEPTED','PICKED_UP','IN_TRANSIT');
