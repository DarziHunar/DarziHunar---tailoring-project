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
import { IsEmail, IsIn, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';

export class SignupDto {
  @IsString()
  @MinLength(2)
  fullName: string;

  @IsEmail()
  email: string;

  @IsOptional()
  @IsString()
  phoneNumber?: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsOptional()
  @IsIn(['CUSTOMER', 'TAILOR'])
  role?: 'CUSTOMER' | 'TAILOR';

  @IsOptional()
  @IsString()
  shopName?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  experience?: number;

  @IsOptional()
  @IsString()
  @NormalizeSkills()
  @SelectionLimit(500)
  specialization?: string;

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
