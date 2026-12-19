import { ArrayMaxSize, IsArray, IsIn, IsBoolean } from 'class-validator';
export class FitAdviceDto {
  @IsIn(['MEN', 'WOMEN', 'CHILDREN', 'TEENAGERS']) audience: string;
  @IsIn(['SHIRT', 'KURTA', 'SHERWANI', 'TROUSERS', 'BLOUSE', 'DRESS']) garment: string;
  @IsIn(['XS', 'S', 'M', 'L', 'XL', 'XXL', 'UNSET']) sample: string;
  @IsIn(['Regular fit', 'Relaxed fit', 'Slim fit', 'Custom']) fit: string;
  @IsBoolean() saved: boolean;
  @IsArray()
  @ArrayMaxSize(22)
  @IsIn(
    [
      'height',
      'chest',
      'bust',
      'underBust',
      'neck',
      'waist',
      'shoulder',
      'hip',
      'sleeveLength',
      'inseam',
      'outseam',
      'thigh',
      'ankle',
      'dressLength',
      'blouseLength',
      'shirtLength',
      'sherwaniLength',
      'kurtaLength',
      'armLength',
      'legLength',
      'bicep',
      'wrist',
    ],
    { each: true },
  )
  missing: string[];
}
