import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import Redis from 'ioredis';
import { LoggerModule } from 'nestjs-pino';
import { MailerModule } from '@nestjs-modules/mailer';
import { join } from 'path';
import { HandlebarsAdapter } from '@nestjs-modules/mailer/dist/adapters/handlebars.adapter';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { } from '@nestjs/microservices';




@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get<string>('DATABASE_HOST'),
        port: 5432,
        username: configService.get<string>('DATABASE_USER'),
        password: configService.get<string>('DATABASE_PASSWORD'),
        database: configService.get<string>('DATABASE_NAME'),
        autoLoadEntities: true,
        synchronize: true,
      }),
    }),

    ThrottlerModule.forRootAsync({
      useFactory: () => ({
        throttlers: [{ ttl: 60, limit: 10 }],
        storage: new ThrottlerStorageRedisService(new Redis({
          host: process.env.REDIS_HOST || 'localhost',
          port: parseInt(process.env.REDIS_PORT || '', 10)
        }))
      })
    }),

    LoggerModule.forRoot({
      pinoHttp: {
        autoLogging: false,
        // serializers: {
        //   req : (req)=> ({ method : req.method , url : req.url}),
        //   res : (res)=> ({ statusCode : res.statusCode})
        // },
        level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
        transport:
          process.env.NODE_ENV !== 'production'
            ? {
              target: 'pino-pretty',
              options: { colorize: true },
            }
            : undefined,
      },
    }),

    MailerModule.forRoot({
      transport: {
        host: process.env.SMTP_HOST, // your SMTP host
        port: process.env.SMTP_PORT,
        secure: false, // true for 465
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      },
      defaults: {
        from: '"MyCompany Support" <shahidmangole7864@gmail.com>',
      },
      template: {
        dir: join(process.cwd(), 'src/auth/services/mail/templates'),
        adapter: new HandlebarsAdapter(),
        options: {
          strict: true
        }
      }
    }),




    AuthModule,
  ],
  exports : []
})
export class AppModule { }
