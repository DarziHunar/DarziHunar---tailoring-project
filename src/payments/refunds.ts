import { operations } from '../notifications/events';
import { Injectable, Logger, OnModuleInit, OnModuleDestroy, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '../generated/prisma/client';

export async function lockOrder(tx: Prisma.TransactionClient, id: number) {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id=${id} FOR UPDATE`;
}
export async function queueRefund(tx: Prisma.TransactionClient, orderId: number, userId: number) {
  const result = await tx.payment.updateMany({
    where: {
      orderId,
      status: 'SUCCESS',
      method: 'RAZORPAY',
      providerPaymentId: { not: null },
      refundState: null,
    },
    data: { refundState: 'QUEUED', refundNext: new Date() },
  });
  if (result.count)
    await tx.notification.create({
      data: {
        userId,
        type: 'REFUND_INITIATED',
        title: 'Refund initiated',
        body: 'Order #' + orderId + ' · Your refund is queued.',
        data: { orderId },
      },
    });
}

type Refund = {
  id: string;
  payment_id: string;
  amount: number;
  currency: string;
  status: string;
  receipt?: string;
};
@Injectable()
export class Refunds implements OnModuleInit, OnModuleDestroy {
  constructor(private db: PrismaService) {}
  private timer?: NodeJS.Timeout;
  onModuleInit() {
    this.timer = setInterval(
      () => void this.process().catch(() => Logger.error('Refund queue unavailable')),
      15000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async record(r: Refund) {
    if (!r?.id || !r.payment_id || !['processed', 'failed', 'pending'].includes(r.status))
      throw new ConflictException('Unexpected refund response');
    return this.db.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { providerPaymentId: r.payment_id },
        include: { order: true },
      });
      if (!payment?.refundState) return { received: true, ignored: true };
      if (
        r.amount !== payment.amount * 100 ||
        r.currency !== payment.currency ||
        payment.order.status !== 'CANCELLED' ||
        (payment.refundId && payment.refundId !== r.id)
      )
        throw new ConflictException('Refund does not match cancelled payment');
      const state = r.status.toUpperCase();
      const done = state === 'PROCESSED';
      const change = await tx.payment.updateMany({
        where: {
          id: payment.id,
          status: 'SUCCESS',
          OR: [{ refundId: null }, { refundId: r.id }],
          refundState: {
            in: done
              ? ['QUEUED', 'PENDING', 'FAILED', 'CHECK']
              : state === 'FAILED'
                ? ['QUEUED', 'PENDING', 'CHECK']
                : ['QUEUED', 'CHECK'],
          },
        },
        data: {
          refundId: r.id,
          refundState: state,
          refundNext: null,
          ...(done ? { status: 'REFUNDED', refundedAt: new Date() } : {}),
        },
      });
      if (change.count && state === 'FAILED')
        await operations(
          tx,
          'REFUND_FAILED',
          'Refund needs attention',
          'Review the payment for order #' + payment.orderId,
          payment.orderId,
        );
      if (change.count && state !== 'PENDING')
        await tx.notification.create({
          data: {
            userId: payment.order.customerId,
            type: 'REFUND_' + state,
            title: done ? 'Refund completed' : 'Refund needs assistance',
            body: 'Order #' + payment.orderId + ' · INR ' + payment.amount,
            data: { orderId: payment.orderId },
          },
        });
      return { received: true, updated: !!change.count };
    });
  }
  async process() {
    const key = process.env.RAZORPAY_KEY_ID,
      secret = process.env.RAZORPAY_KEY_SECRET;
    if (!key || !secret) return;
    const now = new Date();
    const rows = await this.db.payment.findMany({
      where: {
        refundState: 'QUEUED',
        refundNext: { lte: now },
        status: 'SUCCESS',
        order: { status: 'CANCELLED' },
      },
      take: 8,
      orderBy: { refundNext: 'asc' },
    });
    for (const p of rows) {
      if (!p.providerPaymentId) continue;
      const claimed = await this.db.payment.updateMany({
        where: { id: p.id, refundState: 'QUEUED', refundNext: { lte: now } },
        data: { refundNext: new Date(Date.now() + 120000), refundAttempts: { increment: 1 } },
      });
      if (!claimed.count) continue;
      try {
        const response = await fetch(
          'https://api.razorpay.com/v1/payments/' + encodeURIComponent(p.providerPaymentId) + '/refund',
          {
            method: 'POST',
            headers: {
              Authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'),
              'Content-Type': 'application/json',
              'X-Refund-Idempotency': 'dh-full-' + p.providerPaymentId,
            },
            body: JSON.stringify({ amount: p.amount * 100, speed: 'normal', receipt: 'dh-refund-' + p.id }),
            signal: AbortSignal.timeout(10000),
          },
        );
        if (!response.ok) throw Error('Provider unavailable');
        const r = (await response.json()) as Refund;
        if (r.payment_id !== p.providerPaymentId) throw Error('Unexpected refund');
        await this.record(r);
      } catch {
        if (p.refundAttempts >= 4)
          await this.db.payment.updateMany({
            where: { id: p.id, refundState: 'QUEUED' },
            data: { refundState: 'CHECK', refundNext: null },
          });
        Logger.warn('Check refund for internal payment ' + p.id);
      }
    }
  }
  async reconcile(id: number) {
    const p = await this.db.payment.findUnique({ where: { id } });
    const key = process.env.RAZORPAY_KEY_ID,
      secret = process.env.RAZORPAY_KEY_SECRET;
    if (!key || !secret || !p?.providerPaymentId || !p.refundState)
      throw new ConflictException('No refund to check');
    const response = await fetch(
      'https://api.razorpay.com/v1/payments/' + encodeURIComponent(p.providerPaymentId) + '/refunds',
      {
        headers: { Authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64') },
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) throw new ConflictException('Provider unavailable');
    const { items } = (await response.json()) as { items: Refund[] };
    const match = items.find(
      (r) =>
        r.payment_id === p.providerPaymentId &&
        (p.refundId ? r.id === p.refundId : r.receipt === 'dh-refund-' + p.id),
    );
    if (!match)
      throw new ConflictException(
        'No matching provider refund. Check Razorpay before taking further action.',
      );
    return this.record(match);
  }
}
