import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsBoolean, Matches, MaxLength } from 'class-validator';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { STYLE_CATALOGUE } from '../styles/styles.service';
class MessageDto {
  @Matches(/\S/) @MaxLength(800) message: string;
}
class CategoryDto {
  @IsBoolean() active: boolean;
}
@Controller()
@UseGuards(AuthGuard)
export class SupportController {
  constructor(private db: PrismaService) {}
  @Get('admin/categories')
  async categories(@Req() req: any) {
    if (req.user.role !== 'ADMIN') throw new ForbiddenException();
    const disabled = await this.db.garmentCategory.findMany({ where: { active: false } });
    return [...new Set(STYLE_CATALOGUE.map(s=>s.garmentType)),...STYLE_CATALOGUE.map(s=>s.id)].map((key) => ({
      label:STYLE_CATALOGUE.find(s=>s.id===key)?.name,
      key,
      active: !disabled.some((d) => d.key === key),
    }));
  }
  @Patch('admin/categories/:key')
  save(@Req() req: any, @Param('key') key: string, @Body() dto: CategoryDto) {
    if (req.user.role !== 'ADMIN') throw new ForbiddenException();
    if (!STYLE_CATALOGUE.some((s) => s.garmentType === key || s.id===key))
      throw new BadRequestException('Unsupported garment');
    return this.db.garmentCategory.upsert({
      where: { key },
      create: { key, active: dto.active },
      update: { active: dto.active },
    });
  }
  @Patch('orders/:id/support')
  async support(@Req() req: any, @Param('id', ParseIntPipe) id: number, @Body() dto: MessageDto) {
    return this.db.$transaction(async (tx) => {
      const o = await tx.order.findUnique({ where: { id } });
      const admin = req.user.role === 'ADMIN';
      if (!o || (!admin && (req.user.role !== 'CUSTOMER' || req.user.sub !== o.customerId)))
        throw new ForbiddenException();
      const changed = await tx.order.updateMany({
        where: { id, supportRequest: admin ? { not: null } : null, supportReply: null },
        data: admin ? { supportReply: dto.message.trim() } : { supportRequest: dto.message.trim() },
      });
      if (!changed.count) throw new BadRequestException('Refresh to view the existing support case');
      const users = admin
        ? [{ id: o.customerId }]
        : await tx.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
      if (users.length)
        await tx.notification.createMany({
          data: users.map((u) => ({
            userId: u.id,
            type: 'SUPPORT',
            title: admin ? 'Support replied' : 'Customer needs help',
            body: 'Open order #' + id + ' to view the message.',
            data: { orderId: id },
          })),
        });
      return { sent: true };
    });
  }
}
