import {
  Body,
  BadRequestException,
  HttpException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsOptional, Matches, MaxLength, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuthGuard } from '../auth/guards/auth.guard';
// Keep private message text, amounts, names and references off the lock screen.
const descriptions: Record<string, string> = {
  WELCOME: 'Welcome to DarziHunar!',
  DELIVERY_REQUESTED: 'A delivery request is waiting.',
  DELIVERY_PROPOSED: 'Review a proposed delivery time.',
  DELIVERY_DECLINED: 'A requested time was declined.',
  DELIVERY_CONFIRMED: 'A delivery schedule was confirmed.',
  DELIVERY_ASSIGNED: 'A delivery partner was assigned.',
  DELIVERY_ACCEPTED: 'A delivery partner accepted a job.',
  DELIVERY_PICKED_UP: 'Pickup was confirmed.',
  DELIVERY_IN_TRANSIT: 'A parcel is in transit.',
  DELIVERY_DELIVERED: 'A handoff was confirmed.',
  DELIVERY_FAILED: 'A delivery attempt needs attention.',
  DELIVERY_CANCELLED: 'A delivery job was cancelled.',
  DELIVERY_APPROVED: 'A partner application was approved.',
  ORDER_PLACED: 'Your request has been sent.',
  NEW_ORDER: 'A new tailoring request is waiting.',
  QUOTE_READY: 'A quote is ready for review.',
  ORDER_ACCEPTED: 'An order was accepted.',
  ORDER_REJECTED: 'A request was declined.',
  ORDER_IN_PROGRESS: 'Work has started on an order.',
  ORDER_READY: 'An order is ready.',
  ORDER_COMPLETED: 'An order is complete.',
  ORDER_CANCELLED: 'An order was cancelled.',
  PAYMENT_SUCCESS: 'A payment was confirmed.',
  PAYMENT_FAILED: 'A payment needs attention.',
  REFUND_INITIATED: 'A refund has started.',
  REFUND_PROCESSED: 'A refund was processed.',
  REFUND_FAILED: 'A refund needs attention.',
  NEW_REVIEW: 'Your shop received a review.',
  ANNOUNCEMENT: 'Read the latest news from DarziHunar.',
  PUSH_TEST: 'Your DarziHunar test alert arrived.',
};
class RemoveDto {
  @IsOptional() @IsString() @MaxLength(180) token?: string;
}
class RegisterDto {
  @IsOptional() @IsString() @MaxLength(180) previous?: string;
  @Matches(/^(Exponent|Expo)PushToken\[[a-zA-Z0-9_-]+\]$/) @MaxLength(180) token: string;
}
class AnnouncementDto {
  @IsString() @Matches(/\S/) @MaxLength(500) body: string;
}
@Controller('notifications')
@UseGuards(AuthGuard)
export class DeliveryController {
  constructor(private db: PrismaService) {}
  @Post('announcement')
  async announce(@Body() dto: AnnouncementDto, @Req() req: any) {
    if (req.user.role !== 'ADMIN') throw new ForbiddenException();
    return {
      count: await this.db
        .$executeRaw`INSERT INTO "Notification" ("userId","title","body","type") SELECT id,'DarziHunar news',${dto.body},'ANNOUNCEMENT' FROM "User"`,
    };
  }
  @Get('push')
  async get(@Req() req: any) {
    const recent = await this.db.notification.findFirst({
      where: { userId: req.user.sub, type: 'PUSH_TEST', createdAt: { gt: new Date(Date.now() - 86400000) } },
      orderBy: { id: 'desc' },
      select: { createdAt: true, jobs: { select: { pushHandled: true, pushTicket: true, pushError: true } } },
    });
    const jobs = recent?.jobs ?? [];
    const test = recent
      ? {
          createdAt: recent.createdAt,
          pushHandled: jobs.every((j) => j.pushHandled),
          pushTicket: jobs.some((j) => j.pushTicket),
          pushError: jobs.some((j) => j.pushError) || !jobs.length,
        }
      : null;
    return {
      lastTest: test
        ? {
            at: test.createdAt,
            status: test.pushHandled
              ? test.pushError
                ? 'failed'
                : 'accepted'
              : test.pushTicket
                ? 'receipt_pending'
                : test.pushError
                  ? 'retrying'
                  : 'queued',
          }
        : null,
      available: process.env.EXPO_PUSH_ENABLED === 'true',
      enabled: !!(await this.db.pushPreference.findFirst({ where: { userId: req.user.sub } })),
    };
  }
  @Post('push/test')
  async test(@Req() req: any) {
    if (process.env.EXPO_PUSH_ENABLED !== 'true') throw new BadRequestException('Phone alerts are paused.');
    const userId = req.user.sub;
    return this.db.$transaction(async (tx) => {
      // Serialize test requests across server instances, without exposing device tokens.
      const rows = await tx.$queryRaw<
        { userId: number }[]
      >`SELECT "userId" FROM "PushPreference" WHERE "userId"=${userId} FOR UPDATE`;
      if (!rows.length) throw new BadRequestException('Register your phone first.');
      const recent = await tx.notification.findFirst({
        where: { userId, type: 'PUSH_TEST', createdAt: { gt: new Date(Date.now() - 60000) } },
        select: { id: true },
      });
      if (recent) throw new HttpException('Wait a minute between test alerts.', 429);
      return tx.notification.create({
        data: {
          userId,
          type: 'PUSH_TEST',
          title: 'Test alert requested',
          body: 'Check your registered phone for a DarziHunar alert.',
        },
        select: { id: true },
      });
    });
  }
  @Post('push')
  async register(@Body() dto: RegisterDto, @Req() req: any) {
    const userId = req.user.sub;
    const available = process.env.EXPO_PUSH_ENABLED === 'true';
    if (dto.previous) {
      const updated = await this.db.pushPreference.updateMany({
        where: { userId, token: dto.previous },
        data: { token: dto.token, enabledAt: new Date() },
      });
      return { available, enabled: updated.count === 1 };
    }
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
      await tx.pushPreference.deleteMany({ where: { token: dto.token, userId: { not: userId } } });
      const device = await tx.pushPreference.upsert({
        where: { token: dto.token },
        create: { userId, token: dto.token },
        update: {},
      });
      if (device.userId !== userId) throw new BadRequestException('Please retry registration.');
      // A new account has no device when its welcome is committed. Queue it once on first opt-in.
      const welcome = await tx.notification.findFirst({
        where: {
          userId,
          type: 'WELCOME',
          readAt: null,
          pushHandled: false,
          createdAt: { gte: new Date(Date.now() - 86400000) },
        },
      });
      if (welcome) {
        await tx.pushJob.createMany({
          data: [{ deviceId: device.id, notificationId: welcome.id }],
          skipDuplicates: true,
        });
        await tx.notification.update({ where: { id: welcome.id }, data: { pushHandled: true } });
      }
    });
    return { available, enabled: true };
  }
  @Delete('push')
  async remove(@Req() req: any, @Body() dto?: RemoveDto) {
    await this.db.pushPreference.deleteMany({
      where: { userId: req.user.sub, ...(dto?.token && { token: dto.token }) },
    });
    return { enabled: false };
  }
}

@Injectable()
export class DeliveryWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private db: PrismaService) {}
  onModuleInit() {
    if (process.env.EXPO_PUSH_ENABLED !== 'true') return;
    let running = false;
    this.timer = setInterval(() => {
      if (running) return;
      running = true;
      void this.send()
        .catch(() => Logger.warn('Push unavailable'))
        .finally(() => {
          running = false;
        });
    }, 10000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  // Lease each row so multiple API processes cannot claim it in the same interval.
  async send() {
    const now = new Date();
    const due = { pushHandled: false, OR: [{ pushNext: null }, { pushNext: { lte: now } }] };
    const rows = await this.db.pushJob.findMany({
      where: { ...due, notification: { createdAt: { gt: new Date(+now - 86400000) } } },
      include: { device: true, notification: { select: { userId: true, type: true, createdAt: true } } },
      orderBy: { id: 'asc' },
      take: 40,
    });
    type Row = (typeof rows)[number];
    type Result = { status: string; id?: string; details?: { error?: string } };
    const pending: Row[] = [],
      tickets: Row[] = [];
    const finish = async (r: Row, error: string | null, delay = 0, ticket: string | null = null) => {
      await this.db.pushJob.updateMany({
        where: { id: r.id, pushHandled: false, pushAttempts: r.pushAttempts + 1 },
        data: {
          pushHandled: !delay,
          pushError: error,
          pushTicket: ticket,
          pushNext: delay ? new Date(Date.now() + delay) : null,
        },
      });
    };
    for (const row of rows) {
      const lease = await this.db.pushJob.updateMany({
        where: { ...due, id: row.id, pushAttempts: row.pushAttempts },
        data: { pushNext: new Date(+now + 120000), pushAttempts: { increment: 1 } },
      });
      if (!lease.count) continue;
      const pref = row.device;
      if (pref.userId !== row.notification.userId) await finish(row, 'NO_ACTIVE_DEVICE');
      else (row.pushTicket ? tickets : pending).push(row);
    }
    for (const batch of [pending, tickets]) {
      const active = await this.db.pushPreference.findMany({
        where: { id: { in: batch.map((r) => r.deviceId) } },
      });
      const group = batch.filter((r) =>
        active.some(
          (d) => d.id === r.deviceId && d.userId === r.notification.userId && d.token === r.device.token,
        ),
      );

      if (!group.length) continue;
      const checking = batch === tickets;
      const token = process.env.EXPO_ACCESS_TOKEN;
      const body = checking
        ? { ids: group.map((r) => r.pushTicket) }
        : group.map((r) => ({
            to: r.device.token,
            title: 'DarziHunar',
            body: descriptions[r.notification.type] ?? 'Open your inbox for a new update.',
            priority: 'high',
            ttl: Math.max(1, Math.floor((+r.notification.createdAt + 86400000 - Date.now()) / 1000)),
            data: { notificationId: r.notificationId },
            sound: 'default',
            channelId: 'default',
          }));
      let data: Record<string, Result> = {};
      try {
        const response = await fetch(
          'https://exp.host/--/api/v2/push/' + (checking ? 'getReceipts' : 'send'),
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: 'Bearer ' + token } : {}),
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(8000),
          },
        );
        if (!response.ok) throw Error();
        data = ((await response.json()) as { data: Record<string, Result> }).data ?? {};
      } catch {
        Logger.warn('Expo push request failed. Check server connectivity and credentials.');
      }
      for (const [i, r] of group.entries()) {
        const result = data[r.pushTicket ?? String(i)];
        if (result?.status === 'ok' && checking) {
          await finish(r, null, 0, r.pushTicket);
          continue;
        }
        if (result?.status === 'ok' && result.id) {
          await finish(r, null, 900000, result.id);
          continue;
        }
        const reason = result?.details?.error ?? 'NO_RESPONSE';
        if (reason === 'DeviceNotRegistered') {
          await this.db.pushPreference.deleteMany({
            where: { id: r.device.id, token: r.device.token, userId: r.device.userId },
          });
        }
        const retry =
          !['DeviceNotRegistered', 'MessageTooBig', 'InvalidCredentials', 'MismatchSenderId'].includes(
            reason,
          ) && r.pushAttempts < (checking ? 10 : 4);
        if (!retry) Logger.warn('Push delivery stopped. Check device registration and provider credentials.');
        await finish(r, reason, retry ? Math.min(900000, 30000 * 2 ** r.pushAttempts) : 0, r.pushTicket);
      }
    }
  }
}
