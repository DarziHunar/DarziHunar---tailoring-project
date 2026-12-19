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
    const doc = new PDFDocument({ size: 'A4', margin: 32 });
    const chunks: Buffer[] = [];
    const pdf = new Promise<string>((resolve, reject) => {
      doc.on('data', (b) => chunks.push(b));
      doc.on('end', () => resolve(Buffer.concat(chunks).toString('base64')));
      doc.on('error', reject);
    });
    const ink='#33242A',wine='#713B4B',muted='#705F64',line='#EADFE2',rose='#F9F2F3';
    const cash=(n:number)=>n.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
    const clean=(s:unknown)=>String(s??'').replace(/[\r\n\t]+/g,' ').trim();
    function label(value:unknown,x:number,y:number,width:number,size=10,color=ink,bold=false,right=false,height=18){
      doc.font(bold?'Helvetica-Bold':'Helvetica').fontSize(size).fillColor(color)
        .text(clean(value),x,y,{width,height,ellipsis:true,align:right?'right':'left',lineGap:1});
    }
    const rule=(y:number)=>doc.moveTo(40,y).lineTo(555,y).strokeColor(line).lineWidth(.7).stroke();
    const addr=(o.deliveryDetails??{}) as Record<string,string>;
    const subtotal=o.totalAmount+o.discount;
    const date=(d:Date)=>d.toLocaleDateString('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric'});
    const issued=payment.confirmedAt??payment.createdAt;
    const totalPages=Math.ceil(o.items.length/6)||1;
    for(let page=0;page<totalPages;page++){
      if(page)doc.addPage();
      doc.rect(0,0,595.28,7).fill(wine);
      label('DarziHunar.',40,38,280,27,wine,true,false,34);
      label('C U S T O M    T A I L O R I N G',42,75,240,8,muted,true);
      label('INVOICE',320,39,235,18,ink,true,true,24);
      label('DH-'+String(payment.id).padStart(6,'0')+'    /    '+date(issued),300,68,255,11,wine,true,true);
      rule(103);
      label('DELIVER TO',40,122,250,9,wine,true);
      label(addr.fullName||o.customer.email,40,142,253,13,ink,true);
      label([addr.addressLine1,addr.addressLine2,addr.city,addr.state,addr.postalCode,addr.country].filter(Boolean).join(', '),40,164,244,10,muted,false,false,47);
      label(addr.phone,40,214,244,10,muted);
      label('TAILOR',316,122,235,9,wine,true);
      label(o.tailor.shopName,316,142,238,13,ink,true,false,35);
      label('Studio #'+o.tailorId,316,182,230,10,muted);
      label('Order #'+o.id,316,205,230,12,ink,true);
      doc.roundedRect(40,244,515,32,6).fill(wine);
      for(const [name,x,w] of [['GARMENT / DETAILS',52,210],['QTY',270,38],['UNIT (INR)',315,105],['AMOUNT (INR)',425,117]] as const)
        label(name,x,256,w,9,'white',true,x>52);
      let y=287;
      for(const item of o.items.slice(page*6,page*6+6)){
        label(item.garmentType,52,y,212,11,ink,true);
        label([item.designType,item.fabric,item.sizeLabel].filter(Boolean).join('  /  '),52,y+16,212,9,muted);
        label(item.quantity,270,y,38,11,ink,false,true);
        const single=o.items.length===1;
        label(single&&item.quantity&&subtotal*100%item.quantity===0?cash(subtotal/item.quantity):'—',315,y,105,10,ink,false,true);
        label(single?cash(subtotal):'Bundled',425,y,117,11,ink,true,true);
        rule(y+33); y+=42;
      }
      if(page===totalPages-1){
        y+=12;
        doc.roundedRect(40,y,515,155,10).fill(rose);
        label('PAYMENT',54,y+15,212,9,wine,true);
        label(payment.method+'  /  '+payment.status,54,y+36,218,11,ink,true);
        label(payment.providerPaymentId||'Payment #'+payment.id,54,y+55,220,10,muted);
        label(payment.confirmedAt?'Confirmed '+date(payment.confirmedAt):'Created '+date(payment.createdAt),54,y+75,222,10,muted);
        if(payment.refundState)label('Refund '+payment.refundState+' '+(payment.refundId||''),54,y+97,230,9,wine,true,false,30);
        const summary=[['Subtotal',cash(subtotal)],['Coupon',o.couponCode||'—'],['Discount',o.discount?'- '+cash(o.discount):cash(0)],['Tax','Not itemised'],['Delivery','Not itemised']];
        summary.forEach(([name,value],i)=>{
          label(name,300,y+14+i*20,72,10,muted);
          label(value,365,y+14+i*20,176,name==='Coupon'?9:10,ink,true,true);
        });
        label('Total (INR)',300,y+122,95,13,wine,true);
        label(cash(o.totalAmount),392,y+120,149,16,wine,true,true,23);
        if(o.items.length>1)label('Your tailor quoted one price for the full order.',40,y+165,510,10,muted);
      }else label('Garments continue on the next page.',40,y+12,360,10,muted);
      rule(746);
      label('Thank you for choosing DarziHunar.',40,761,395,12,wine,true);
      label('For help, open My Orders and select this order.',40,781,420,9,muted);
      label((page+1)+' / '+totalPages,485,768,69,10,muted,false,true);
    }
    doc.end();
    return { pdf: await pdf };
  }
}
