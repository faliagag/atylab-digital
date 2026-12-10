import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AccessService } from './access.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthGuard } from './guards/auth.guard';
import { CsrfGuard } from './guards/csrf.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';

@Global()
@Module({
  imports: [JwtModule.register({ signOptions: { algorithm: 'HS256', issuer: 'atylab-digital' } })],
  controllers: [AuthController],
  providers: [
    AuthService,
    AccessService,
    PasswordService,
    SessionService,
    AuthGuard,
    CsrfGuard,
    PermissionsGuard,
  ],
  exports: [AccessService, PasswordService, SessionService, AuthGuard, CsrfGuard, PermissionsGuard],
})
export class AuthModule {}
