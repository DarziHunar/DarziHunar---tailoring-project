import { operations } from '../notifications/events';
import { gateDispatch, requestPlan, jobSummary } from './schedule';
import { STYLE_CATALOGUE } from '../styles/styles.service';
import { lockOrder, queueRefund } from '../payments/refunds';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  Role,
  OrderStatus,
  StyleAudience,
  MeasurementMethod,
  PaymentStatus,
} from '../generated/prisma/enums';
import { CreateOrderDto } from './dto/create-order.dto';
import { SetOrderQuoteDto } from './dto/set-order-quote-dto';
import { NotificationsService } from '../notifications/notifications.service';

interface AuthenticatedUser {
  sub: number;
  email: string;
  role: Role;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(customer: AuthenticatedUser, dto: CreateOrderDto) {
    if (customer.role !== Role.CUSTOMER) {
      throw new ForbiddenException('Only customers can place orders');
    }

    const tailor = await this.prisma.tailor.findUnique({
      where: { id: dto.tailorId },
    });

    if (!tailor) {
      throw new NotFoundException('Tailor profile not found');
    }

    if (!tailor.verified) throw new BadRequestException('Tailor verification is pending');
    if (!tailor.acceptingOrders) {
      throw new BadRequestException('This tailor is not accepting orders');
    }
    if (tailor.userId === customer.sub) {
      throw new BadRequestException('You cannot place an order with your own tailor profile');
    }

    const hidden = await this.prisma.garmentCategory.findMany({ where: { active: false } });
    for (const item of dto.items) {
      if (!item.fabric?.trim() || !item.sizeLabel?.trim()) {
        throw new BadRequestException('Fabric and size/fit are required for every order item');
      }
      const style = STYLE_CATALOGUE.find(
        (s) => s.name === item.garmentType.trim() && (!item.audience || s.audience === item.audience),
      );
      if (
        hidden.some(
          (c) =>
            c.key === style?.id || c.key === style?.garmentType || c.key === item.garmentType.toUpperCase(),
        )
      )
        throw new BadRequestException('This category is paused');
      if (item.audience && !style && STYLE_CATALOGUE.some((s) => s.name === item.garmentType.trim()))
        throw new BadRequestException('Garment does not match the selected customer group');
      const group = item.audience || style?.audience;
      if (!tailor.audiences.length || (group && !tailor.audiences.some((a) => a === group)))
        throw new BadRequestException('Choose an audience served by this tailor');
      if (style && style.measurementFields.some((f) => typeof item.measurements?.[f.key] !== 'number'))
        throw new BadRequestException('Missing garment measurements');
      if (item.measurementProfileId) {
        const profile = await this.prisma.measurementProfile.findFirst({
          where: { id: item.measurementProfileId, userId: customer.sub },
          select: { garmentType: true, audience: true },
        });
        if (
          !profile ||
          (profile.audience && profile.audience !== group) ||
          (style && style.garmentType !== profile.garmentType)
        )
          throw new BadRequestException('Choose a matching measurement profile');
      }
      const entries = Object.entries(item.measurements ?? {});
      if (
        entries.length === 0 ||
        entries.some(
          ([key, value]) =>
            !key.trim() ||
            typeof value !== 'number' ||
            !Number.isFinite(value) ||
            value <= 0 ||
            value * (item.measurementUnit === 'in' ? 2.54 : 1) > 500,
        )
      ) {
        throw new BadRequestException('Measurements must contain positive numeric values');
      }
      const references = item.referenceImages ?? [];
      if (
        references.some(
          (key) => key.includes('..') || !key.startsWith(`users/${customer.sub}/order-references/`),
        )
      ) {
        throw new BadRequestException('An order reference image does not belong to this customer');
      }
    }

    const items = dto.items.map((item) => ({
      garmentType: item.garmentType.trim(),
      measurementProfileId: item.measurementProfileId,
      measurements: item.measurements as any,
      notes: item.notes?.trim() || null,
      referenceImages: item.referenceImages ?? [],
      quantity: item.quantity,
      // The tailor sets a final order quote after reviewing the request.
      unitPrice: 0,
      audience: item.audience as StyleAudience | undefined,
      fabric: item.fabric?.trim() || null,
      sizeLabel: item.sizeLabel?.trim() || null,
      garmentColor: item.garmentColor?.trim() || null,
      designType: item.designType?.trim() || null,
      measurementMethod: (item.measurementMethod || 'MANUAL') as MeasurementMethod,
      measurementUnit: item.measurementUnit || 'cm',
      styleName: item.garmentType.trim(),
    }));

    // No payment amount is assigned until the tailor submits a final quote.
    const totalAmount = 0;

    return this.prisma.$transaction(async (tx) => {
      const createdOrder = await tx.order.create({
        data: {
          customerId: customer.sub,
          tailorId: tailor.id,
          totalAmount,
          ...(dto.schedule
            ? { deliveryPlan: requestPlan(dto.schedule) as unknown as Prisma.InputJsonObject }
            : {}),
          deliveryDetails: {
            fullName: dto.deliveryDetails.fullName,
            phone: dto.deliveryDetails.phone,
            addressLine1: dto.deliveryDetails.addressLine1,
            ...(dto.deliveryDetails.addressLine2 && {
              addressLine2: dto.deliveryDetails.addressLine2,
            }),
            city: dto.deliveryDetails.city,
            state: dto.deliveryDetails.state,
            postalCode: dto.deliveryDetails.postalCode,
            country: dto.deliveryDetails.country ?? 'India',
          } satisfies Prisma.InputJsonObject,
          items: {
            create: items,
          },
        },
        include: {
          items: true,
          tailor: {
            select: {
              id: true,
              shopName: true,
            },
          },
        },
      });
      const data = { orderId: createdOrder.id };
      await tx.notification.createMany({
        data: [
          {
            userId: customer.sub,
            title: 'Order #' + createdOrder.id + ' placed',
            body: 'Your order has been placed successfully.',
            type: 'ORDER_PLACED',
            data,
          },
          {
            userId: tailor.userId,
            title: 'New Order Received',
            body: 'You have received a new tailoring order. Review the order details and respond.',
            type: 'NEW_ORDER',
            data,
          },
          ...(dto.schedule
            ? [
                {
                  userId: tailor.userId,
                  title: 'Schedule requested',
                  body: 'Review the requested handoff times before quoting.',
                  type: 'DELIVERY_REQUESTED',
                  data,
                },
              ]
            : []),
        ],
      });
      await operations(
        tx,
        'NEW_ORDER',
        'New order',
        'Order #' + createdOrder.id + ' is awaiting review.',
        createdOrder.id,
      );
      return createdOrder;
    });
  }

  async setQuote(id: number, dto: SetOrderQuoteDto, user: AuthenticatedUser) {
    if (user.role !== Role.TAILOR) {
      throw new ForbiddenException('Only the assigned tailor can submit an order quote');
    }
    if (!Number.isSafeInteger(dto.amount) || dto.amount <= 0 || dto.amount > 10_000_000) {
      throw new BadRequestException('Enter a valid final quote between ₹1 and ₹1,00,00,000');
    }

    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { tailor: true, payments: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    await this.assertCanAccess(order, user);
    if (order.status !== OrderStatus.PENDING) {
      throw new BadRequestException('A quote can only be submitted for a new pending request');
    }
    if (order.payments.some((payment) => payment.status === PaymentStatus.SUCCESS)) {
      throw new BadRequestException('This order has already been paid');
    }

    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, id);
      await gateDispatch(tx, id, 'ACCEPTED');
      const latest = await tx.order.findUniqueOrThrow({ where: { id }, select: { status: true } });
      if (latest.status !== 'PENDING') throw new BadRequestException('Order already reviewed.');
      await tx.notification.create({
        data: {
          userId: order.customerId,
          title: 'Your tailor accepted order #' + id,
          body: 'Review the final quote of ₹' + dto.amount.toLocaleString('en-IN') + ' before payment.',
          type: 'QUOTE_READY',
          data: { orderId: id },
        },
      });
      return tx.order.update({
        where: { id, status: OrderStatus.PENDING },
        data: {
          totalAmount: dto.amount,
          status: OrderStatus.ACCEPTED,
        },
        omit: { supportRequest: true, supportReply: true },
        include: this.orderInclude(),
      });
    });
    return updatedOrder;
  }

  async findAll(user: AuthenticatedUser) {
    if (user.role === Role.CUSTOMER) {
      return this.prisma.order.findMany({
        where: {
          customerId: user.sub,
          OR: [
            { payments: { some: { status: { in: ['SUCCESS', 'REFUNDED'] } } } },
            { status: { in: ['REJECTED', 'CANCELLED'] } },
          ],
        },
        include: this.orderInclude(),
        orderBy: { createdAt: 'desc' },
      });
    }

    if (user.role === Role.TAILOR) {
      return this.prisma.order.findMany({
        where: {
          tailor: { userId: user.sub },
        },
        omit: { supportRequest: true, supportReply: true },
        include: this.orderInclude(),
        orderBy: { createdAt: 'desc' },
      });
    }

    if (user.role === Role.ADMIN) {
      return this.prisma.order.findMany({
        include: { ...this.orderInclude(), deliveryJobs: { select: { ...jobSummary, partnerId: true } } },
        orderBy: { createdAt: 'desc' },
      });
    }

    throw new ForbiddenException('Role is not permitted');
  }

  // Customer recovery: orders created before checkout that do not yet have a successful payment.
  async findPendingPayment(user: AuthenticatedUser) {
    if (user.role !== Role.CUSTOMER) {
      throw new ForbiddenException('Only customers can view their pending payments');
    }

    return this.prisma.order.findMany({
      where: {
        customerId: user.sub,
        status: { notIn: [OrderStatus.CANCELLED, OrderStatus.REJECTED] },
        payments: { none: { status: PaymentStatus.SUCCESS } },
      },
      include: this.orderInclude(),
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(id: number, user: AuthenticatedUser) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: this.orderInclude(),
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    await this.assertCanAccess(order, user);

    return user.role === Role.TAILOR
      ? { ...order, supportRequest: undefined, supportReply: undefined }
      : order;
  }

  async updateStatus(id: number, newStatus: OrderStatus, user: AuthenticatedUser, reason?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { tailor: true, payments: true },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    await this.assertCanAccess(order, user);

    if (newStatus === OrderStatus.ACCEPTED) throw new BadRequestException('Accept by sending a quote');
    if (
      newStatus === OrderStatus.IN_PROGRESS &&
      !order.payments.some((payment) => payment.status === PaymentStatus.SUCCESS)
    ) {
      throw new BadRequestException('The customer must complete Razorpay payment before work can begin');
    }

    if (!this.canTransition(order.status, newStatus, user.role)) {
      throw new BadRequestException(
        `Status transition from ${order.status} to ${newStatus} is not allowed for your role`,
      );
    }

    const closing = newStatus === 'CANCELLED' || newStatus === 'REJECTED';
    if (closing && (!reason || reason.trim().length < 3))
      throw new BadRequestException('Provide a cancellation or rejection reason');
    return this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, id);
      await gateDispatch(tx, id, newStatus);
      const changed = await tx.order.updateMany({
        where: { id, status: order.status },
        data: {
          status: newStatus,
          ...(closing
            ? { cancellationReason: reason!.trim(), cancelledAt: new Date(), cancelledBy: user.sub }
            : {}),
        },
      });
      if (!changed.count) throw new BadRequestException('The order changed. Refresh and try again.');
      if (newStatus === 'CANCELLED')
        await operations(
          tx,
          'CANCELLED',
          'Order cancelled',
          'Check order #' + id + ' for refund status.',
          id,
        );
      if (newStatus === 'CANCELLED') await queueRefund(tx, id, order.customerId);
      await tx.notification.createMany({
        data: [order.customerId, order.tailor.userId].map((userId) => ({
          userId,
          title: 'Order #' + id,
          body:
            'Order #' +
            id +
            ' · ' +
            newStatus.replaceAll('_', ' ').toLowerCase() +
            (closing ? ' · ' + reason!.trim() : ''),
          type: 'ORDER_' + newStatus,
          data: { orderId: id, status: newStatus },
        })),
      });
      return tx.order.findUniqueOrThrow({
        where: { id },
        omit: { supportRequest: true, supportReply: true },
        include: this.orderInclude(),
      });
    });
  }

  async adminFindAll() {
    return this.findAll({ role: Role.ADMIN, sub: 0, email: '' });
  }
  async adminFindById(id: number) {
    return this.findById(id, { role: Role.ADMIN, sub: 0, email: '' });
  }

  private async assertCanAccess(
    order: {
      customerId: number;
      tailor: { userId: number };
    },
    user: AuthenticatedUser,
  ) {
    if (user.role === Role.ADMIN) {
      return;
    }

    if (user.role === Role.CUSTOMER && order.customerId === user.sub) {
      return;
    }

    if (user.role === Role.TAILOR && order.tailor.userId === user.sub) {
      return;
    }

    throw new ForbiddenException('You do not have access to this order');
  }

  private canTransition(current: OrderStatus, next: OrderStatus, role: Role): boolean {
    const transitions: Record<OrderStatus, Partial<Record<Role, OrderStatus[]>>> = {
      PENDING: {
        CUSTOMER: [OrderStatus.CANCELLED],
        TAILOR: [OrderStatus.ACCEPTED, OrderStatus.REJECTED],
        ADMIN: [OrderStatus.ACCEPTED, OrderStatus.REJECTED, OrderStatus.CANCELLED],
      },
      ACCEPTED: {
        CUSTOMER: [OrderStatus.CANCELLED],
        TAILOR: [OrderStatus.IN_PROGRESS, OrderStatus.CANCELLED],
        ADMIN: [OrderStatus.IN_PROGRESS, OrderStatus.CANCELLED],
      },
      REJECTED: {},
      IN_PROGRESS: {
        TAILOR: [OrderStatus.READY],
        ADMIN: [OrderStatus.READY, OrderStatus.CANCELLED],
      },
      READY: {
        CUSTOMER: [OrderStatus.COMPLETED],
        TAILOR: [OrderStatus.IN_PROGRESS],
        ADMIN: [OrderStatus.COMPLETED, OrderStatus.IN_PROGRESS],
      },
      COMPLETED: {},
      CANCELLED: {},
    };

    return transitions[current][role]?.includes(next) ?? false;
  }

  private orderInclude() {
    return {
      deliveryJobs: { select: jobSummary },
      items: true,
      tailor: {
        select: {
          id: true,
          shopName: true,
          userId: true,
        },
      },
      customer: {
        select: {
          id: true,
          email: true,
        },
      },
      review: { select: { rating: true } },
      payments: {
        select: {
          id: true,
          refundState: true,
          refundId: true,
          status: true,
          amount: true,
          currency: true,
          method: true,
          createdAt: true,
        },
      },
    };
  }
}
