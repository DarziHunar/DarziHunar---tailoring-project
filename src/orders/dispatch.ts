import { EventEmitter } from 'node:events';
import { Header, Query } from '@nestjs/common';
import { Max, IsNumber } from 'class-validator';
import { operations } from '../notifications/events';
import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Req,
  Param,
  ParseIntPipe,
  UseGuards,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type { JobStage, Role } from '../generated/prisma/enums';
import { lockOrder } from '../payments/refunds';
import { type Plan, pattern, slotTime, validateSchedule, jobSummary } from './schedule';

type Session = { user: { sub: number; role: Role } };
type Tx = Prisma.TransactionClient;
class Position {
  @IsNumber() @Min(-90) @Max(90) latitude: number;
  @IsNumber() @Min(-180) @Max(180) longitude: number;
  @IsNumber() @Min(0) @Max(200) accuracy: number;
  @IsInt() measuredAt: number;
}
class Availability {
  @IsBoolean() available: boolean;
}
class Review {
  @IsIn(['CONFIRM', 'PROPOSE', 'DECLINE']) action: 'CONFIRM' | 'PROPOSE' | 'DECLINE';
  @IsOptional() @IsString() @MaxLength(240) shopAddress?: string;
  @IsOptional() @Matches(/^\+?[0-9][0-9 -]{7,15}$/) shopPhone?: string;
  @IsOptional() @Matches(pattern) pickup?: string;
  @IsOptional() @Matches(pattern) drop?: string;
  @IsOptional() @IsString() @MaxLength(200) reason?: string;
}
class Assignment {
  @IsInt() @Min(1) partnerId: number;
}
class Retry {
  @IsIn(['PICKUP', 'DROP', 'RETURN']) leg: 'PICKUP' | 'DROP' | 'RETURN';
  @Matches(pattern) time: string;
}
class Stage {
  @IsIn(['ACCEPTED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'FAILED', 'CANCELLED']) stage: JobStage;
  @IsOptional() @IsString() @MaxLength(200) reason?: string;
}
function allow(req: Session, role: Role) {
  if (req.user.role !== role) throw new ForbiddenException();
}
function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new ConflictException(message);
}
async function locked(tx: Tx, id: number) {
  await lockOrder(tx, id);
  const o = await tx.order.findUnique({
    where: { id },
    include: { tailor: { select: { userId: true } }, payments: { select: { status: true } } },
  });
  if (!o) throw new NotFoundException();
  const plan = o.deliveryPlan as Plan | null;
  ensure(plan, 'No scheduled partner delivery for this order.');
  return { ...o, plan };
}
type Order = Awaited<ReturnType<typeof locked>>;
async function notify(
  tx: Tx,
  o: Order,
  stage: string,
  body: string,
  jobId?: number,
  partnerId?: number | null,
) {
  if (stage === 'FAILED' || stage === 'CANCELLED')
    await operations(
      tx,
      'DELIVERY_' + stage,
      'Delivery needs attention',
      'Review order #' + o.id + ' in Deliveries.',
      o.id,
    );
  const ids = [o.customerId, o.tailor.userId];
  if (partnerId) ids.push(partnerId);
  await tx.notification.createMany({
    data: ids.map((userId) => ({
      userId,
      title: 'Delivery · Order #' + o.id,
      body:
        stage === 'ASSIGNED' && userId === partnerId
          ? 'Open your job board to review the handoff and time slot.'
          : body,
      type: 'DELIVERY_' + stage,
      data: { orderId: o.id, ...(jobId ? { jobId } : {}) },
    })),
  });
}
function checkReady(o: Order, leg: string) {
  ensure(o.plan.state === 'CONFIRMED', 'An agreed schedule is required.');
  ensure(
    o.payments.some((p) => p.status === 'SUCCESS'),
    'Waiting for successful payment.',
  );
  ensure(
    leg === 'PICKUP'
      ? o.status === 'ACCEPTED'
      : leg === 'DROP'
        ? o.status === 'READY'
        : o.status === 'COMPLETED',
    'Pickup follows payment, drop follows Ready, return follows completion.',
  );
}
const inService: JobStage[] = ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'];
const member = {
  id: true,
  fullName: true,
  phoneNumber: true,
  partnerAvailable: true,
  partnerApplied: true,
  role: true,
} as const;
const orderSummary = { id: true, status: true, tailor: { select: { shopName: true } } } as const;
@Controller('dispatch')
@UseGuards(AuthGuard)
export class DispatchController {
  constructor(private db: PrismaService) {}
  private readonly updates = new EventEmitter();
  @Get('jobs/:id/sharing')
  @Header('Cache-Control', 'private, no-store')
  async sharing(@Req() r: Session, @Param('id', ParseIntPipe) id: number) {
    allow(r, 'DELIVERY_PARTNER');
    const job = await this.db.deliveryJob.findFirst({
      where: { id, partnerId: r.user.sub },
      select: { stage: true },
    });
    if (!job) throw new NotFoundException();
    return { active: ['ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'].includes(job.stage) };
  }
  @Patch('jobs/:id/position')
  async locate(@Req() r: Session, @Param('id', ParseIntPipe) id: number, @Body() dto: Position) {
    allow(r, 'DELIVERY_PARTNER');
    const now = Date.now();
    if (dto.measuredAt < now - 60000 || dto.measuredAt > now + 5000)
      throw new BadRequestException('Use a recent GPS fix.');
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "DeliveryJob" WHERE id=${id} FOR UPDATE`;
      const job = await tx.deliveryJob.findUnique({
        where: { id },
        select: { partnerId: true, stage: true, position: true },
      });
      if (!job || job.partnerId !== r.user.sub) throw new ForbiddenException();
      if (!['ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'].includes(job.stage))
        throw new ConflictException('Inactive job.');
      if (job.position && dto.measuredAt <= job.position.measuredAt.getTime())
        throw new BadRequestException('Old GPS sample.');
      const data = {
        latitude: dto.latitude,
        longitude: dto.longitude,
        accuracy: dto.accuracy,
        measuredAt: new Date(dto.measuredAt),
        receivedAt: new Date(),
      };
      await tx.activePosition.upsert({ where: { jobId: id }, create: { jobId: id, ...data }, update: data });
    });
    this.updates.emit(String(id));
    return { accepted: true };
  }
  @Get('jobs/:id/tracking')
  @Header('Cache-Control', 'private, no-store')
  async tracking(@Req() r: Session, @Param('id', ParseIntPipe) id: number, @Query('after') after?: string) {
    const read = async () => {
      const j = await this.db.deliveryJob.findUnique({
        where: { id },
        select: {
          stage: true,
          leg: true,
          position: true,
          partner: { select: { fullName: true } },
          order: {
            select: {
              customerId: true,
              deliveryDetails: true,
              deliveryPlan: true,
              tailor: { select: { shopName: true } },
            },
          },
        },
      });
      if (
        !j ||
        !(r.user.role === 'ADMIN' || (r.user.role === 'CUSTOMER' && j.order.customerId === r.user.sub))
      )
        throw new NotFoundException();
      const active = inService.includes(j.stage);
      const d = j.order.deliveryDetails as Record<string, string>;
      const home = [d?.addressLine1, d?.addressLine2, d?.city, d?.state, d?.postalCode]
        .filter(Boolean)
        .join(', ');
      const shop = [j.order.tailor.shopName, (j.order.deliveryPlan as unknown as Plan)?.shopAddress]
        .filter(Boolean)
        .join(' · ');
      return {
        stage: j.stage,
        leg: j.leg,
        active,
        partner: active ? j.partner?.fullName : null,
        position: active ? j.position : null,
        from: j.leg === 'DROP' ? shop : home,
        to: j.leg === 'DROP' ? home : shop,
        version: j.stage + '-' + (j.position?.measuredAt.getTime() ?? 0),
      };
    };
    const first = await read();
    if (!first.active || first.version !== after) return first;
    // Notify locally after commit. A bounded re-read also catches changes on another server.
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.updates.off(String(id), done);
        resolve();
      };
      const timer = setTimeout(done, 5000);
      this.updates.once(String(id), done);
    });
    return read();
  }
  @Post('apply')
  async apply(@Req() r: Session) {
    allow(r, 'CUSTOMER');
    const changed = await this.db.user.updateMany({
      where: {
        id: r.user.sub,
        role: 'CUSTOMER',
        orders: { none: {} },
        tailor: null,
        phoneNumber: { not: null },
        fullName: { not: null },
      },
      data: { partnerApplied: true },
    });
    ensure(changed.count, 'Use a dedicated customer login with a name, phone and no orders.');
    return { applied: true };
  }
  @Post('approve/:id')
  async approve(@Req() r: Session, @Param('id', ParseIntPipe) id: number) {
    allow(r, 'ADMIN');
    return this.db.$transaction(async (tx) => {
      const changed = await tx.user.updateMany({
        where: {
          id,
          role: 'CUSTOMER',
          partnerApplied: true,
          orders: { none: {} },
          tailor: null,
          phoneNumber: { not: null },
        },
        data: { role: 'DELIVERY_PARTNER', partnerApplied: false, partnerAvailable: false },
      });
      ensure(changed.count, 'Check this application and account eligibility.');
      await tx.notification.create({
        data: {
          userId: id,
          type: 'DELIVERY_APPROVED',
          title: 'Delivery account approved',
          body: 'Sign in again to see your job board.',
        },
      });
      return { approved: true };
    });
  }
  @Get('shops')
  shops(@Req() r: Session) {
    allow(r, 'ADMIN');
    return this.db
      .$queryRaw`SELECT t.id, t."shopName",t.verified,t."acceptingOrders",t.specialization,u."fullName",
 ST_X(t.location::geometry) AS longitude, ST_Y(t.location::geometry) AS latitude
 FROM "Tailor" t JOIN "User" u ON u.id=t."userId" WHERE u.role='TAILOR' ORDER BY t."shopName",t.id`;
  }
  @Get('board')
  async board(@Req() r: Session) {
    allow(r, 'ADMIN');
    const partners = await this.db.user.findMany({
      where: { OR: [{ role: 'DELIVERY_PARTNER' }, { role: 'CUSTOMER', partnerApplied: true }] },
      select: member,
      orderBy: { id: 'desc' },
    });
    const jobs = await this.db.deliveryJob.findMany({
      select: { ...jobSummary, orderId: true, partnerId: true, order: { select: orderSummary } },
      orderBy: { updatedAt: 'desc' },
    });
    return { partners, jobs };
  }
  @Get('mine')
  async mine(@Req() r: Session) {
    allow(r, 'DELIVERY_PARTNER');
    const user = await this.db.user.findUniqueOrThrow({ where: { id: r.user.sub }, select: member });
    const rows = await this.db.deliveryJob.findMany({
      where: { partnerId: r.user.sub },
      orderBy: { updatedAt: 'desc' },
      select: {
        ...jobSummary,
        orderId: true,
        order: { select: { ...orderSummary, deliveryDetails: true, deliveryPlan: true } },
      },
    });
    return {
      user,
      jobs: rows.map(({ order, ...j }) => {
        const plan = order.deliveryPlan as unknown as Plan;
        const d = order.deliveryDetails as Record<string, string>;
        const customer = {
          name: d.fullName,
          phone: d.phone,
          address: [d.addressLine1, d.addressLine2, d.city, d.state, d.postalCode].filter(Boolean).join(', '),
        };
        const shop = { name: order.tailor.shopName, phone: plan.shopPhone, address: plan.shopAddress };
        const summary = {
          ...j,
          shop: shop.name,
          area: inService.includes(j.stage) ? d.city : undefined,
          priority: plan.requested.priority,
        };
        return ['ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'].includes(j.stage)
          ? {
              ...summary,
              from: j.leg === 'DROP' ? shop : customer,
              to: j.leg === 'DROP' ? customer : shop,
              instructions: plan.requested.instructions,
            }
          : summary;
      }),
    };
  }
  @Patch('availability')
  availability(@Req() r: Session, @Body() dto: Availability) {
    allow(r, 'DELIVERY_PARTNER');
    return this.db.user.update({
      where: { id: r.user.sub, role: 'DELIVERY_PARTNER' },
      data: { partnerAvailable: dto.available },
      select: member,
    });
  }
  @Patch('schedule/:id')
  review(@Req() r: Session, @Param('id', ParseIntPipe) id: number, @Body() dto: Review) {
    if (!['TAILOR', 'CUSTOMER'].includes(r.user.role)) throw new ForbiddenException();
    return this.db.$transaction(async (tx) => {
      const o = await locked(tx, id),
        p = o.plan;
      const tailor = r.user.role === 'TAILOR';
      if (tailor ? o.tailor.userId !== r.user.sub : o.customerId !== r.user.sub)
        throw new ForbiddenException();
      ensure(o.status === 'PENDING', 'Order is no longer pending.');
      const proposed = p.state === 'PROPOSED';
      ensure(
        tailor ? ['REQUESTED', 'DECLINED'].includes(p.state) : proposed,
        'Refresh for the latest schedule.',
      );
      if (dto.action === 'DECLINE') {
        if (!dto.reason || dto.reason.trim().length < 3) throw new BadRequestException('Enter a reason.');
        p.state = 'DECLINED';
        p.reason = dto.reason.trim();
      } else {
        if (tailor) {
          if (
            !dto.shopAddress ||
            dto.shopAddress.trim().length < 8 ||
            !dto.shopPhone ||
            dto.shopPhone.replace(/\D/g, '').length < 8
          )
            throw new BadRequestException('Provide a shop address and phone for the courier.');
          p.shopAddress = dto.shopAddress.trim();
          p.shopPhone = dto.shopPhone;
        }
        delete p.reason;
        if (dto.action === 'PROPOSE') {
          if (!tailor) throw new ForbiddenException();
          ensure(
            !!p.requested.pickup === !!dto.pickup && !!p.requested.drop === !!dto.drop,
            'Keep the requested pickup and drop legs.',
          );
          p.proposal = validateSchedule({ ...p.requested, pickup: dto.pickup, drop: dto.drop });
          p.state = 'PROPOSED';
        } else {
          if (tailor) delete p.proposal;
          const agreed = validateSchedule(p.proposal ?? p.requested);
          p.state = 'CONFIRMED';
          for (const leg of ['PICKUP', 'DROP'] as const) {
            const time = leg === 'PICKUP' ? agreed.pickup : agreed.drop;
            if (!time) continue;
            const [day, slot] = time.split('/');
            await tx.deliveryJob.create({ data: { orderId: id, leg, day, slot } });
          }
        }
      }
      await tx.order.update({
        where: { id },
        data: { deliveryPlan: p as unknown as Prisma.InputJsonObject },
      });
      await notify(
        tx,
        o,
        p.state,
        'Delivery schedule ' + p.state.toLowerCase() + '. Open your order to review the time.',
      );
      return { state: p.state };
    });
  }
  @Post('orders/:id/jobs')
  extra(@Req() r: Session, @Param('id', ParseIntPipe) id: number, @Body() dto: Retry) {
    allow(r, 'ADMIN');
    return this.db.$transaction(async (tx) => {
      const o = await locked(tx, id);
      checkReady(o, dto.leg);
      const prior = await tx.deliveryJob.findFirst({
        where: { orderId: id, leg: dto.leg },
        orderBy: { id: 'desc' },
      });
      ensure(
        prior ? ['FAILED', 'CANCELLED'].includes(prior.stage) : dto.leg === 'RETURN',
        'Only a return or failed/cancelled leg can be booked here.',
      );
      ensure(slotTime(dto.time) > Date.now(), 'Use a future slot.');
      const drop = (o.plan.proposal ?? o.plan.requested).drop;
      if (dto.leg === 'PICKUP' && drop)
        ensure(slotTime(dto.time) < slotTime(drop), 'Pickup must precede the planned drop.');
      const [day, slot] = dto.time.split('/');
      const j = await tx.deliveryJob.create({
        data: { orderId: id, leg: dto.leg, day, slot },
        select: jobSummary,
      });
      await notify(tx, o, 'REQUESTED', dto.leg + ' booked for ' + dto.time + '.', j.id);
      return j;
    });
  }
  private async change(id: number, r: Session, stage: JobStage, partnerId?: number, reason?: string) {
    const saved = await this.db.$transaction(async (tx) => {
      const match = await tx.deliveryJob.findUnique({
        where: { id },
        select: { orderId: true, partnerId: true },
      });
      if (!match) throw new NotFoundException();
      const admin = r.user.role === 'ADMIN';
      if (!admin && (r.user.role !== 'DELIVERY_PARTNER' || match.partnerId !== r.user.sub))
        throw new ForbiddenException();
      const o = await locked(tx, match.orderId);
      const job = await tx.deliveryJob.findUniqueOrThrow({ where: { id } });
      if (!admin && job.partnerId !== r.user.sub) throw new ForbiddenException();
      if (stage === 'ASSIGNED') {
        allow(r, 'ADMIN');
        ensure(job.stage === 'REQUESTED' && partnerId, 'Refresh the job queue.');
        checkReady(o, job.leg);
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${partnerId} FOR UPDATE`;
        const partner = await tx.user.findFirst({
          where: {
            id: partnerId,
            role: 'DELIVERY_PARTNER',
            partnerAvailable: true,
            assignedJobs: { none: { stage: { in: inService } } },
          },
        });
        ensure(partner, 'Partner is unavailable or has another job.');
      } else if (admin) {
        ensure(
          stage === 'CANCELLED' && ['REQUESTED', 'ASSIGNED', 'ACCEPTED'].includes(job.stage),
          'Cannot cancel after pickup.',
        );
      } else {
        const next: Partial<Record<JobStage, JobStage[]>> = {
          ASSIGNED: ['ACCEPTED', 'CANCELLED'],
          ACCEPTED: ['PICKED_UP', 'FAILED'],
          PICKED_UP: ['IN_TRANSIT', 'FAILED'],
          IN_TRANSIT: ['DELIVERED', 'FAILED'],
        };
        ensure(next[job.stage]?.includes(stage), 'Invalid handoff transition.');
        if (stage !== 'FAILED' && stage !== 'CANCELLED') checkReady(o, job.leg);
      }
      if (['CANCELLED', 'FAILED'].includes(stage) && (!reason || reason.trim().length < 3))
        throw new BadRequestException('A reason is required.');
      const result = await tx.deliveryJob.update({
        where: { id, stage: job.stage },
        data: {
          stage,
          ...(partnerId ? { partnerId } : {}),
          reason: ['FAILED', 'CANCELLED'].includes(stage) ? reason!.trim() : null,
        },
        select: jobSummary,
      });
      await notify(
        tx,
        o,
        stage,
        job.leg + ' · ' + stage.replaceAll('_', ' ').toLowerCase(),
        id,
        partnerId ?? job.partnerId,
      );
      return result;
    });
    this.updates.emit(String(id));
    return saved;
  }
  @Patch('jobs/:id/assign')
  assign(@Req() r: Session, @Param('id', ParseIntPipe) id: number, @Body() dto: Assignment) {
    allow(r, 'ADMIN');
    return this.change(id, r, 'ASSIGNED', dto.partnerId);
  }
  @Patch('jobs/:id/stage')
  stage(@Req() r: Session, @Param('id', ParseIntPipe) id: number, @Body() dto: Stage) {
    if ((r.user.role !== 'ADMIN' && r.user.role !== 'DELIVERY_PARTNER') || dto.stage === 'ASSIGNED')
      throw new ForbiddenException();
    return this.change(id, r, dto.stage, undefined, dto.reason);
  }
}
