import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { User } from './entity/user.entity';
import { RedisModule } from './redis/redis.provider';
import { JwtStrategy } from './strategies/jwt.strategy';
import { AuditLog } from './entity/audit-log.entity';
import { RefreshToken } from './entity/refresh-token.entity';
import { MailService } from './services/mail/mail.service';
import { SmsService } from './services/sms/sms.service';
import { ClientsModule, Transport } from '@nestjs/microservices';

@Module({

  imports: [

    TypeOrmModule.forFeature([User , AuditLog , RefreshToken ]),

    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: configService.get<string>('JWT_EXPIRATION') },

      })
    }),

        ClientsModule.register([
      {
        name: 'AUTH_KAFKA_SERVICE',
        transport: Transport.KAFKA,
        options: {
          client: { brokers: ['localhost:9092'] }
        } 
      }
    ]),
    RedisModule  
  ],
  controllers: [AuthController],
  providers: [AuthService , JwtStrategy , MailService , SmsService],
  exports : []
})
export class AuthModule { }


  