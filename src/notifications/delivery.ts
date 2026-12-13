import {
  Body,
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
import { Matches, MaxLength, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuthGuard } from '../auth/guards/auth.guard';
class RegisterDto {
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
    return { enabled: !!(await this.db.pushPreference.findUnique({ where: { userId: req.user.sub } })) };
  }
  @Post('push')
  async register(@Body() dto: RegisterDto, @Req() req: any) {
    const userId = req.user.sub;
    await this.db.$transaction(async (tx) => {
      await tx.pushPreference.deleteMany({ where: { OR: [{ token: dto.token }, { userId }] } });
      await tx.pushPreference.create({ data: { userId, token: dto.token } });
    });
    return { enabled: true };
  }
  @Delete('push')
  async remove(@Req() req: any) {
    await this.db.pushPreference.deleteMany({ where: { userId: req.user.sub } });
    return { enabled: false };
  }
}

@Injectable()
export class DeliveryWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private db: PrismaService) {}
  onModuleInit() {
    if (process.env.EXPO_PUSH_ENABLED !== 'true') return;
    this.timer = setInterval(() => void this.send().catch(() => Logger.warn('Push unavailable')), 10000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async send() {
    const rows = await this.db.notification.findMany({
      where: { pushHandled: false, createdAt: { gt: new Date(Date.now() - 86400000) } },
      take: 50,
      orderBy: { id: 'asc' },
      select: { id: true, createdAt: true, user: { select: { pushPreference: true } } },
    });
    const batch: { to: string; title: string; body: string }[] = [];
    for (const row of rows) {
      const { count } = await this.db.notification.updateMany({
        where: { id: row.id, pushHandled: false },
        data: { pushHandled: true },
      });
      const pref = row.user.pushPreference;
      if (count && pref && pref.enabledAt <= row.createdAt)
        batch.push({ to: pref.token, title: 'DarziHunar', body: 'Open your inbox for a new update.' });
    }
    if (!batch.length) return;
    const token = process.env.EXPO_ACCESS_TOKEN;
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) Logger.warn('Expo rejected push batch');
  }
}
