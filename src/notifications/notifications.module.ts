import { DeliveryController, DeliveryWorker } from './delivery';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [AuthModule],
  controllers: [DeliveryController, NotificationsController],
  providers: [DeliveryWorker, NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
