import { localeOf } from '../../common/i18n/locale.js';
import { Body, Controller, Get, Headers, HttpCode, Ip, Patch, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  AllowPasswordChangeRequired,
  type AuthUser,
  CurrentUser,
  Public,
  Roles,
} from '../../common/guards/auth.decorators.js';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  GoogleCompleteDto,
  GoogleLinkDto,
  DeleteMeDto,
  GoogleLoginDto,
  LoginCodeDto,
  LoginCodeVerifyDto,
  LoginDto,
  RegisterDto,
  ResendCodeDto,
  ResetPasswordDto,
  UpdateMeDto,
  VerifyEmailDto,
} from './dto/auth.dto.js';
import { AuthService, type IssuedSession, type Me } from './auth.service.js';

export const REFRESH_COOKIE = 'rt';

// Same options for set and clear, or the browser keeps the old cookie.
const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/api/v1/auth',
});

// cookie-parser can turn a "j:" cookie into an object; only a string is a token.
const refreshCookie = (req: Request): string | undefined => {
  const value: unknown = req.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' ? value : undefined;
};

// remember = persistent cookie until the session expires; otherwise a browser-session cookie.
const setRefreshCookie = (res: Response, s: IssuedSession): void => {
  res.cookie(REFRESH_COOKIE, s.token, s.remember ? { ...cookieOptions(), expires: s.expiresAt } : cookieOptions());
};

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @HttpCode(200)
  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ accessToken: string; user: Me }> {
    const { accessToken, user, session } = await this.auth.login(dto, userAgent, ip);
    setRefreshCookie(res, session);
    return { accessToken, user };
  }

  // AUTH-17, AUTH-18: logged in (cookie as login) or asked to finish the profile; never both.
  @Public()
  @HttpCode(200)
  @Post('google')
  async google(
    @Body() dto: GoogleLoginDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ status: 'LOGGED_IN'; accessToken: string; user: Me } | { status: 'NEEDS_PROFILE'; signupToken: string; email: string; fullName: string | null }> {
    const result = await this.auth.loginWithGoogle(dto, userAgent, ip);
    if (result.status === 'NEEDS_PROFILE') return result;
    setRefreshCookie(res, result.session);
    return { status: 'LOGGED_IN', accessToken: result.accessToken, user: result.user };
  }

  // AUTH-18. Locale from Accept-Language, as register.
  @Public()
  @HttpCode(200)
  @Post('google/complete')
  async googleComplete(
    @Body() dto: GoogleCompleteDto,
    @Req() req: Request,
    @Headers('user-agent') userAgent: string | undefined,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ accessToken: string; user: Me }> {
    const { accessToken, user, session } = await this.auth.completeGoogleSignup(dto, localeOf(req), userAgent, ip);
    setRefreshCookie(res, session);
    return { accessToken, user };
  }

  // AUTH-20
  @Roles('TENANT', 'GUEST')
  @HttpCode(200)
  @Post('me/google/link')
  linkGoogle(@CurrentUser() user: AuthUser, @Body() dto: GoogleLinkDto, @Ip() ip: string): Promise<Me> {
    return this.auth.linkGoogle(user, dto, ip);
  }

  @Roles('TENANT', 'GUEST')
  @HttpCode(200)
  @Post('me/google/unlink')
  unlinkGoogle(@CurrentUser() user: AuthUser, @Ip() ip: string): Promise<Me> {
    return this.auth.unlinkGoogle(user, ip);
  }

  // AUTH-22: a guest deletes its own account; the FE logs out afterwards.
  @Roles('GUEST')
  @HttpCode(200)
  @Post('me/delete')
  async deleteMe(
    @CurrentUser() user: AuthUser,
    @Body() dto: DeleteMeDto,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<null> {
    await this.auth.deleteMe(user, dto, ip);
    res.clearCookie(REFRESH_COOKIE, cookieOptions());
    return null;
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ accessToken: string }> {
    const { accessToken, session } = await this.auth.refresh(refreshCookie(req), userAgent);
    setRefreshCookie(res, session);
    return { accessToken };
  }

  @Public()
  @HttpCode(200)
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<null> {
    await this.auth.logout(refreshCookie(req));
    res.clearCookie(REFRESH_COOKIE, cookieOptions());
    return null;
  }

  // AUTH-11. Locale from Accept-Language (owner 12/11/2026, LOC-02): "en" -> en, anything else -> vi.
  @Public()
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Ip() ip: string,
  ): Promise<null> {
    await this.auth.register(dto, localeOf(req), ip);
    return null;
  }

  // AUTH-12: verified and logged in, same reply and cookie as login.
  @Public()
  @HttpCode(200)
  @Post('verify-email')
  async verifyEmail(
    @Body() dto: VerifyEmailDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ accessToken: string; user: Me }> {
    const { accessToken, user, session } = await this.auth.verifyEmail(dto, userAgent);
    setRefreshCookie(res, session);
    return { accessToken, user };
  }

  // AUTH-21: always 200 with no body.
  @Public()
  @HttpCode(200)
  @Post('login-code')
  loginCode(@Body() dto: LoginCodeDto, @Ip() ip: string): null {
    this.auth.sendLoginCode(dto, ip);
    return null;
  }

  @Public()
  @HttpCode(200)
  @Post('login-code/verify')
  async loginCodeVerify(
    @Body() dto: LoginCodeVerifyDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ accessToken: string; user: Me }> {
    const { accessToken, user, session } = await this.auth.loginWithCode(dto, userAgent);
    setRefreshCookie(res, session);
    return { accessToken, user };
  }

  @Public()
  @HttpCode(200)
  @Post('resend-code')
  resendCode(@Body() dto: ResendCodeDto, @Ip() ip: string): null {
    this.auth.resendCode(dto, ip);
    return null;
  }

  @Roles('BOSS', 'MANAGER', 'TENANT', 'GUEST')
  @AllowPasswordChangeRequired()
  @Get('me')
  me(@CurrentUser() user: AuthUser): Promise<Me> {
    return this.auth.getMe(user.id);
  }

  @Roles('BOSS', 'MANAGER', 'TENANT', 'GUEST')
  @Patch('me')
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto): Promise<Me> {
    return this.auth.updateMe(user, dto);
  }

  @Roles('BOSS', 'MANAGER', 'TENANT', 'GUEST')
  @AllowPasswordChangeRequired()
  @HttpCode(200)
  @Post('change-password')
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Ip() ip: string,
  ): Promise<null> {
    await this.auth.changePassword(user, dto, refreshCookie(req), ip);
    return null;
  }

  @Public()
  @HttpCode(200)
  @Post('forgot-password')
  async forgotPassword(@Body() dto: ForgotPasswordDto): Promise<null> {
    await this.auth.forgotPassword(dto);
    return null;
  }

  @Public()
  @HttpCode(200)
  @Post('reset-password')
  async resetPassword(@Body() dto: ResetPasswordDto, @Ip() ip: string): Promise<null> {
    await this.auth.resetPassword(dto, ip);
    return null;
  }
}
