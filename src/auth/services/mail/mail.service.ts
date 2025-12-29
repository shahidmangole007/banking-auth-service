import { MailerService } from '@nestjs-modules/mailer';
import { Injectable } from '@nestjs/common';


@Injectable()
export class MailService {
    constructor(private readonly mailerService: MailerService) { }

    async sendEmailOtp(email: string, otp: string) {
        await this.mailerService.sendMail({
            to: email,
            subject: 'Verify Your Account - OTP',
            

            template: '../templates/otp', // matches templates/email/otp.hbs
            context: {          // data passed to template
            companyName: 'MyCompany',
                otp,
            expiry: '10 minutes',
            logoUrl: 'https://compservtech.com/imges/compserv.png',
            },
        });


    }
}
