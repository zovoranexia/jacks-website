import { MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ConfigModule } from "./config/app-config";
import { PrismaModule } from "./common/prisma/prisma.module";
import { RedisModule } from "./common/redis/redis.module";
import { RequestContextMiddleware } from "./common/request-context";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { JwtAuthGuard, RateLimitGuard, RolesGuard } from "./common/guards/auth.guards";
import { StorageModule } from "./storage/storage.module";
import { AuditModule } from "./audit/audit.module";
import { MailModule } from "./mail/mail.module";
import { SettingsModule } from "./settings/settings.module";
import { AuthModule } from "./auth/auth.module";
import { UsersModule } from "./users/users.module";
import { RewardsModule } from "./rewards/rewards.module";
import { CatalogModule } from "./catalog/catalog.module";
import { GeoModule } from "./geo/geo.module";
import { CartModule } from "./cart/cart.module";
import { OrdersModule } from "./orders/orders.module";
import { PaymentsModule } from "./payments/payments.module";
import { PublicContentModule } from "./cms/public.module";
import { HealthModule } from "./health/health.module";
import { AnalyticsModule } from "./admin/analytics.module";
import { PromotionsModule } from "./admin/promotions.module";
import { SettingsAdminModule } from "./admin/settings-admin.module";
import { ContentModule } from "./admin/content.module";

@Module({
  imports: [
    ConfigModule, PrismaModule, RedisModule, StorageModule, AuditModule, MailModule, SettingsModule,
    AuthModule, UsersModule, RewardsModule, CatalogModule, GeoModule, CartModule, OrdersModule, PaymentsModule, PublicContentModule, HealthModule,
    AnalyticsModule, PromotionsModule, SettingsAdminModule, ContentModule,
  ],
  providers: [
    // Order matters: rate-limit → authenticate → authorise (RBAC)
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestContextMiddleware).forRoutes("*path");
  }
}
