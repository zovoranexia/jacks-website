import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch,
  Post, UploadedFile, UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min, MinLength, ValidateNested, Max,
} from "class-validator";
import { memoryStorage } from "multer";
import { randomUUID } from "node:crypto";
import { LOCALE_CODES } from "@jackstl/shared";
import { AppConfig } from "../config/app-config";
import { PrismaService } from "../common/prisma/prisma.module";
import { RedisService } from "../common/redis/redis.module";
import { AuthUser, CurrentUser, Roles } from "../common/decorators";
import { D, pickTranslation } from "../common/helpers";
import { AuditService } from "../audit/audit.module";
import { sniffMime, StorageService } from "../storage/storage.service";

const ROLES = ["SUPER_ADMIN", "STORE_MANAGER"] as const;
const LOCALES = LOCALE_CODES as string[];
const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

// ------------------------------------------------------------------ DTOs
export class BannerTranslationDto {
  @IsIn(LOCALES) locale: string;
  @IsString() @MinLength(1) @MaxLength(160) headline: string;
  @IsOptional() @IsString() @MaxLength(300) subtitle?: string;
  @IsOptional() @IsString() @MaxLength(40) primaryCtaLabel?: string;
  @IsOptional() @IsString() @MaxLength(40) secondaryCtaLabel?: string;
  @IsOptional() @IsString() @MaxLength(200) imageAlt?: string;
}
export class BannerDto {
  @IsOptional() @IsIn(["HERO", "PROMO_STRIP", "CATEGORY_SPOTLIGHT"]) placement?: "HERO" | "PROMO_STRIP" | "CATEGORY_SPOTLIGHT";
  @IsString() @MaxLength(500) imageUrl: string;
  @IsOptional() @IsString() @MaxLength(500) mobileImageUrl?: string | null;
  /** internal path ("/c/women") or full https URL */
  @IsOptional() @IsString() @MaxLength(300) primaryCtaUrl?: string | null;
  @IsOptional() @IsString() @MaxLength(300) secondaryCtaUrl?: string | null;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsDateString() startsAt?: string | null;
  @IsOptional() @IsDateString() endsAt?: string | null;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => BannerTranslationDto) translations: BannerTranslationDto[];
}
export class BannerUpdateDto {
  @IsOptional() @IsString() @MaxLength(500) imageUrl?: string;
  @IsOptional() @IsString() @MaxLength(500) mobileImageUrl?: string | null;
  @IsOptional() @IsString() @MaxLength(300) primaryCtaUrl?: string | null;
  @IsOptional() @IsString() @MaxLength(300) secondaryCtaUrl?: string | null;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsDateString() startsAt?: string | null;
  @IsOptional() @IsDateString() endsAt?: string | null;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => BannerTranslationDto) translations?: BannerTranslationDto[];
}

export class AnnouncementTranslationDto {
  @IsIn(LOCALES) locale: string;
  @IsString() @MinLength(1) @MaxLength(240) text: string;
}
export class AnnouncementDto {
  @IsOptional() @IsString() @MaxLength(300) linkUrl?: string | null;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsDateString() startsAt?: string | null;
  @IsOptional() @IsDateString() endsAt?: string | null;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => AnnouncementTranslationDto) translations: AnnouncementTranslationDto[];
}
export class AnnouncementUpdateDto {
  @IsOptional() @IsString() @MaxLength(300) linkUrl?: string | null;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsDateString() startsAt?: string | null;
  @IsOptional() @IsDateString() endsAt?: string | null;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => AnnouncementTranslationDto) translations?: AnnouncementTranslationDto[];
}

export class StoreTranslationDto {
  @IsIn(LOCALES) locale: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsString() @MaxLength(500) pickupNotes?: string;
}
export class StoreHoursDto {
  @IsInt() @Min(0) @Max(6) dayOfWeek: number;
  @IsOptional() @Matches(HHMM, { message: "use 24h HH:mm" }) opensAt?: string | null;
  @IsOptional() @Matches(HHMM, { message: "use 24h HH:mm" }) closesAt?: string | null;
  @IsBoolean() isClosed: boolean;
}
export class StoreUpdateDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(300) addressLine?: string;
  @IsOptional() @IsString() @MaxLength(32) phone?: string | null;
  @IsOptional() @IsEmail() email?: string | null;
  @IsOptional() @IsString() @MaxLength(500) mapUrl?: string | null;
  @IsOptional() @IsString() @MaxLength(500) imageUrl?: string | null;
  @IsOptional() @Matches(/^-?\d{1,2}(\.\d{1,6})?$/) latitude?: string | null;
  @IsOptional() @Matches(/^-?\d{1,3}(\.\d{1,6})?$/) longitude?: string | null;
  @IsOptional() @IsBoolean() isPickupPoint?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => StoreTranslationDto) translations?: StoreTranslationDto[];
  /** When given, must contain exactly one entry per day (0 = Sunday … 6 = Saturday); times are Dili wall-clock. */
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => StoreHoursDto) hours?: StoreHoursDto[];
}

export class PageTranslationDto {
  @IsIn(LOCALES) locale: string;
  @IsString() @MinLength(1) @MaxLength(160) title: string;
  /** Plain text. It is never rendered as HTML by the storefront. */
  @IsString() @MaxLength(50_000) body: string;
  @IsOptional() @IsString() @MaxLength(320) seoDescription?: string;
}
export class CmsPageDto {
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/) @MaxLength(60) slug: string;
  @IsOptional() @IsBoolean() isPublished?: boolean;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => PageTranslationDto) translations: PageTranslationDto[];
}
export class CmsPageUpdateDto {
  @IsOptional() @IsBoolean() isPublished?: boolean;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => PageTranslationDto) translations?: PageTranslationDto[];
}

const needEnglish = (t: { locale: string }[]) => {
  if (!t.some((x) => x.locale === "en")) throw new BadRequestException("An English (en) version is required — it is the fallback for every other language");
  if (new Set(t.map((x) => x.locale)).size !== t.length) throw new BadRequestException("Duplicate locale");
};
const date = (v: string | null | undefined) => (v === undefined ? undefined : v === null ? null : new Date(v));
const link = (v: string | null | undefined) => {
  if (v && !(v.startsWith("/") && !v.startsWith("//")) && !/^https:\/\//i.test(v)) throw new BadRequestException("Links must be an internal path (/shop) or an https:// URL");
  return v;
};

@Injectable()
export class ContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly redis: RedisService,
    private readonly cfg: AppConfig,
  ) {}

  /** Generic image upload into the public bucket (banner art, category / brand / store images). */
  async upload(file: Express.Multer.File | undefined, actor: AuthUser) {
    if (!file) throw new BadRequestException("Image file is required (field name: file)");
    const kind = sniffMime(file.buffer);
    if (!kind || !kind.mime.startsWith("image/")) throw new BadRequestException("Only JPEG, PNG or WebP images are allowed");
    if (file.size > this.cfg.env.UPLOAD_MAX_IMAGE_BYTES) throw new BadRequestException("Image too large");
    const key = `uploads/${randomUUID()}.${kind.ext}`;
    await this.storage.put("public", key, file.buffer, kind.mime);
    await this.audit.recordSafe({ actor, action: "upload.image", entityType: "Upload", entityId: key });
    return { key, url: this.storage.publicUrl(key) };
  }

  // ================================================================ banners
  private bannerView(b: { id: string; placement: string; imageUrl: string; mobileImageUrl: string | null; primaryCtaUrl: string | null; secondaryCtaUrl: string | null; sortOrder: number; isActive: boolean; startsAt: Date | null; endsAt: Date | null; translations: { locale: string; headline: string }[] }) {
    const now = new Date();
    const status = !b.isActive ? "DISABLED" : b.startsAt && b.startsAt > now ? "SCHEDULED" : b.endsAt && b.endsAt <= now ? "EXPIRED" : "LIVE";
    return { ...b, status, headline: pickTranslation(b.translations, "en")?.headline ?? "" };
  }

  async banners() {
    const rows = await this.prisma.banner.findMany({ orderBy: [{ placement: "asc" }, { sortOrder: "asc" }], include: { translations: true } });
    return rows.map((b) => this.bannerView(b));
  }

  async createBanner(dto: BannerDto, actor: AuthUser) {
    needEnglish(dto.translations);
    const { translations, startsAt, endsAt, primaryCtaUrl, secondaryCtaUrl, ...rest } = dto;
    const created = await this.prisma.banner.create({
      data: { ...rest, primaryCtaUrl: link(primaryCtaUrl), secondaryCtaUrl: link(secondaryCtaUrl), startsAt: date(startsAt), endsAt: date(endsAt), translations: { create: translations } },
      include: { translations: true },
    });
    await this.audit.recordSafe({ actor, action: "cms.banner.create", entityType: "Banner", entityId: created.id });
    return this.bannerView(created);
  }

  async updateBanner(id: string, dto: BannerUpdateDto, actor: AuthUser) {
    if (!(await this.prisma.banner.findUnique({ where: { id } }))) throw new NotFoundException("Banner not found");
    if (dto.translations) needLocalesUnique(dto.translations);
    const { translations, startsAt, endsAt, primaryCtaUrl, secondaryCtaUrl, ...rest } = dto;
    const updated = await this.prisma.$transaction(async (tx) => {
      for (const t of translations ?? []) await tx.bannerTranslation.upsert({ where: { bannerId_locale: { bannerId: id, locale: t.locale } }, create: { bannerId: id, ...t }, update: t });
      return tx.banner.update({
        where: { id },
        data: { ...rest, ...(primaryCtaUrl !== undefined ? { primaryCtaUrl: link(primaryCtaUrl) } : {}), ...(secondaryCtaUrl !== undefined ? { secondaryCtaUrl: link(secondaryCtaUrl) } : {}), ...(startsAt !== undefined ? { startsAt: date(startsAt) } : {}), ...(endsAt !== undefined ? { endsAt: date(endsAt) } : {}) },
        include: { translations: true },
      });
    });
    await this.audit.recordSafe({ actor, action: "cms.banner.update", entityType: "Banner", entityId: id });
    return this.bannerView(updated);
  }

  async deleteBanner(id: string, actor: AuthUser) {
    const res = await this.prisma.banner.deleteMany({ where: { id } });
    if (!res.count) throw new NotFoundException("Banner not found");
    await this.audit.recordSafe({ actor, action: "cms.banner.delete", entityType: "Banner", entityId: id });
  }

  // ================================================================ announcement bar
  async announcements() {
    const rows = await this.prisma.announcement.findMany({ orderBy: { sortOrder: "asc" }, include: { translations: true } });
    const now = new Date();
    return rows.map((a) => ({ ...a, text: pickTranslation(a.translations, "en")?.text ?? "", status: !a.isActive ? "DISABLED" : a.startsAt && a.startsAt > now ? "SCHEDULED" : a.endsAt && a.endsAt <= now ? "EXPIRED" : "LIVE" }));
  }

  async createAnnouncement(dto: AnnouncementDto, actor: AuthUser) {
    needEnglish(dto.translations);
    const { translations, startsAt, endsAt, linkUrl, ...rest } = dto;
    const created = await this.prisma.announcement.create({ data: { ...rest, linkUrl: link(linkUrl), startsAt: date(startsAt), endsAt: date(endsAt), translations: { create: translations } } });
    await this.audit.recordSafe({ actor, action: "cms.announcement.create", entityType: "Announcement", entityId: created.id });
    return (await this.announcements()).find((a) => a.id === created.id);
  }

  async updateAnnouncement(id: string, dto: AnnouncementUpdateDto, actor: AuthUser) {
    if (!(await this.prisma.announcement.findUnique({ where: { id } }))) throw new NotFoundException("Announcement not found");
    if (dto.translations) needLocalesUnique(dto.translations);
    const { translations, startsAt, endsAt, linkUrl, ...rest } = dto;
    await this.prisma.$transaction(async (tx) => {
      for (const t of translations ?? []) await tx.announcementTranslation.upsert({ where: { announcementId_locale: { announcementId: id, locale: t.locale } }, create: { announcementId: id, ...t }, update: t });
      await tx.announcement.update({ where: { id }, data: { ...rest, ...(linkUrl !== undefined ? { linkUrl: link(linkUrl) } : {}), ...(startsAt !== undefined ? { startsAt: date(startsAt) } : {}), ...(endsAt !== undefined ? { endsAt: date(endsAt) } : {}) } });
    });
    await this.audit.recordSafe({ actor, action: "cms.announcement.update", entityType: "Announcement", entityId: id });
    return (await this.announcements()).find((a) => a.id === id);
  }

  async deleteAnnouncement(id: string, actor: AuthUser) {
    const res = await this.prisma.announcement.deleteMany({ where: { id } });
    if (!res.count) throw new NotFoundException("Announcement not found");
    await this.audit.recordSafe({ actor, action: "cms.announcement.delete", entityType: "Announcement", entityId: id });
  }

  // ================================================================ store locator + opening hours
  stores() {
    return this.prisma.storeLocation.findMany({ orderBy: { sortOrder: "asc" }, include: { translations: true, hours: { orderBy: { dayOfWeek: "asc" } }, municipality: { select: { code: true, name: true } } } });
  }

  async updateStore(id: string, dto: StoreUpdateDto, actor: AuthUser) {
    if (!(await this.prisma.storeLocation.findUnique({ where: { id } }))) throw new NotFoundException("Store not found");
    if (dto.translations) needLocalesUnique(dto.translations);
    if (dto.hours) {
      if (dto.hours.length !== 7 || new Set(dto.hours.map((h) => h.dayOfWeek)).size !== 7) throw new BadRequestException("Provide exactly one entry for each day of the week (0–6)");
      for (const h of dto.hours) {
        if (!h.isClosed) {
          if (!h.opensAt || !h.closesAt) throw new BadRequestException("Open days need opening and closing times");
          if (h.opensAt >= h.closesAt) throw new BadRequestException("Closing time must be after opening time (use 24h Dili time)");
        }
      }
    }
    const { translations, hours, latitude, longitude, ...rest } = dto;
    await this.prisma.$transaction(async (tx) => {
      for (const t of translations ?? []) await tx.storeLocationTranslation.upsert({ where: { storeLocationId_locale: { storeLocationId: id, locale: t.locale } }, create: { storeLocationId: id, ...t }, update: t });
      for (const h of hours ?? [])
        await tx.storeHours.upsert({
          where: { storeLocationId_dayOfWeek: { storeLocationId: id, dayOfWeek: h.dayOfWeek } },
          create: { storeLocationId: id, dayOfWeek: h.dayOfWeek, isClosed: h.isClosed, opensAt: h.isClosed ? null : h.opensAt, closesAt: h.isClosed ? null : h.closesAt },
          update: { isClosed: h.isClosed, opensAt: h.isClosed ? null : h.opensAt, closesAt: h.isClosed ? null : h.closesAt },
        });
      await tx.storeLocation.update({ where: { id }, data: { ...rest, ...(latitude !== undefined ? { latitude: latitude === null ? null : D(latitude) } : {}), ...(longitude !== undefined ? { longitude: longitude === null ? null : D(longitude) } : {}) } });
    });
    await this.audit.recordSafe({ actor, action: hours ? "cms.store.hours.update" : "cms.store.update", entityType: "StoreLocation", entityId: id, after: { hours: hours?.map((h) => `${h.dayOfWeek}:${h.isClosed ? "closed" : `${h.opensAt}-${h.closesAt}`}`) } });
    return (await this.stores()).find((s) => s.id === id);
  }

  // ================================================================ static pages (terms, privacy, delivery info…)
  async pages() {
    const rows = await this.prisma.cmsPage.findMany({ orderBy: { slug: "asc" }, include: { translations: { select: { locale: true, title: true } } } });
    return rows.map((p) => ({ id: p.id, slug: p.slug, isPublished: p.isPublished, title: pickTranslation(p.translations, "en")?.title ?? p.slug, locales: p.translations.map((t) => t.locale), updatedAt: p.updatedAt }));
  }

  async page(id: string) {
    const p = await this.prisma.cmsPage.findUnique({ where: { id }, include: { translations: true } });
    if (!p) throw new NotFoundException("Page not found");
    return p;
  }

  async createPage(dto: CmsPageDto, actor: AuthUser) {
    needEnglish(dto.translations);
    if (await this.prisma.cmsPage.findUnique({ where: { slug: dto.slug } })) throw new ConflictException("A page with this slug already exists");
    const created = await this.prisma.cmsPage.create({ data: { slug: dto.slug, isPublished: dto.isPublished ?? false, translations: { create: dto.translations } } });
    await this.audit.recordSafe({ actor, action: "cms.page.create", entityType: "CmsPage", entityId: created.id, after: { slug: dto.slug } });
    return this.page(created.id);
  }

  async updatePage(id: string, dto: CmsPageUpdateDto, actor: AuthUser) {
    if (!(await this.prisma.cmsPage.findUnique({ where: { id } }))) throw new NotFoundException("Page not found");
    if (dto.translations) needLocalesUnique(dto.translations);
    await this.prisma.$transaction(async (tx) => {
      for (const t of dto.translations ?? []) await tx.cmsPageTranslation.upsert({ where: { pageId_locale: { pageId: id, locale: t.locale } }, create: { pageId: id, ...t }, update: t });
      if (dto.isPublished !== undefined) await tx.cmsPage.update({ where: { id }, data: { isPublished: dto.isPublished } });
    });
    await this.audit.recordSafe({ actor, action: "cms.page.update", entityType: "CmsPage", entityId: id });
    return this.page(id);
  }

  async deletePage(id: string, actor: AuthUser) {
    const res = await this.prisma.cmsPage.deleteMany({ where: { id } });
    if (!res.count) throw new NotFoundException("Page not found");
    await this.audit.recordSafe({ actor, action: "cms.page.delete", entityType: "CmsPage", entityId: id });
  }
}

function needLocalesUnique(t: { locale: string }[]) {
  if (new Set(t.map((x) => x.locale)).size !== t.length) throw new BadRequestException("Duplicate locale");
}

@ApiTags("Admin · Content")
@ApiBearerAuth()
@Roles(...ROLES)
@Controller("admin")
export class ContentController {
  constructor(private readonly content: ContentService) {}

  @Post("uploads")
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: { type: "object", required: ["file"], properties: { file: { type: "string", format: "binary" } } } })
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 1 } }))
  upload(@UploadedFile() file: Express.Multer.File, @CurrentUser() u: AuthUser) { return this.content.upload(file, u); }

  @Get("banners") banners() { return this.content.banners(); }
  @Post("banners") createBanner(@Body() dto: BannerDto, @CurrentUser() u: AuthUser) { return this.content.createBanner(dto, u); }
  @Patch("banners/:id") updateBanner(@Param("id", ParseUUIDPipe) id: string, @Body() dto: BannerUpdateDto, @CurrentUser() u: AuthUser) { return this.content.updateBanner(id, dto, u); }
  @Delete("banners/:id") @HttpCode(204) deleteBanner(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) { return this.content.deleteBanner(id, u); }

  @Get("announcements") announcements() { return this.content.announcements(); }
  @Post("announcements") createAnnouncement(@Body() dto: AnnouncementDto, @CurrentUser() u: AuthUser) { return this.content.createAnnouncement(dto, u); }
  @Patch("announcements/:id") updateAnnouncement(@Param("id", ParseUUIDPipe) id: string, @Body() dto: AnnouncementUpdateDto, @CurrentUser() u: AuthUser) { return this.content.updateAnnouncement(id, dto, u); }
  @Delete("announcements/:id") @HttpCode(204) deleteAnnouncement(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) { return this.content.deleteAnnouncement(id, u); }

  @Get("store-locations") stores() { return this.content.stores(); }
  @Patch("store-locations/:id") updateStore(@Param("id", ParseUUIDPipe) id: string, @Body() dto: StoreUpdateDto, @CurrentUser() u: AuthUser) { return this.content.updateStore(id, dto, u); }

  @Get("cms-pages") pages() { return this.content.pages(); }
  @Get("cms-pages/:id") page(@Param("id", ParseUUIDPipe) id: string) { return this.content.page(id); }
  @Post("cms-pages") createPage(@Body() dto: CmsPageDto, @CurrentUser() u: AuthUser) { return this.content.createPage(dto, u); }
  @Patch("cms-pages/:id") updatePage(@Param("id", ParseUUIDPipe) id: string, @Body() dto: CmsPageUpdateDto, @CurrentUser() u: AuthUser) { return this.content.updatePage(id, dto, u); }
  @Delete("cms-pages/:id") @HttpCode(204) deletePage(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) { return this.content.deletePage(id, u); }
}

@Module({ controllers: [ContentController], providers: [ContentService] })
export class ContentModule {}
