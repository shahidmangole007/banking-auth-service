import { ApiProperty } from "@nestjs/swagger";
import { IS_STRONG_PASSWORD, IsEmail, IsMobilePhone, IsOptional, IsString, IsStrongPassword, Length, Matches, MinLength } from "class-validator";

export class SignupDto {
    

    @ApiProperty({ example: 'johndoe@gmail.com' })
    @IsOptional()
    @IsEmail({}, {message : 'Invalid email format'})
    email?:string


    @ApiProperty({example : '7785749612'})
    @IsOptional()
    @IsString()
    @Matches(/^[0-9]{10,15}$/ , { message : 'Invalid mobile phone number'} )
    mobile?:string


    @ApiProperty({example : 'John@1234'})
    @IsString()
    @IsStrongPassword()
    @Length(8 , 64)
    password : string

    @ApiProperty({ example : 'John'} )
    @IsString()
    firstName: string;

    @ApiProperty({ example : 'Doe'} )
    @IsString()
    lastName: string;

}