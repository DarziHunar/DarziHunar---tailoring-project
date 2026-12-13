import { IsEnum, IsString, IsOptional, MaxLength } from 'class-validator';
import { OrderStatus } from '../../generated/prisma/enums';

export class UpdateOrderStatusDto {
  @IsEnum(OrderStatus)
  status: OrderStatus;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}
