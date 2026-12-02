import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { MustChangePasswordGuard } from '../../common/guards/must-change-password.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { AuditModule } from '../audit/audit.module.js';
import { AccountsController } from './accounts.controller.js';
import { AccountsService } from './accounts.service.js';
import { MailerModule } from '../mailer/mailer.module.js';
import { GoogleService } from './google.service.js';
import { OtpService } from './otp.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { ManagersController } from './managers.controller.js';
import { ManagersService } from './managers.service.js';
import { TokenService } from './token.service.js';

@Module({
  imports: [JwtModule.register({}), AuditModule, MailerModule],
  exports: [TokenService],
  controllers: [AuthController, ManagersController, AccountsController],
  providers: [
    TokenService,
    OtpService,
    GoogleService,
    AuthService,
    ManagersService,
    AccountsService,
    // Order matters: authenticate, then password-change check, then role check.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: MustChangePasswordGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AuthModule {}
