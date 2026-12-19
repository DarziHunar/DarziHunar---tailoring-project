ALTER TABLE "MeasurementProfile" ADD COLUMN "audience" "StyleAudience";
ALTER TABLE "Payment" ADD COLUMN "confirmedAt" TIMESTAMP(3);
ALTER TABLE "Notification"
 ADD COLUMN "pushAttempts" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN "pushNext" TIMESTAMP(3),
 ADD COLUMN "pushTicket" TEXT,
 ADD COLUMN "pushError" TEXT;
