BEGIN;
ALTER TABLE "PushPreference" ADD COLUMN id SERIAL;
ALTER TABLE "PushPreference" DROP CONSTRAINT "PushPreference_pkey", ADD PRIMARY KEY(id);
CREATE INDEX "PushPreference_userId_idx" ON "PushPreference"("userId");
CREATE TABLE "PushJob" (
 id SERIAL PRIMARY KEY,
 "notificationId" INTEGER NOT NULL REFERENCES "Notification"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 "deviceId" INTEGER NOT NULL REFERENCES "PushPreference"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 "pushAttempts" INTEGER NOT NULL DEFAULT 0,
 "pushNext" TIMESTAMP(3),
 "pushTicket" TEXT,
 "pushError" TEXT,
 "pushHandled" BOOLEAN NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX "PushJob_notificationId_deviceId_key" ON "PushJob"("notificationId","deviceId");
CREATE INDEX "PushJob_pushHandled_pushNext_idx" ON "PushJob"("pushHandled","pushNext");
CREATE INDEX "PushJob_deviceId_idx" ON "PushJob"("deviceId");
INSERT INTO "PushJob" ("notificationId","deviceId","pushAttempts","pushNext","pushTicket","pushError")
 SELECT n.id,p.id,n."pushAttempts",n."pushNext",n."pushTicket",n."pushError" FROM "Notification" n
 JOIN "PushPreference" p ON n."userId"=p."userId" AND p."enabledAt"<=n."createdAt"
 WHERE NOT n."pushHandled" AND n."createdAt">now()-interval '24 hours';
-- Every writer, including bulk announcements, queues delivery in the same transaction.
CREATE FUNCTION queue_darzi_push() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO "PushJob" ("notificationId","deviceId")
 SELECT NEW.id,p.id FROM "PushPreference" p WHERE p."userId"=NEW."userId"
 FOR KEY SHARE OF p
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER queue_darzi_push AFTER INSERT ON "Notification" FOR EACH ROW EXECUTE FUNCTION queue_darzi_push();
COMMIT;
