import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Twilio } from 'twilio';

@Injectable()
export class SmsService {

    private client: Twilio;

    constructor(private readonly configService: ConfigService) {
        this.client = new Twilio(this.configService.get<string>('TWILIO_SID'), this.configService.get<string>('TWILIO_AUTH_TOKEN'))
    }

    async sendMobileOtp(mobile: string, otp: string) {
        await this.client.messages.create({
            // body: `🔐 ${otp} is your ${process.env.COMPANY_NAME} OTP. It will expire in 10 minutes. Do not share this code.`,
            body: `🔐 ${otp} is your ${this.configService.get<string>('COMPANY_NAME')} OTP. It will expire in 10 minutes. Do not share this code.`,
            from:  this.configService.get<string>('TWILIO_PHONE_NUMBER'), // process.env.TWILIO_PHONE_NUMBER,
            to: mobile,
        });



    }
}
