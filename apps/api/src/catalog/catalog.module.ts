import {
  Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from "@nestjs/swagger";
import { memoryStorage } from "multer";
import { AuthUser, CurrentUser, Locale, Public, Roles } from "../common/decorators";
import { InventoryModule, InventoryService } from "../inventory/inventory.module";
import { PricingModule } from "../pricing/pricing.module";
import { CatalogAdminService } from "./catalog-admin.service";
import { CatalogService } from "./catalog.service";
import {
  AdminProductListQuery, AttributeCreateDto, AttributeValueCreateDto, BrandUpdateDto, BrandUpsertDto, CategoryUpdateDto, CategoryUpsertDto, FiltersQuery, ImageUpdateDto,
  ImageUploadDto, ProductCreateDto, ProductListQuery, ProductUpdateDto, StockAdjustDto, VariantCreateDto, VariantUpdateDto,
} from "./catalog.dto";

// ===================================================================== public storefront API
@ApiTags("Catalog")
@Public()
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get("categories")
  categories(@Locale() locale: string) {
    return this.catalog.categoryTree(locale);
  }

  @Get("categories/featured")
  featured(@Locale() locale: string) {
    return this.catalog.featuredCategories(locale);
  }

  @Get("brands")
  brands(@Locale() locale: string) {
    return this.catalog.brands(locale);
  }

  @Get("attributes")
  attributes(@Locale() locale: string) {
    return this.catalog.attributes(locale);
  }

  @Get("catalog/filters")
  filters(@Query() q: FiltersQuery, @Locale() locale: string) {
    return this.catalog.filters(locale, q.category);
  }

  @Get("products")
  list(@Query() q: ProductListQuery, @Locale() locale: string) {
    return this.catalog.list(q, locale);
  }

  @Get("products/:slug")
  detail(@Param("slug") slug: string, @Locale() locale: string) {
    return this.catalog.detail(slug, locale);
  }
}

// ===================================================================== backoffice API
const CATALOG_ROLES = ["SUPER_ADMIN", "STORE_MANAGER"] as const;
const imageUpload = FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });

@ApiTags("Admin · Catalog")
@ApiBearerAuth()
@Roles(...CATALOG_ROLES)
@Controller("admin")
export class CatalogAdminController {
  constructor(private readonly admin: CatalogAdminService) {}

  // ---- categories
  @Get("categories") categories() { return this.admin.listCategories(); }
  @Post("categories") createCategory(@Body() dto: CategoryUpsertDto, @CurrentUser() u: AuthUser) { return this.admin.createCategory(dto, u); }
  @Patch("categories/:id")
  updateCategory(@Param("id", ParseUUIDPipe) id: string, @Body() dto: CategoryUpdateDto, @CurrentUser() u: AuthUser) { return this.admin.updateCategory(id, dto, u); }
  @Delete("categories/:id") @HttpCode(204)
  deleteCategory(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) { return this.admin.deleteCategory(id, u); }

  // ---- brands
  @Get("brands") brands() { return this.admin.listBrands(); }
  @Post("brands") createBrand(@Body() dto: BrandUpsertDto, @CurrentUser() u: AuthUser) { return this.admin.createBrand(dto, u); }
  @Patch("brands/:id")
  updateBrand(@Param("id", ParseUUIDPipe) id: string, @Body() dto: BrandUpdateDto, @CurrentUser() u: AuthUser) { return this.admin.updateBrand(id, dto, u); }
  @Delete("brands/:id") @HttpCode(204)
  deleteBrand(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) { return this.admin.deleteBrand(id, u); }

  // ---- attributes
  @Get("attributes") attributes() { return this.admin.listAttributes(); }
  @Post("attributes") createAttribute(@Body() dto: AttributeCreateDto, @CurrentUser() u: AuthUser) { return this.admin.createAttribute(dto, u); }
  @Post("attributes/:code/values")
  createValue(@Param("code") code: string, @Body() dto: AttributeValueCreateDto, @CurrentUser() u: AuthUser) { return this.admin.createAttributeValue(code, dto, u); }

  // ---- products
  @Get("products") products(@Query() q: AdminProductListQuery) { return this.admin.listProducts(q); }
  @Get("products/:id") product(@Param("id", ParseUUIDPipe) id: string) { return this.admin.getProduct(id); }
  @Post("products") createProduct(@Body() dto: ProductCreateDto, @CurrentUser() u: AuthUser) { return this.admin.createProduct(dto, u); }
  @Patch("products/:id")
  updateProduct(@Param("id", ParseUUIDPipe) id: string, @Body() dto: ProductUpdateDto, @CurrentUser() u: AuthUser) { return this.admin.updateProduct(id, dto, u); }
  @Delete("products/:id") @HttpCode(204)
  archive(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) { return this.admin.archiveProduct(id, u); }

  // ---- variants
  @Post("products/:id/variants")
  addVariant(@Param("id", ParseUUIDPipe) id: string, @Body() dto: VariantCreateDto, @CurrentUser() u: AuthUser) { return this.admin.addVariant(id, dto, u); }
  @Patch("variants/:id")
  updateVariant(@Param("id", ParseUUIDPipe) id: string, @Body() dto: VariantUpdateDto, @CurrentUser() u: AuthUser) { return this.admin.updateVariant(id, dto, u); }
  @Delete("variants/:id") @HttpCode(204)
  deleteVariant(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) { return this.admin.deleteVariant(id, u); }

  // ---- images
  @Post("products/:id/images")
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: { type: "object", properties: { file: { type: "string", format: "binary" }, variantId: { type: "string" }, alt: { type: "string" }, isPrimary: { type: "boolean" } }, required: ["file"] } })
  @UseInterceptors(imageUpload)
  upload(@Param("id", ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File, @Body() dto: ImageUploadDto, @CurrentUser() u: AuthUser) {
    return this.admin.uploadImage(id, file, dto, u);
  }
  @Patch("images/:id") updateImage(@Param("id", ParseUUIDPipe) id: string, @Body() dto: ImageUpdateDto) { return this.admin.updateImage(id, dto); }
  @Delete("images/:id") @HttpCode(204) deleteImage(@Param("id", ParseUUIDPipe) id: string) { return this.admin.deleteImage(id); }
}

@ApiTags("Admin · Inventory")
@ApiBearerAuth()
@Roles("SUPER_ADMIN", "STORE_MANAGER", "FULFILLMENT_STAFF")
@Controller("admin/inventory")
export class InventoryAdminController {
  constructor(private readonly inventory: InventoryService) {}

  @Get("low-stock") lowStock() { return this.inventory.lowStock(); }
  @Get("variants/:id/movements") movements(@Param("id", ParseUUIDPipe) id: string) { return this.inventory.movements(id); }
  @Post("variants/:id/adjust")
  adjust(@Param("id", ParseUUIDPipe) id: string, @Body() dto: StockAdjustDto, @CurrentUser() u: AuthUser) {
    return this.inventory.adjust(id, dto, u.id);
  }
}

@Module({
  imports: [PricingModule, InventoryModule],
  controllers: [CatalogController, CatalogAdminController, InventoryAdminController],
  providers: [CatalogService, CatalogAdminService],
  exports: [CatalogService],
})
export class CatalogModule {}
