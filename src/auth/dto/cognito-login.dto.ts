import { NormalizeServices, NormalizeSkills } from '../../selections';
import {
  ArrayMaxSize as SelectionCount,
  MaxLength as SelectionLimit,
  Matches as ValidSelection,
} from 'class-validator';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  Matches as ServiceName,
  MaxLength as ServiceLength,
} from 'class-validator';
import { StyleAudience } from '../../generated/prisma/enums';
import { IsIn, IsOptional, IsString, MinLength, IsInt, Min, Max, Matches, MaxLength } from 'class-validator';
export class CognitoLoginDto {
  @IsString() @MinLength(20) idToken: string;
  @IsOptional() @IsIn(['LOGIN', 'PREVIEW', 'REGISTER']) intent?: 'LOGIN' | 'PREVIEW' | 'REGISTER';
  @IsOptional() @IsIn(['CUSTOMER', 'TAILOR']) role?: 'CUSTOMER' | 'TAILOR';
  @IsOptional() @IsString() @MaxLength(120) fullName?: string;
  @IsOptional() @Matches(/^\+[1-9]\d{7,14}$/) phoneNumber?: string;
  @IsOptional() @IsString() @MaxLength(120) shopName?: string;
  @IsOptional() @IsInt() @Min(0) @Max(80) experience?: number;
  @IsOptional() @IsString() @NormalizeSkills() @SelectionLimit(500) specialization?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ArrayUnique()
  @IsEnum(StyleAudience, { each: true })
  audiences?: StyleAudience[];
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ArrayUnique()
  @ServiceName(/\S/, { each: true })
  @ServiceLength(90, { each: true })
  @NormalizeServices()
  @SelectionCount(60)
  @SelectionLimit(90, { each: true })
  @ValidSelection(/^[^\p{Cc}]+$/u, { each: true })
  categories?: string[];
}
