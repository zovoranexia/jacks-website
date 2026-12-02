import { Global, Inject, Injectable, Module, OnApplicationShutdown } from "@nestjs/common";
import { Prisma, PrismaClient, createPrismaClient } from "@jackstl/database";
import { AppConfig } from "../../config/app-config";

/** Injection token + type for the shared Prisma client. */
export abstract class PrismaService extends PrismaClient {}

/** Prisma client or interactive-transaction client — services accept either. */
export type Tx = Prisma.TransactionClient;
export type Db = PrismaClient | Tx;

@Injectable()
class PrismaShutdown implements OnApplicationShutdown {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  async onApplicationShutdown() {
    await this.prisma.$disconnect();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PrismaService,
      inject: [AppConfig],
      useFactory: (cfg: AppConfig) =>
        createPrismaClient(cfg.env.DATABASE_URL, cfg.env.LOG_LEVEL === "debug" ? ["warn", "error"] : ["error"]),
    },
    PrismaShutdown,
  ],
  exports: [PrismaService],
})
export class PrismaModule {}
