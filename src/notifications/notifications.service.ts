import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  constructor(private readonly prisma: PrismaService) {}

  /** Safe notification delivery: notification failure must never roll back an already-created order. */
  async createSafely(
    userId: number,
    title: string,
    body: string,
    type = 'GENERAL',
    data?: Record<string, unknown>,
  ) {
    try {
      return await this.prisma.notification.create({
        data: { userId, title, body, type, ...(data ? { data: data as any } : {}) },
      });
    } catch {
      this.logger.error('Could not persist notification');
      return null;
    }
  }

  async unread(userId: number) {
    return { count: await this.prisma.notification.count({ where: { userId, readAt: null } }) };
  }
  async item(userId: number, id: number) {
    const item = await this.prisma.notification.findFirst({
      where: { userId, id },
      select: { id: true, title: true, body: true, type: true, data: true, createdAt: true, readAt: true },
    });
    if (!item) throw new NotFoundException('Notification unavailable');
    return item;
  }
  findForUser(userId: number) {
    return this.prisma.notification.findMany({
      omit: { pushNext: true, pushTicket: true, pushError: true, pushAttempts: true },
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
  }

  async markRead(userId: number, notificationId: number) {
    const result = await this.prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { readAt: new Date() },
    });
    if (result.count === 0) throw new NotFoundException('Notification not found');
    return { id: notificationId, read: true };
  }

  async markAllRead(userId: number) {
    const result = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }
}
