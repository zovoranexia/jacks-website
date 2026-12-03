import "reflect-metadata";
import { Logger, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { AppConfig } from "./config/app-config";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true, // webhooks verify HMAC over the exact bytes received
    logger: ["error", "warn", "log", ...(process.env.LOG_LEVEL === "debug" ? (["debug"] as const) : [])],
  });
  const { env, isProd } = app.get(AppConfig);

  app.setGlobalPrefix(env.API_GLOBAL_PREFIX);
  if (env.TRUST_PROXY) app.set("trust proxy", env.TRUST_PROXY_HOPS); // behind Caddy (+ the Next.js proxy): real client IP for rate limits & audit logs
  app.disable("x-powered-by");
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "cross-origin" } })); // JSON API; images are embedded cross-origin
  app.use(cookieParser());
  app.enableCors({
    origin: env.CORS_ORIGINS,
    credentials: true,
    exposedHeaders: ["x-cart-token", "x-request-id", "x-ratelimit-limit", "x-ratelimit-remaining", "retry-after"],
    allowedHeaders: ["content-type", "authorization", "accept-language", "x-locale", "x-cart-token", "x-order-token", "x-client-app", "idempotency-key"],
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();

  if (!isProd || process.env.SWAGGER_ENABLED === "true") {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle("Jack's of Timor-Leste API")
        .setDescription("Storefront + Backoffice REST API. Currency: USD. Business timezone: Asia/Dili (UTC+9). Add `?locale=` or `Accept-Language` for translated content (falls back to `en`).")
        .setVersion("1.0")
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup("api/docs", app, doc, { jsonDocumentUrl: "api/docs-json", swaggerOptions: { persistAuthorization: true } });
  }

  await app.listen(env.API_PORT);
  new Logger("Bootstrap").log(`API ready on :${env.API_PORT}/${env.API_GLOBAL_PREFIX}${!isProd ? ` · docs: /api/docs` : ""}`);
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
