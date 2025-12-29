import { IsString, IsUUID, Length } from "class-validator";

export  class VerifyOtpDto{

    @IsString()
    @IsUUID()
    userId : string;


    @IsString()
    @Length(6)
    otp : string
}