import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { matchesCredentialVersion } from '../crypto/credential-version.js';
import { ErrorCode } from '../errors/error-code.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { allowedBuildingIds } from '../scope/scope.js';
import { TokenService } from '../../modules/auth/token.service.js';
import { type AuthUser, IS_PUBLIC_KEY } from './auth.decorators.js';

const POSITIVE_INT = /^[1-9][0-9]*$/;
const MAX_INT4 = 2147483647; // users.id is a Postgres integer

// AUTH-T1 and CHAT-54 share authentication. The caller supplies transport-specific authorization.
export async function loadAccessActor(
  tokens: TokenService, prisma: Pick<PrismaService, 'user'>, token: string,
): Promise<Omit<AuthUser, 'buildingIds'>> {
  let sub: unknown;
  let credential: unknown;
  try {
    const payload = await tokens.verifyAccessToken(token);
    sub = payload.sub;
    credential = payload.cv;
  } catch {
    throw new UnauthorizedException(ErrorCode.UNAUTHENTICATED);
  }
  if (typeof sub !== 'string' || !POSITIVE_INT.test(sub) || Number(sub) > MAX_INT4) {
    throw new UnauthorizedException(ErrorCode.UNAUTHENTICATED);
  }

  // Role and flags come from the DB, not the token (AUTH-T1, P5).
  const user = await prisma.user.findUnique({
    where: { id: Number(sub) },
    select: { id: true, role: true, mustChangePassword: true, isActive: true, passwordHash: true },
  });
  if (!user?.isActive || !matchesCredentialVersion(credential, user.id, user.passwordHash ?? '')) {
    throw new UnauthorizedException(ErrorCode.UNAUTHENTICATED);
  }
  return { id: user.id, role: user.role, mustChangePassword: user.mustChangePassword };
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, targets)) return true;
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException(ErrorCode.UNAUTHENTICATED);

    const user = await loadAccessActor(this.tokens, this.prisma, token);
    req.user = {
      ...user,
      buildingIds: await allowedBuildingIds(this.prisma, user),
    };
    return true;
  }
}
