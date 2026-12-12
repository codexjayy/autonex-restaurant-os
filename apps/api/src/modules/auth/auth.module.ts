import { Module, forwardRef } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TablesModule } from '../tables/tables.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { ManagerApprovalService } from './manager-approval.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { UsersController } from './users.controller';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({}),
    forwardRef(() => TablesModule),
  ],
  controllers: [AuthController, UsersController],
  providers: [AuthService, JwtStrategy, ManagerApprovalService],
  exports: [AuthService, JwtModule, PassportModule, JwtStrategy, ManagerApprovalService],
})
export class AuthModule {}
