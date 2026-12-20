import { IsIn, IsOptional, IsString, MinLength, IsInt, Min, Max, Matches, MaxLength } from 'class-validator';
export class CognitoLoginDto {
  @IsString() @MinLength(20) idToken: string;
  @IsOptional() @IsIn(['LOGIN', 'PREVIEW', 'REGISTER']) intent?: 'LOGIN' | 'PREVIEW' | 'REGISTER';
  @IsOptional() @IsIn(['CUSTOMER', 'TAILOR']) role?: 'CUSTOMER' | 'TAILOR';
  @IsOptional() @IsString() @MaxLength(120) fullName?: string;
  @IsOptional() @Matches(/^\+[1-9]\d{7,14}$/) phoneNumber?: string;
  @IsOptional() @IsString() @MaxLength(120) shopName?: string;
  @IsOptional() @IsInt() @Min(0) @Max(80) experience?: number;
  @IsOptional() @IsString() @MaxLength(180) specialization?: string;
}
