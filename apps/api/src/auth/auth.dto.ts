import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import { LOCALE_CODES } from "@jackstl/shared";

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).+$/;
const PASSWORD_MSG = "Password must be at least 8 characters and contain a letter and a number";

export class RegisterDto {
  @IsEmail() @MaxLength(254) email: string;
  @IsString() @MinLength(8) @MaxLength(128) @Matches(PASSWORD_RULE, { message: PASSWORD_MSG }) password: string;
  @IsString() @MinLength(1) @MaxLength(80) firstName: string;
  @IsString() @MinLength(1) @MaxLength(80) lastName: string;
  /** Timor-Leste mobile (e.g. +670 7712 3456) or any E.164 number */
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @IsOptional() @IsIn(LOCALE_CODES as string[]) preferredLocale?: string;
}

export class LoginDto {
  @IsEmail() email: string;
  @IsString() @MinLength(1) @MaxLength(128) password: string;
}

export class RefreshDto {
  /** Optional: the refresh cookie is used when omitted. */
  @IsOptional() @IsString() refreshToken?: string;
}

export class ForgotPasswordDto {
  @IsEmail() email: string;
}

export class ResetPasswordDto {
  @IsString() @MinLength(20) @MaxLength(200) token: string;
  @IsString() @MinLength(8) @MaxLength(128) @Matches(PASSWORD_RULE, { message: PASSWORD_MSG }) password: string;
}

export class ChangePasswordDto {
  @IsString() @MinLength(1) @MaxLength(128) currentPassword: string;
  @IsString() @MinLength(8) @MaxLength(128) @Matches(PASSWORD_RULE, { message: PASSWORD_MSG }) newPassword: string;
}
