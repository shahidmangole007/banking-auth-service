import { Body, Controller, Get, Post, Req, UnauthorizedException, UseGuards, Version } from '@nestjs/common';
import { AuthService } from './auth.service';
import { SignupDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';
import { VerifyOtpDto } from './dto/verifyotp.dto';
const UAParser = require('ua-parser-js')
import * as geoip from 'geoip-lite';


@ApiTags('auth') // Groups endpoints under "auth"
@Controller('auth')
export class AuthController {

    constructor(private readonly authService: AuthService) { }

    @ApiOperation({ summary: 'Register a new user' })
    @ApiResponse({ status: 201, description: 'User registered successfully.' })
    @ApiResponse({ status: 400, description: 'Validation failed.' })
    @ApiResponse({ status: 409, description: 'User already exists.' })
    @Throttle({ default: { limit: 3, ttl: 60 } })
    @Version('1')
    @Post('signup')
    async signUp(@Body() dto: SignupDto, @Req() req: Request) {
        const ip = req.ip;
        const userAgent = req.headers['user-agent'] || '';
        return this.authService.signUp(dto, ip, userAgent);
    }


    @ApiOperation({ summary: 'Verify Mobile Number' })
    @ApiResponse({ status: 201, description: 'Mobile Number verified successfully.' })
    @ApiResponse({ status: 400, description: 'Invalid OTP or Expired' })
    @Throttle({ default: { limit: 3, ttl: 60 } })
    @Version('1')
    @Post('verify-mobile')
    async verifyMobile(@Body() dto: VerifyOtpDto) {
        return this.authService.verifyMobile(dto)
    }

    @ApiOperation({ summary: 'Verify Email' })
    @ApiResponse({ status: 201, description: 'Email verified successfully.' })
    @ApiResponse({ status: 400, description: 'Invalid OTP or Expired' })
    @Throttle({ default: { limit: 3, ttl: 60 } })
    @Version('1')
    @Post('verify-email')
    async verifyEmail(@Body() dto: VerifyOtpDto) {
        return this.authService.verifyEmail(dto)
    }


    @ApiOperation({ summary: 'Resend Otp' })
    @ApiResponse({ status: 201, description: 'OTP send successfully' })
    @ApiResponse({ status: 400, description: 'failed to send OTP' })
    @Throttle({ default: { limit: 3, ttl: 60 } })
    @Version('1')
    @Post('resend-otp')
    async resendOtp(@Body() dto: VerifyOtpDto) {
        return this.authService.verifyEmail(dto)
    }



    @ApiOperation({ summary: 'Login with email & password' })
    @ApiResponse({ status: 200, description: 'Returns access token.' })
    @Throttle({ default: { limit: 2, ttl: 60 } })
    @Post('login')
    login(@Body() dto: LoginDto, @Req() req: Request) {
        const ip = req.ip;
        const userAgent = req.headers['user-agent'] || '';
        const geo = geoip.lookup(req.ip);
        const location = geo ? `${geo.city}, ${geo.country}` : 'Unknown';
        const parser = new UAParser(req.headers['user-agent']);
        const result = parser.getResult();
        const deviceType = result.device.type || 'Unknown Device';
        const deviceVendor = result.device.vendor || '';
        const deviceModel = result.device.model || '';
        const device = [deviceVendor, deviceModel, deviceType].filter(Boolean).join(' ').trim() || 'Unknown Device';
        const os = `${result.os.name} ${result.os.version}`.trim();
        const browser = `${result.browser.name} ${result.browser.version}`.trim();
        const deviceName = `${device} (${browser} on ${os})`;
        // npm install node-device-detector --save
        return this.authService.login(dto, ip, userAgent, location, deviceName);

    }


    @ApiOperation({ summary: 'Refresh access token using refresh token' })
    @ApiResponse({ status: 200, description: 'Returns new access token and rotated refresh token.' })
    @Post('refresh')
    async refresh(@Body('refreshToken') refreshToken: string, @Req() req) {
        const ip = req.ip;
        const userAgent = req.headers['user-agent'] || '';
        return this.authService.refresh(refreshToken, ip, userAgent);
    }


    @ApiOperation({ summary: 'Logout from current session' })
    @ApiResponse({ status: 200, description: 'User logged out successfully' })
    @UseGuards(AuthGuard('jwt'))
    @Post('logout')
    async logout(
        @Req() req,
        @Body('refreshToken') refreshToken: string,
    ) {
        if (!refreshToken) {
            throw new UnauthorizedException('Refresh token required');
        }

        const accessToken = req.headers['authorization']?.replace('Bearer ', '');
        const userId = req.user.sub;

        return this.authService.logout(refreshToken, accessToken);
    }

    @ApiOperation({ summary: 'Logout from all sessions (all devices)' })
    @ApiResponse({ status: 200, description: 'User logged out from all sessions' })
    @UseGuards(AuthGuard('jwt'))
    @Post('logout/all')
    async logoutAll(@Req() req,
        @Body('refreshToken') refreshToken: string,
    ) {


        if (!refreshToken) {
            throw new UnauthorizedException('Refresh token required');
        }

        const accessToken = req.headers['authorization']?.replace('Bearer ', '');
        
        return this.authService.logoutAll( refreshToken , accessToken);
    }



}
