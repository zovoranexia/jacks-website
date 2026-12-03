import { Transform, Type } from "class-transformer";
import {
  ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested,
} from "class-validator";
import { PartialType } from "@nestjs/swagger";
import { LOCALE_CODES } from "@jackstl/shared";
import { PageQuery } from "../common/helpers";

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const MONEY_MSG = "must be a USD amount with at most 2 decimals";
const csv = ({ value }: { value: unknown }) => (typeof value === "string" ? value.split(",").map((s) => s.trim()).filter(Boolean) : value);
const num = ({ value }: { value: unknown }) => (value === "" || value === undefined ? undefined : Number(value));

// ---------------------------------------------------------------- public queries
export class ProductListQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsOptional() @Transform(csv) @IsArray() @IsString({ each: true }) brand?: string[];
  @IsOptional() @Transform(csv) @IsArray() @IsString({ each: true }) size?: string[];
  @IsOptional() @Transform(csv) @IsArray() @IsString({ each: true }) color?: string[];
  @IsOptional() @Transform(num) @Min(0) minPrice?: number;
  @IsOptional() @Transform(num) @Min(0) maxPrice?: number;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(["newest", "price_asc", "price_desc", "featured"]) sort?: string = "newest";
  @IsOptional() @Transform(({ value }) => value === "true" || value === true) @IsBoolean() featured?: boolean;
  @IsOptional() @Transform(({ value }) => value === "true" || value === true) @IsBoolean() inStock?: boolean;
}

export class FiltersQuery {
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsOptional() @IsString() @MaxLength(10) locale?: string;
}

// ---------------------------------------------------------------- admin: translations
export class TranslationDto {
  @IsIn(LOCALE_CODES as string[]) locale: string;
}

export class CategoryTranslationDto extends TranslationDto {
  @IsString() @MinLength(1) @MaxLength(120) name: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() @MaxLength(160) seoTitle?: string;
  @IsOptional() @IsString() @MaxLength(320) seoDescription?: string;
}

export class ProductTranslationDto extends TranslationDto {
  @IsString() @MinLength(1) @MaxLength(200) title: string;
  @IsOptional() @IsString() @MaxLength(400) shortDescription?: string;
  @IsOptional() @IsString() @MaxLength(10000) description?: string;
  @IsOptional() @IsString() @MaxLength(160) seoTitle?: string;
  @IsOptional() @IsString() @MaxLength(320) seoDescription?: string;
}

export class BrandTranslationDto extends TranslationDto {
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
}

export class AttributeTranslationDto extends TranslationDto {
  @IsString() @MinLength(1) @MaxLength(80) name: string;
}

export class AttributeValueTranslationDto extends TranslationDto {
  @IsString() @MinLength(1) @MaxLength(80) label: string;
}

// ---------------------------------------------------------------- admin: categories / brands / attributes
export class CategoryUpsertDto {
  @IsOptional() @IsString() @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/) @MaxLength(80) slug?: string;
  @IsOptional() @IsUUID() parentId?: string | null;
  @IsOptional() @IsString() @MaxLength(500) imageUrl?: string;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() isFeatured?: boolean;
  @IsOptional() @IsInt() featuredSortOrder?: number;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => CategoryTranslationDto) translations: CategoryTranslationDto[];
}

export class BrandUpsertDto {
  @IsString() @MinLength(1) @MaxLength(120) name: string;
  @IsOptional() @IsString() @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/) @MaxLength(80) slug?: string;
  @IsOptional() @IsString() @MaxLength(500) logoUrl?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => BrandTranslationDto) translations?: BrandTranslationDto[];
}

/** PATCH bodies: every field optional (the create DTOs require them). */
export class CategoryUpdateDto extends PartialType(CategoryUpsertDto) {}
export class BrandUpdateDto extends PartialType(BrandUpsertDto) {}

export class AttributeCreateDto {
  @IsString() @Matches(/^[a-z][a-z0-9_]*$/) @MaxLength(40) code: string;
  @IsIn(["SIZE", "COLOR", "TEXT"]) type: string;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => AttributeTranslationDto) translations: AttributeTranslationDto[];
}

export class AttributeValueCreateDto {
  @IsString() @Matches(/^[a-z0-9][a-z0-9_-]*$/) @MaxLength(40) code: string;
  @IsOptional() @Matches(/^#[0-9A-Fa-f]{6}$/) hex?: string;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => AttributeValueTranslationDto) translations: AttributeValueTranslationDto[];
}

// ---------------------------------------------------------------- admin: products / variants
export class VariantAttributeRefDto {
  /** attribute code, e.g. "size" */
  @IsString() attribute: string;
  /** attribute value code, e.g. "m" */
  @IsString() value: string;
}

export class VariantCreateDto {
  @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/) sku: string;
  @IsOptional() @IsString() @MaxLength(64) barcode?: string;
  @Matches(MONEY, { message: `price ${MONEY_MSG}` }) price: string;
  @IsOptional() @Matches(MONEY, { message: `compareAtPrice ${MONEY_MSG}` }) compareAtPrice?: string;
  @IsOptional() @Matches(MONEY, { message: `costPrice ${MONEY_MSG}` }) costPrice?: string;
  @IsOptional() @IsInt() @Min(0) weightGrams?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) stockOnHand?: number;
  @IsOptional() @IsInt() @Min(0) lowStockThreshold?: number;
  @IsOptional() @IsBoolean() trackInventory?: boolean;
  @IsOptional() @IsBoolean() allowBackorder?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => VariantAttributeRefDto) attributes?: VariantAttributeRefDto[];
}

export class VariantUpdateDto {
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/) sku?: string;
  @IsOptional() @IsString() @MaxLength(64) barcode?: string;
  @IsOptional() @Matches(MONEY, { message: `price ${MONEY_MSG}` }) price?: string;
  @IsOptional() @Matches(MONEY, { message: `compareAtPrice ${MONEY_MSG}` }) compareAtPrice?: string | null;
  @IsOptional() @Matches(MONEY, { message: `costPrice ${MONEY_MSG}` }) costPrice?: string | null;
  @IsOptional() @IsInt() @Min(0) weightGrams?: number;
  @IsOptional() @IsInt() @Min(0) lowStockThreshold?: number;
  @IsOptional() @IsBoolean() trackInventory?: boolean;
  @IsOptional() @IsBoolean() allowBackorder?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => VariantAttributeRefDto) attributes?: VariantAttributeRefDto[];
}

export class ProductCreateDto {
  @IsOptional() @IsString() @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/) @MaxLength(100) slug?: string;
  @IsOptional() @IsString() @MaxLength(64) styleCode?: string;
  @IsOptional() @IsUUID() brandId?: string;
  @IsOptional() @IsIn(["DRAFT", "ACTIVE", "ARCHIVED"]) status?: string;
  @IsOptional() @IsBoolean() isFeatured?: boolean;
  @IsArray() @ArrayMinSize(1) @IsUUID(undefined, { each: true }) categoryIds: string[];
  /** which of categoryIds is the primary one (defaults to the first) */
  @IsOptional() @IsUUID() primaryCategoryId?: string;
  /** Must include an `en` translation — it's the fallback for every other language. */
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => ProductTranslationDto) translations: ProductTranslationDto[];
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => VariantCreateDto) variants: VariantCreateDto[];
}

export class ProductUpdateDto {
  @IsOptional() @IsString() @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/) @MaxLength(100) slug?: string;
  @IsOptional() @IsString() @MaxLength(64) styleCode?: string;
  @IsOptional() @IsUUID() brandId?: string | null;
  @IsOptional() @IsIn(["DRAFT", "ACTIVE", "ARCHIVED"]) status?: string;
  @IsOptional() @IsBoolean() isFeatured?: boolean;
  @IsOptional() @IsArray() @ArrayMinSize(1) @IsUUID(undefined, { each: true }) categoryIds?: string[];
  @IsOptional() @IsUUID() primaryCategoryId?: string;
  /** Upserted per locale; locales not listed are left untouched. */
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ProductTranslationDto) translations?: ProductTranslationDto[];
}

export class AdminProductListQuery extends PageQuery {
  @IsOptional() @IsIn(["DRAFT", "ACTIVE", "ARCHIVED"]) status?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() categoryId?: string;
}

export class ImageUploadDto {
  @IsOptional() @IsUUID() variantId?: string;
  @IsOptional() @IsString() @MaxLength(200) alt?: string;
  @IsOptional() @Transform(({ value }) => value === "true" || value === true) @IsBoolean() isPrimary?: boolean;
}

export class ImageUpdateDto {
  @IsOptional() @IsString() @MaxLength(200) alt?: string;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsBoolean() isPrimary?: boolean;
}

export class StockAdjustDto {
  /** signed change, e.g. +24 for a delivery, -2 for damage */
  @IsOptional() @IsInt() @Min(-1_000_000) @Max(1_000_000) delta?: number;
  /** absolute count from a stock-take */
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) set?: number;
  @IsString() @MinLength(3) @MaxLength(200) reason: string;
}
