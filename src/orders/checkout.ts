import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import {
  IsString,
  Matches,
  IsInt,
  Min,
  Max,
  IsBoolean,
  IsDateString,
  IsArray,
  ArrayMaxSize,
  MaxLength,
} from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuthGuard } from '../auth/guards/auth.guard';
import { lockOrder } from '../payments/refunds';
import { STYLE_CATALOGUE } from '../styles/styles.service';
import type { Coupon } from '../generated/prisma/client';
import PDFDocument from 'pdfkit';

class CouponDto {
  @Matches(/^[A-Z0-9_-]{3,30}$/) code: string;
  @IsBoolean() percent: boolean;
  @IsBoolean() active: boolean;
  @IsInt() @Min(1) @Max(10000000) value: number;
  @IsInt() @Min(0) @Max(10000000) minimum: number;
  @IsInt() @Min(1) @Max(10000000) cap: number;
  @IsInt() @Min(1) @Max(10000000) maxUses: number;
  @IsInt() @Min(1) @Max(10000000) perUser: number;
  @IsDateString() starts: string;
  @IsDateString() ends: string;
  @IsArray() @ArrayMaxSize(100) @IsString({ each: true }) @MaxLength(100, { each: true }) services: string[];
}
class ApplyDto {
  @Matches(/^([A-Z0-9_-]{3,30})?$/) code: string;
}
export function discount(c: Coupon, total: number, items: { garmentType: string }[], now = new Date()) {
  if (!c.active || c.starts > now || c.ends <= now)
    throw new BadRequestException('Coupon inactive, expired or not yet available');
  if (total < c.minimum) throw new BadRequestException('Minimum quote INR ' + c.minimum);
  if (
    c.services.length &&
    items.some(
      (item) =>
        !STYLE_CATALOGUE.some(
          (s) =>
            s.name === item.garmentType &&
            (c.services.includes(s.garmentType) || c.services.includes(s.name)),
        ),
    )
  )
    throw new BadRequestException('Some garments are outside this offer');
  const n = Math.min(c.cap, c.percent ? Math.floor((total * c.value) / 100) : c.value);
  if (n < 1 || n >= total) throw new BadRequestException('Offer must leave at least INR 1 payable');
  return n;
}
@Controller()
@UseGuards(AuthGuard)
export class CheckoutController {
  constructor(private db: PrismaService) {}
  @Get('admin/coupons')
  list(@Req() req: any) {
    if (req.user.role !== 'ADMIN') throw new ForbiddenException();
    return this.db.coupon.findMany({ orderBy: { code: 'asc' } });
  }
  @Post('admin/coupons')
  save(@Req() req: any, @Body() dto: CouponDto) {
    if (req.user.role !== 'ADMIN') throw new ForbiddenException();
    const data = { ...dto, starts: new Date(dto.starts), ends: new Date(dto.ends) };
    if (
      data.starts >= data.ends ||
      (data.percent && data.value > 100) ||
      data.perUser > data.maxUses ||
      data.services.some((v) => !STYLE_CATALOGUE.some((s) => s.name === v || s.garmentType === v))
    )
      throw new BadRequestException('Check dates, limits, percentage and catalogue names');
    return this.db.coupon.upsert({ where: { code: data.code }, create: data, update: data });
  }
  @Patch('orders/:id/coupon')
  apply(@Req() req: any, @Param('id', ParseIntPipe) id: number, @Body() dto: ApplyDto) {
    if (req.user.role !== 'CUSTOMER') throw new ForbiddenException();
    const customerId = Number(req.user.sub),
      code = dto.code;
    return this.db.$transaction(async (tx) => {
      await lockOrder(tx, id);
      const order = await tx.order.findUnique({ where: { id }, include: { items: true, payments: true } });
      if (!order || order.customerId !== customerId) throw new ForbiddenException();
      if (order.status !== 'ACCEPTED' || order.payments.length)
        throw new ConflictException('Change coupons after the quote and before opening payment');
      const gross = order.totalAmount + order.discount;
      let amount = 0;
      if (code) {
        await tx.$queryRaw`SELECT code FROM "Coupon" WHERE code=${code} FOR UPDATE`;
        const c = await tx.coupon.findUnique({ where: { code } });
        if (!c) throw new BadRequestException('Unknown coupon');
        amount = discount(c, gross, order.items);
        const where = { couponCode: code, id: { not: id } };
        if (
          (await tx.order.count({ where })) >= c.maxUses ||
          (await tx.order.count({ where: { ...where, customerId } })) >= c.perUser
        )
          throw new ConflictException('Coupon limit reached');
      }
      return tx.order.update({
        where: { id },
        data: { couponCode: code || null, discount: amount, totalAmount: gross - amount },
        select: { discount: true, totalAmount: true, couponCode: true },
      });
    });
  }
  @Get('orders/:id/invoice')
  async invoice(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    const o = await this.db.order.findUnique({
      where: { id },
      include: {
        customer: { select: { email: true } },
        tailor: true,
        items: true,
        payments: { where: { status: { in: ['SUCCESS', 'REFUNDED'] } }, orderBy: { id: 'asc' } },
      },
    });
    if (
      !o ||
      !(
        req.user.role === 'ADMIN' ||
        (req.user.role === 'CUSTOMER' && req.user.sub === o.customerId) ||
        (req.user.role === 'TAILOR' && req.user.sub === o.tailor.userId)
      )
    )
      throw new ForbiddenException();
    const payment = o.payments[0];
    if (!payment) throw new ConflictException('An invoice is available after payment');
    const doc = new PDFDocument({ size: 'A4', margin: 44 });
    const chunks: Buffer[] = [];
    const pdf = new Promise<string>((resolve, reject) => {
      doc.on('data', (b) => chunks.push(b));
      doc.on('end', () => resolve(Buffer.concat(chunks).toString('base64')));
      doc.on('error', reject);
    });
    const clean = (v: string) => v.replace(/[\r\n\t]/g, ' ').slice(0, 78);
    const name = (o.deliveryDetails as { fullName?: string } | null)?.fullName || o.customer.email;
    doc
      .rect(0, 0, 595, 110)
      .fill('#713B4B')
      .fillColor('white')
      .font('Helvetica-Bold')
      .fontSize(27)
      .text('DarziHunar', 44, 36);
    doc.fontSize(11).text('TAILORING    /    INVOICE     DH-' + payment.id, 44, 76);
    doc
      .fillColor('#713B4B')
      .fontSize(15)
      .text('Order #' + id + '     /     Payment created (UTC)    ' + payment.createdAt.toISOString().slice(0, 10), 44, 140);
    doc
      .font('Helvetica')
      .fontSize(11)
      .fillColor('#392B30')
      .moveDown()
      .text('Customer     ' + clean(name))
      .text('Atelier          ' + clean(o.tailor.shopName) + '   /   #' + o.tailorId);
    doc
      .moveDown(2)
      .font('Helvetica-Bold')
      .text('GARMENT                                      QUANTITY                       PRICE (INR)')
      .moveDown();
    doc.font('Helvetica');
    for (const item of o.items) {
      const y = doc.y;
      doc.text(clean(item.garmentType), 44, y, { width: 205, height: 31, ellipsis: true });
      doc.text(String(item.quantity), 261, y);
      doc.text(o.items.length === 1 ? String(o.totalAmount + o.discount) : 'Bundled', 391, y);
      doc.y = y + 33;
    }
    const y = doc.y + 10;
    doc.moveTo(44, y).lineTo(550, y).strokeColor('#CDBDB4').stroke();
    doc
      .text('Quoted subtotal     ' + (o.totalAmount + o.discount) + ' INR', 44, y + 17)
      .text('Discount                ' + o.discount + ' INR  ' + (o.couponCode || ''))
      .text('Tax and delivery    No separate charges');
    doc
      .moveDown()
      .fillColor('#713B4B')
      .font('Helvetica-Bold')
      .fontSize(18)
      .text('Total    INR ' + o.totalAmount);
    doc
      .moveDown()
      .fontSize(11)
      .text(payment.method + '   /   ' + payment.status + '   /   Payment #' + payment.id);
    doc.font('Helvetica').fontSize(10).fillColor('#392B30');
    if (payment.providerPaymentId) doc.text('Payment reference    ' + clean(payment.providerPaymentId));
    if (payment.refundState) doc.text('Refund    ' + payment.refundState + '    ' + (payment.refundId || ''));
    doc.end();
    return { pdf: await pdf };
  }
}
