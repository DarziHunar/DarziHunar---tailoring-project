import { BadRequestException, ConflictException } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { Prisma } from '../generated/prisma/client';

export const pattern = /^\d{4}-\d{2}-\d{2}\/(AM|PM|EVE)$/;
export class ScheduleDto {
  @IsOptional() @Matches(pattern) pickup?: string;
  @IsOptional() @Matches(pattern) drop?: string;
  @IsIn(['STANDARD', 'URGENT']) priority: 'STANDARD' | 'URGENT';
  @IsOptional() @IsString() @MaxLength(280) instructions?: string;
}
export type Plan = {
  state: 'REQUESTED' | 'PROPOSED' | 'CONFIRMED' | 'DECLINED' | 'CANCELLED';
  requested: ScheduleDto;
  proposal?: ScheduleDto;
  shopAddress?: string;
  shopPhone?: string;
  reason?: string;
};
export function slotTime(value: string) {
  if (!pattern.test(value)) throw new BadRequestException('Use a date and select a time slot.');
  const [day, period] = value.split('/');
  const date = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== day)
    throw new BadRequestException('Check the calendar date.');
  return Date.parse(day + 'T' + (period === 'AM' ? '09' : period === 'PM' ? '13' : '17') + ':00:00+05:30');
}
export function validateSchedule(request: ScheduleDto) {
  const { pickup, drop } = request;
  if (!pickup && !drop) throw new BadRequestException('Choose a pickup or delivery time.');
  const a = pickup ? slotTime(pickup) : null,
    b = drop ? slotTime(drop) : null;
  if ((a !== null && a <= Date.now()) || (b !== null && b <= Date.now()))
    throw new BadRequestException('Choose a future time in India.');
  if (a !== null && b !== null && b <= a) throw new BadRequestException('Delivery must follow pickup.');
  return JSON.parse(JSON.stringify(request)) as ScheduleDto;
}
export function requestPlan(s: ScheduleDto): Plan {
  return { state: 'REQUESTED', requested: validateSchedule(s) };
}
export const jobSummary = {
  id: true,
  leg: true,
  stage: true,
  day: true,
  slot: true,
  updatedAt: true,
  reason: true,
} as const;
export async function gateDispatch(tx: Prisma.TransactionClient, id: number, status: string) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id },
    select: { deliveryPlan: true, deliveryJobs: { select: jobSummary } },
  });
  const plan = order.deliveryPlan as Plan | null;
  if (!plan) return;
  const jobs = order.deliveryJobs;
  if (status === 'CANCELLED' || status === 'REJECTED') {
    if (jobs.some((j) => j.stage === 'PICKED_UP' || j.stage === 'IN_TRANSIT'))
      throw new ConflictException('Resolve the handoff before cancellation.');
    const assigned = await tx.deliveryJob.findMany({
      where: { orderId: id, stage: { in: ['ASSIGNED', 'ACCEPTED'] } },
    });
    await tx.deliveryJob.updateMany({
      where: { orderId: id, stage: { in: ['REQUESTED', 'ASSIGNED', 'ACCEPTED'] } },
      data: { stage: 'CANCELLED', reason: 'Order closed' },
    });
    for (const j of assigned)
      if (j.partnerId)
        await tx.notification.create({
          data: {
            userId: j.partnerId,
            title: 'Job cancelled',
            body: 'This order was closed.',
            type: 'DELIVERY_CANCELLED',
            data: { jobId: j.id, orderId: id },
          },
        });
    await tx.order.update({
      where: { id },
      data: { deliveryPlan: { ...plan, state: 'CANCELLED' } as unknown as Prisma.InputJsonObject },
    });
    return;
  }
  if (plan.state !== 'CONFIRMED')
    throw new ConflictException(
      'Confirm the delivery schedule before quoting. A declined plan needs a new proposal or order rejection.',
    );
  const done = (leg: string) => jobs.some((j) => j.leg === leg && j.stage === 'DELIVERED');
  if (status === 'IN_PROGRESS' && plan.requested.pickup && !done('PICKUP'))
    throw new ConflictException('Wait for the fabric to reach the shop.');
  if (status === 'COMPLETED' && plan.requested.drop && !done('DROP'))
    throw new ConflictException('Wait for the delivery handoff.');
  if (
    status === 'IN_PROGRESS' &&
    jobs.some((j) => j.leg === 'DROP' && !['REQUESTED', 'CANCELLED', 'FAILED'].includes(j.stage))
  )
    throw new ConflictException('Resolve the assigned drop before reopening work.');
}
