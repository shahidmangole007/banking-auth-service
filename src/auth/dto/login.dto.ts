import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, isEmail, IsMobilePhone, IsOptional, IsString, isString } from "class-validator";

export class LoginDto {

    @ApiProperty({example : 'Johndoe@@gmail.com'})
    @IsOptional()
    @IsString()
    @IsEmail({}, { message: 'Invalid email format' })
    email?: string;


    @ApiProperty({example : '7748796854'})
    @IsOptional()
    @IsString()
    @IsMobilePhone('en-IN' , {} , { message : 'Invalid mobile phone number'})
    mobile?:string;


    @ApiProperty({example : 'John@1234'})
    @IsString()
    password: string;
}