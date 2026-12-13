import { IsIn, IsString, MaxLength, Matches } from 'class-validator';

export class CreateUploadUrlDto {
  @IsString()
  @MaxLength(180)
  @Matches(/^[^/\\]+\.(jpe?g|png|webp)$/i)
  fileName: string;

  @IsString()
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  contentType: string;
}
