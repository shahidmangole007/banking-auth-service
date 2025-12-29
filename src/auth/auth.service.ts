import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, InternalServerErrorException, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { SignupDto } from './dto/signup.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from './entity/user.entity';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt'
import * as crypto from 'crypto';
import { LoginDto } from './dto/login.dto';
import Redis from 'ioredis';
import { LOCK_TIME_SECONDS, MAX_FAILED_ATTEMPTS, REFRESH_TTL_SECONDS } from './constants/auth.constants';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import { AuditLog } from './entity/audit-log.entity';
import { MailService } from './services/mail/mail.service';
import { SmsService } from './services/sms/sms.service';
import { VerifyOtpDto } from './dto/verifyotp.dto';
import { RefreshToken } from './entity/refresh-token.entity';
import { ClientKafka } from '@nestjs/microservices';

@Injectable()
export class AuthService implements OnModuleInit {

    constructor(
        @Inject('AUTH_KAFKA_SERVICE') private kafkaClient: ClientKafka,
        @Inject('REDIS_CLIENT') private redis: Redis,
        private readonly config: ConfigService,
        private jwtService: JwtService,
        private readonly logger: PinoLogger,
        private readonly mailService: MailService,
        private readonly smsService: SmsService,
        @InjectRepository(User) private readonly userRepo: Repository<User>,
        @InjectRepository(AuditLog) private readonly auditLogRepo: Repository<AuditLog>,
        @InjectRepository(RefreshToken) private readonly RefreshTokenRepo: Repository<RefreshToken>
    ) {
        this.logger.setContext(AuthService.name)
    }

    async onModuleInit() {
        await this.kafkaClient.connect()
    }


    private hashToken(token: string) {
        return crypto.createHash('sha256').update(token).digest('hex');
    }

    private userKey(userId: string) {
        return `auth:user:${userId}`;
    }

    private failKey(userId: string) {
        return `auth:fail:${userId}`;
    }

    private lockKey(userId: string) {
        return `auth:lock:${userId}`;
    }

    private refreshKey(userId: string) {
        return `auth:refresh:${userId}`;
    }



    private async safeEmit(){
        
    }



    async signUp(dto: SignupDto, ip?: string, userAgent?: string) {
        if (!dto.email && !dto.mobile) {
            this.logger.warn('Signup failed : email or mobile missing', dto)
            throw new BadRequestException('Either email or mobile must be provided');
        }

        if (dto.email) {
            const existing = await this.userRepo.findOne({ where: { email: dto.email } });
            if (existing) {
                this.logger.warn('Signup failed: user email already exists', { dto });
                throw new ConflictException('Email already in use')
            }
        }

        if (dto.mobile) {
            const existing = await this.userRepo.findOne({ where: { mobile: dto.mobile } });
            if (existing) {
                this.logger.warn('Signup failed: user mobile number already exists', { dto });
                throw new ConflictException('Mobile already in use')
            }
        }

        const passwordHash = await bcrypt.hash(dto.password, 10)
        const user = this.userRepo.create({
            email: dto.email,
            mobile: dto.mobile,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            roles: ['CUSTOMER'],
            kycStatus: 'PENDING',
            userStatus: 'INACTIVE'

        })

        await this.userRepo.save(user);
        this.logger.info({ userId: user.id }, 'User created')

        const otp = this.generateOtp();


        const key = dto.email ? `otp:email:${user.id}` : `otp:mobile:${user.id}`;
        const message = dto.email ? 'email' : 'mobile';
        await this.redis.set(key, otp, 'EX', 10 * 60);

        if (message == "email") {
            await this.mailService.sendEmailOtp(user.email, otp);
        } else if (message == 'mobile') {
            // await this.smsService.sendMobileOtp(`+91${user.mobile}`, otp)
        }
  

        const audit = this.auditLogRepo.create({
            user: user,
            action: 'SIGNUP',
            ip: ip,
            userAgent: userAgent

        })

        await this.auditLogRepo.save(audit);
        this.logger.info({ userId: user.id }, 'Audit log saved for SIGNUP')


        const event = {
            userId: user.id,
            email: user.email,
            mobile: user.mobile,
            firstName: user.firstName,
            lastName: user.lastName,
            createdAt: new Date(),
        }

        try {
            this.kafkaClient.emit('user.created', event)
        } catch (error) {
            this.logger.error({ userId: user.id, error }, 'Kafka emit failed for user.created')
            const failedEventKey = 'kafka:retry:user-created';
            this.redis.rpush(failedEventKey, JSON.stringify(event))
        }

        return {
            id: user.id,
            email: user.email,
            mobile: user.mobile,
            firstName: user.firstName,
            lastName: user.lastName,
            message: `Check your ${message} ending with ****${message == 'email' ? dto.email?.split('@')  : dto.mobile?.slice(6,11)} for OTP to verify account.`
        };

    }

    async verifyMobile(dto: VerifyOtpDto) {
        try {
            const key = `otp:mobile:${dto.userId}`;
            const storedOtp = await this.redis.get(key);
            if (!storedOtp) throw new BadRequestException('OTP expired');
            if (storedOtp !== dto.otp) throw new BadRequestException('Invalid OTP');
            await this.userRepo.update(dto.userId, { isVerified: true });
            await this.redis.del(key);
            return { message: 'Mobile number verified successfully' };
        } catch (e) {
            throw new BadRequestException('Internal Server Error')
        }
    }

    async verifyEmail(dto: VerifyOtpDto) {
        const key = `otp:email:${dto.userId}`;
        const storedOtp = await this.redis.get(key);
        if (!storedOtp) throw new BadRequestException('OTP expired');
        if (storedOtp !== dto.otp) throw new BadRequestException('Invalid OTP');
        await this.userRepo.update(dto.userId, { isVerified: true });
        await this.redis.del(key);
        return { message: 'Email verified successfully' };
    }

    generateOtp(length = 6) {
        const digits = '1234567890'
        let otp = '';
        for (let i = 0; i < length; i++) {
            otp += digits[Math.floor(Math.random() * digits.length)];
        }
        return otp;
    }

    async login(
        dto: LoginDto,
        ip?: string,
        userAgent?: string,
        location?: string,
        deviceName?: string,
    ) {
        
        const user = await this.userRepo.findOne({
            where: dto.email ? { email: dto.email } : { mobile: dto.mobile },
        });
        if (!user) throw new UnauthorizedException('Invalid credentials');

        if(user.userStatus == 'INACTIVE') throw new ForbiddenException('Account not Activated')
        const userId = user.id;



        // 2️⃣ Check account lock
        const lockKey = this.lockKey(userId);
        const failKey = this.failKey(userId);
        const isLocked = await this.redis.get(lockKey);
        if (isLocked) throw new ForbiddenException('Account temporarily locked due to failed attempts');

        // 3️⃣ Validate password
        const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
        if (!isPasswordValid) {
            const fails = await this.redis.incr(failKey);
            if (fails === 1) await this.redis.expire(failKey, LOCK_TIME_SECONDS);
            if (fails >= MAX_FAILED_ATTEMPTS) {
                await this.redis.set(lockKey, '1', 'EX', LOCK_TIME_SECONDS);
                throw new ForbiddenException('Too many failed attempts. Account temporarily locked.');
            }
            throw new UnauthorizedException('Invalid credentials');
        }

        // 4️⃣ Clear failed counters
        await this.redis.del(failKey);
        await this.redis.del(lockKey);

        // 5️⃣ Enforce max active sessions
        const MAX_ACTIVE_SESSIONS = 3;
        const activeSessions = await this.RefreshTokenRepo.count({ where: { user: { id: userId }, revoked: false } });



        if (activeSessions >= MAX_ACTIVE_SESSIONS) {
            const oldestSession = await this.RefreshTokenRepo.findOne({
                where: { user: { id: userId }, revoked: false },
                order: { createdAt: 'ASC' },
            });
            if (oldestSession) await this.RefreshTokenRepo.delete({ id: oldestSession.id });
        }

        // 6️⃣ Create access token
        const payload = { sub: user.id, roles: user.roles, email: user.email ?? null };
        const accessToken = await this.jwtService.signAsync(payload, {
            secret: process.env.JWT_ACCESS_SECRET,
            expiresIn: '15m',
        });

        // 7️⃣ Create refresh token
        const jti = crypto.randomUUID();
        const refreshPayload = { sub: user.id, roles: user.roles, jti };
        const refreshToken = await this.jwtService.signAsync(refreshPayload, {
            secret: process.env.JWT_REFRESH_SECRET,
            expiresIn: '7d',
        });

        const hashedRefresh = this.hashToken(refreshToken);
        const deviceId = crypto.randomUUID();

        // 8️⃣ Save refresh token
        const refreshEntity = this.RefreshTokenRepo.create({
            tokenHash: hashedRefresh,
            expiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
            revoked: false,
            user: user,
            ip: ip ?? '',
            userAgent: userAgent ?? '',
            deviceName: deviceName ?? '',
            location: location ?? '',
            jti,
            deviceId,

        });
        await this.RefreshTokenRepo.save(refreshEntity);

        await this.redis.set(`refresh:${user.id}:${jti}`, hashedRefresh, 'EX', REFRESH_TTL_SECONDS);

        return { accessToken, refreshToken, deviceId };
    }




    async refresh(oldRefreshToken: string, ip?: string, userAgent?: string) {
        // 1️⃣ Verify token signature
        let payload: any;
        try {
            payload = await this.jwtService.verifyAsync(oldRefreshToken, {
                secret: process.env.JWT_REFRESH_SECRET,
            });
        } catch (err) {
            this.logger.warn('Invalid refresh token signature', err);
            throw new UnauthorizedException('Invalid refresh token');
        }

        const userId = payload.sub;
        const jti = payload.jti;

        // 2️⃣ Fetch stored metadata from Redis hash for multi-device
        const stored = await this.redis.hget(this.refreshKey(userId), jti);
        if (!stored) {
            this.logger.warn({ userId, jti }, 'Refresh token not found or revoked');
            throw new UnauthorizedException('Refresh token invalid');
        }

        let meta;
        try {
            meta = JSON.parse(stored);
        } catch {
            this.logger.error({ userId, jti }, 'Invalid JSON in refresh token metadata');
            throw new UnauthorizedException('Invalid refresh token');
        }

        // 3️⃣ Compare hashed token
        const incomingHash = this.hashToken(oldRefreshToken);
        if (incomingHash !== meta.tokenHash) {
            this.logger.warn({ userId, jti }, 'Refresh token mismatch - possible reuse or theft');
            // revoke this token
            await this.redis.hdel(this.refreshKey(userId), jti);
            throw new UnauthorizedException('Refresh token invalid');
        }

        // 4️⃣ Rotate: generate new tokens
        const newJti = crypto.randomUUID();
        const newAccess = await this.jwtService.signAsync(
            { sub: userId, roles: payload.roles },
            { secret: process.env.JWT_ACCESS_SECRET, expiresIn: '15m' }
        );
        const newRefresh = await this.jwtService.signAsync(
            { sub: userId, roles: payload.roles, jti: newJti },
            { secret: process.env.JWT_REFRESH_SECRET, expiresIn: '7d' }
        );

        const newHash = this.hashToken(newRefresh);
        const newMeta = {
            tokenHash: newHash,
            issuedAt: Date.now(),
            expiresAt: Date.now() + REFRESH_TTL_SECONDS * 1000,
            ip: ip || meta.ip,
            userAgent: userAgent || meta.userAgent,
            jti: newJti,
        };

        // 5️⃣ Store new refresh token separately in Redis hash
        await this.redis.hset(this.refreshKey(userId), newJti, JSON.stringify(newMeta));
        await this.redis.expire(this.refreshKey(userId), REFRESH_TTL_SECONDS);

        // 6️⃣ Delete old refresh token (rotation)
        await this.redis.hdel(this.refreshKey(userId), jti);

        this.logger.info({ userId, oldJti: jti, newJti }, 'Refresh token rotated');

        return { accessToken: newAccess, refreshToken: newRefresh };
    }


    async logout(refreshToken: string, accessToken: string) {
        // 1 Verify refresh token
        let payload: any;
        try {
            payload = await this.jwtService.verifyAsync(refreshToken, { secret: process.env.JWT_REFRESH_SECRET });
        } catch {
            throw new UnauthorizedException('Invalid refresh token');
        }

        const userId = payload.sub;
        const jti = payload.jti;

        if (!userId || !jti) throw new UnauthorizedException('Invalid token payload');

        // 2 Delete refresh token using QueryBuilder (TypeScript-safe)
        await this.RefreshTokenRepo.createQueryBuilder()
            .delete()
            .from(RefreshToken)
            .where("userId = :userId AND jti = :jti", { userId, jti })
            .execute();

        // 3️ Optional: blacklist access token
        if (accessToken) {
            const blackKey = `blacklist:${this.hashToken(accessToken)}`;
            await this.redis.set(blackKey, '1', 'EX', 15 * 60);
        }

        return { success: true, message: 'Logged out from this session' };
    }


    async logoutAll(refreshToken: string, accessToken: string) {

        // 1 Verify refresh token
        let payload: any;
        try {
            payload = await this.jwtService.verifyAsync(refreshToken, { secret: process.env.JWT_REFRESH_SECRET });
        } catch {
            throw new UnauthorizedException('Invalid refresh token');
        }

        const userId = payload.sub;
        const jti = payload.jti;

        if (!userId || !jti) throw new UnauthorizedException('Invalid token payload');


        if (!userId) throw new UnauthorizedException('Invalid user');

        // Delete all refresh tokens using QueryBuilder (TypeScript-safe)
        await this.RefreshTokenRepo.createQueryBuilder()
            .delete()
            .from(RefreshToken)
            .where("userId = :userId", { userId })
            .execute();

        // Delete all Redis session keys for this user (optional)
        const keys = await this.redis.keys(`refresh:${userId}:*`);
        if (keys.length > 0) await this.redis.del(...keys);

        return { success: true, message: 'Logged out from all devices' };
    }







}
