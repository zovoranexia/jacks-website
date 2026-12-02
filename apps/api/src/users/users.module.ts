import {
  BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module,
  NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from "class-validator";
import { Transform } from "class-transformer";
import { Prisma } from "@jackstl/database";
import { LOCALE_CODES, STAFF_ROLES } from "@jackstl/shared";
import { PrismaService } from "../common/prisma/prisma.module";
import { AuthUser, CurrentUser, Roles } from "../common/decorators";
import { pageArgs, PageQuery, pageMeta } from "../common/helpers";
import { AuthModule } from "../auth/auth.module";
import { AuthService, normalizePhone, publicUser } from "../auth/auth.service";
import { AuditService } from "../audit/audit.module";

// ------------------------------------------------------------------ DTOs
export class UpdateProfileDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80) firstName?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80) lastName?: string;
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @IsOptional() @IsIn(LOCALE_CODES as string[]) preferredLocale?: string;
}

export class AddressDto {
  @IsOptional() @IsString() @MaxLength(40) label?: string;
  @IsString() @MinLength(1) @MaxLength(120) recipientName: string;
  @IsString() @MinLength(6) @MaxLength(32) phone: string;
  @IsUUID() municipalityId: string;
  @IsString() @MinLength(3) @MaxLength(300) addressLine: string;
  @IsOptional() @IsString() @MaxLength(200) landmark?: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}

export class CreateStaffDto {
  @IsEmail() email: string;
  @IsString() @MinLength(10) @MaxLength(128) @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, { message: "Password needs a letter and a number" }) password: string;
  @IsString() @MinLength(1) @MaxLength(80) firstName: string;
  @IsString() @MinLength(1) @MaxLength(80) lastName: string;
  @IsIn([...STAFF_ROLES]) role: string;
}

export class UpdateUserAdminDto {
  @IsOptional() @IsIn(["CUSTOMER", ...STAFF_ROLES]) role?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() @MaxLength(80) firstName?: string;
  @IsOptional() @IsString() @MaxLength(80) lastName?: string;
}

export class UserListQuery extends PageQuery {
  @IsOptional() @IsIn(["CUSTOMER", ...STAFF_ROLES]) role?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(({ value }) => (value === "true" || value === true ? true : value === "false" || value === false ? false : undefined)) isActive?: boolean;
}

// ------------------------------------------------------------------ service
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const data: Prisma.UserUpdateInput = {};
    if (dto.firstName) data.firstName = dto.firstName.trim();
    if (dto.lastName) data.lastName = dto.lastName.trim();
    if (dto.preferredLocale) data.preferredLocale = dto.preferredLocale;
    if (dto.phone !== undefined) {
      const phone = normalizePhone(dto.phone);
      if (!phone) throw new BadRequestException("Invalid phone number");
      const clash = await this.prisma.user.findFirst({ where: { phone, NOT: { id: userId } } });
      if (clash) throw new ConflictException("This phone number is already registered");
      data.phone = phone;
    }
    return publicUser(await this.prisma.user.update({ where: { id: userId }, data }));
  }

  // ---- addresses
  listAddresses(userId: string) {
    return this.prisma.address.findMany({
      where: { userId },
      include: { municipality: { select: { code: true, name: true } } },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
  }

  private async assertMunicipality(id: string) {
    if (!(await this.prisma.municipality.findFirst({ where: { id, isActive: true } }))) throw new BadRequestException("Unknown municipality");
  }

  async createAddress(userId: string, dto: AddressDto) {
    await this.assertMunicipality(dto.municipalityId);
    return this.prisma.$transaction(async (tx) => {
      const count = await tx.address.count({ where: { userId } });
      const makeDefault = dto.isDefault || count === 0;
      if (makeDefault) await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
      return tx.address.create({ data: { ...dto, userId, isDefault: makeDefault } });
    });
  }

  async updateAddress(userId: string, id: string, dto: AddressDto) {
    const existing = await this.prisma.address.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundException("Address not found");
    await this.assertMunicipality(dto.municipalityId);
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) await tx.address.updateMany({ where: { userId, isDefault: true, NOT: { id } }, data: { isDefault: false } });
      return tx.address.update({ where: { id }, data: dto });
    });
  }

  async deleteAddress(userId: string, id: string) {
    const res = await this.prisma.address.deleteMany({ where: { id, userId } });
    if (!res.count) throw new NotFoundException("Address not found");
  }

  // ---- admin
  async list(q: UserListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(q.role ? { role: q.role as never } : {}),
      ...(q.isActive !== undefined ? { isActive: q.isActive } : {}),
      ...(q.q
        ? { OR: [{ email: { contains: q.q, mode: "insensitive" } }, { firstName: { contains: q.q, mode: "insensitive" } }, { lastName: { contains: q.q, mode: "insensitive" } }, { phone: { contains: q.q } }] }
        : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where, skip, take, orderBy: { createdAt: "desc" },
        select: { id: true, email: true, firstName: true, lastName: true, phone: true, role: true, isActive: true, lastLoginAt: true, createdAt: true },
      }),
    ]);
    return { items, meta: pageMeta(total, page, pageSize) };
  }

  async createStaff(dto: CreateStaffDto, actor: AuthUser) {
    const email = dto.email.trim().toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException("Email already in use");
    const user = await this.prisma.user.create({
      data: {
        email, firstName: dto.firstName, lastName: dto.lastName, role: dto.role as never,
        passwordHash: await this.auth.hashPassword(dto.password), emailVerifiedAt: new Date(),
      },
    });
    await this.audit.recordSafe({ actor, action: "user.staff.create", entityType: "User", entityId: user.id, after: { email, role: dto.role } });
    return publicUser(user);
  }

  async updateUser(id: string, dto: UpdateUserAdminDto, actor: AuthUser) {
    const target = await this.prisma.user.findFirst({ where: { id, deletedAt: null } });
    if (!target) throw new NotFoundException("User not found");
    if (id === actor.id && (dto.role && dto.role !== target.role || dto.isActive === false))
      throw new ForbiddenException("You cannot change your own role or deactivate yourself");
    const losesSuper = target.role === "SUPER_ADMIN" && ((dto.role && dto.role !== "SUPER_ADMIN") || dto.isActive === false);
    if (losesSuper && (await this.prisma.user.count({ where: { role: "SUPER_ADMIN", isActive: true, deletedAt: null } })) <= 1)
      throw new ForbiddenException("At least one active SUPER_ADMIN must remain");
    const updated = await this.prisma.user.update({
      where: { id },
      data: { role: dto.role as never, isActive: dto.isActive, firstName: dto.firstName, lastName: dto.lastName },
    });
    if (dto.isActive === false || (dto.role && dto.role !== target.role)) await this.auth.revokeAllSessions(id);
    await this.audit.recordSafe({
      actor, action: dto.role && dto.role !== target.role ? "user.role.change" : "user.update", entityType: "User", entityId: id,
      before: { role: target.role, isActive: target.isActive }, after: { role: updated.role, isActive: updated.isActive },
    });
    return publicUser(updated);
  }
}

// ------------------------------------------------------------------ controllers
@ApiTags("Account")
@ApiBearerAuth()
@Controller("users/me")
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Patch()
  update(@CurrentUser() u: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.users.updateProfile(u.id, dto);
  }

  @Get("addresses")
  addresses(@CurrentUser() u: AuthUser) {
    return this.users.listAddresses(u.id);
  }

  @Post("addresses")
  addAddress(@CurrentUser() u: AuthUser, @Body() dto: AddressDto) {
    return this.users.createAddress(u.id, dto);
  }

  @Patch("addresses/:id")
  editAddress(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body() dto: AddressDto) {
    return this.users.updateAddress(u.id, id, dto);
  }

  @Delete("addresses/:id")
  @HttpCode(204)
  removeAddress(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.users.deleteAddress(u.id, id);
  }
}

@ApiTags("Admin · Users")
@ApiBearerAuth()
@Roles("SUPER_ADMIN")
@Controller("admin/users")
export class AdminUsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@Query() q: UserListQuery) {
    return this.users.list(q);
  }

  @Post()
  create(@Body() dto: CreateStaffDto, @CurrentUser() actor: AuthUser) {
    return this.users.createStaff(dto, actor);
  }

  @Patch(":id")
  update(@Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateUserAdminDto, @CurrentUser() actor: AuthUser) {
    return this.users.updateUser(id, dto, actor);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [MeController, AdminUsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
