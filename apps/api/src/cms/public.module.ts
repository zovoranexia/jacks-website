import { Controller, Get, Injectable, Module, NotFoundException, Param } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { APP_CURRENCY, APP_TIMEZONE, DEFAULT_LOCALE, isWithinWindow } from "@jackstl/shared";
import { AppConfig } from "../config/app-config";
import { PrismaService } from "../common/prisma/prisma.module";
import { Locale, Public } from "../common/decorators";
import { pickTranslation } from "../common/helpers";
import { SettingsService } from "../settings/settings.module";
import { CatalogModule } from "../catalog/catalog.module";
import { CatalogService } from "../catalog/catalog.service";
import { GeoModule, GeoService } from "../geo/geo.module";
import { PaymentsModule } from "../payments/payments.module";
import { GatewayRegistry } from "../payments/gateway.registry";

/** Read-only storefront content & configuration (admin CRUD for the CMS lands with the Backoffice in Phase 4). */
@Injectable()
export class PublicContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cfg: AppConfig,
    private readonly settings: SettingsService,
    private readonly geo: GeoService,
    private readonly catalog: CatalogService,
    private readonly registry: GatewayRegistry,
  ) {}

  /** Everything the storefront needs on boot: languages, currency/timezone, delivery fees, payment methods, rewards rules, store info. */
  async config() {
    const [languages, municipalities, paymentMethods, rewards, stores] = await Promise.all([
      this.settings.activeLanguages(), this.geo.municipalities(), this.registry.publicMethods(), this.settings.rewards(), this.geo.storeLocations(DEFAULT_LOCALE),
    ]);
    return {
      app: { name: this.cfg.env.APP_NAME },
      currency: APP_CURRENCY,
      timezone: APP_TIMEZONE,
      defaultLocale: languages.find((l) => l.isDefault)?.code ?? DEFAULT_LOCALE,
      languages: languages.map((l) => ({ code: l.code, englishName: l.englishName, nativeName: l.nativeName, fontFamily: l.fontFamily })),
      municipalities,
      paymentMethods: paymentMethods.filter((m) => m.enabled),
      rewards: { pointsPerUsd: rewards.pointsPerUsd, pointsPerUsdRedeemed: rewards.pointsPerUsdRedeemed, minRedeemPoints: rewards.minRedeemPoints },
      pickupStore: stores.find((s) => s.isPickupPoint) ?? null,
    };
  }

  /** Home page payload: announcement bar, hero banners, featured categories. */
  async home(locale: string) {
    const now = new Date();
    const [announcements, banners, featured] = await Promise.all([
      this.prisma.announcement.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, include: { translations: true } }),
      this.prisma.banner.findMany({ where: { isActive: true, placement: "HERO" }, orderBy: { sortOrder: "asc" }, include: { translations: true } }),
      this.catalog.featuredCategories(locale),
    ]);
    return {
      announcements: announcements.filter((a) => isWithinWindow(now, a.startsAt, a.endsAt)).map((a) => ({ id: a.id, text: pickTranslation(a.translations, locale)?.text ?? "", linkUrl: a.linkUrl })).filter((a) => a.text),
      heroBanners: banners.filter((b) => isWithinWindow(now, b.startsAt, b.endsAt)).map((b) => {
        const t = pickTranslation(b.translations, locale);
        return {
          id: b.id, imageUrl: b.imageUrl, mobileImageUrl: b.mobileImageUrl, headline: t?.headline ?? "", subtitle: t?.subtitle ?? null, imageAlt: t?.imageAlt ?? null,
          primaryCta: b.primaryCtaUrl ? { label: t?.primaryCtaLabel ?? "", url: b.primaryCtaUrl } : null,
          secondaryCta: b.secondaryCtaUrl ? { label: t?.secondaryCtaLabel ?? "", url: b.secondaryCtaUrl } : null,
        };
      }),
      featuredCategories: featured,
    };
  }

  async page(slug: string, locale: string) {
    const p = await this.prisma.cmsPage.findFirst({ where: { slug, isPublished: true }, include: { translations: true } });
    if (!p) throw new NotFoundException("Page not found");
    const t = pickTranslation(p.translations, locale);
    return { slug: p.slug, title: t?.title ?? p.slug, body: t?.body ?? "", seoDescription: t?.seoDescription ?? null, updatedAt: p.updatedAt };
  }
}

@ApiTags("Storefront")
@Public()
@Controller()
export class PublicContentController {
  constructor(private readonly content: PublicContentService) {}

  @Get("config") config() { return this.content.config(); }
  @Get("cms/home") home(@Locale() locale: string) { return this.content.home(locale); }
  @Get("cms/pages/:slug") page(@Param("slug") slug: string, @Locale() locale: string) { return this.content.page(slug, locale); }
}

@Module({ imports: [CatalogModule, GeoModule, PaymentsModule], controllers: [PublicContentController], providers: [PublicContentService] })
export class PublicContentModule {}
