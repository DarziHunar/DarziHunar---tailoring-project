import {PrismaService} from '../prisma/prisma.service';
import { Injectable } from '@nestjs/common';

export type StyleAudience = 'WOMEN' | 'MEN' | 'TEENAGERS' | 'CHILDREN';
export type MeasurementField = { key: string; label: string };
export type GarmentStyle = {
  id: string; audience: StyleAudience; name: string; description: string;
  garmentType: string; imageUrl?: string; measurementFields: MeasurementField[];
};

export const STYLE_CATALOGUE: GarmentStyle[] = [
  { id: 'women-blouse', audience: 'WOMEN', name: 'Saree Blouse', description: 'Classic and designer blouse stitching', garmentType: 'BLOUSE', measurementFields: [{key:'bust',label:'Bust'},{key:'underBust',label:'Under bust'},{key:'waist',label:'Waist'},{key:'shoulder',label:'Shoulder'},{key:'blouseLength',label:'Blouse length'},{key:'sleeveLength',label:'Sleeve length'}] },
  { id: 'women-kurti', audience: 'WOMEN', name: 'Kurti', description: 'Straight, A-line and everyday kurtis', garmentType: 'KURTA', measurementFields: [{key:'chest',label:'Chest'},{key:'waist',label:'Waist'},{key:'hip',label:'Hip'},{key:'shoulder',label:'Shoulder'},{key:'sleeveLength',label:'Sleeve length'},{key:'kurtaLength',label:'Kurti length'}] },
  { id: 'women-suit', audience: 'WOMEN', name: 'Salwar Suit', description: 'Custom salwar kameez and suit sets', garmentType: 'DRESS', measurementFields: [{key:'bust',label:'Bust'},{key:'waist',label:'Waist'},{key:'hip',label:'Hip'},{key:'shoulder',label:'Shoulder'},{key:'sleeveLength',label:'Sleeve length'},{key:'dressLength',label:'Top length'}] },
  { id: 'women-lehenga', audience: 'WOMEN', name: 'Lehenga', description: 'Festive and occasion wear', garmentType: 'DRESS', measurementFields: [{key:'waist',label:'Waist'},{key:'hip',label:'Hip'},{key:'dressLength',label:'Lehenga length'},{key:'bust',label:'Blouse bust'},{key:'shoulder',label:'Shoulder'}] },
  { id: 'men-shirt', audience: 'MEN', name: 'Formal / Casual Shirt', description: 'Made-to-measure shirts', garmentType: 'SHIRT', measurementFields: [{key:'chest',label:'Chest'},{key:'waist',label:'Waist'},{key:'shoulder',label:'Shoulder'},{key:'sleeveLength',label:'Sleeve length'},{key:'shirtLength',label:'Shirt length'},{key:'neck',label:'Neck'}] },
  { id: 'men-kurta', audience: 'MEN', name: 'Men’s Kurta', description: 'Traditional and contemporary kurtas', garmentType: 'KURTA', measurementFields: [{key:'chest',label:'Chest'},{key:'waist',label:'Waist'},{key:'shoulder',label:'Shoulder'},{key:'sleeveLength',label:'Sleeve length'},{key:'kurtaLength',label:'Kurta length'}] },
  { id: 'men-trousers', audience: 'MEN', name: 'Trousers', description: 'Formal and casual trousers', garmentType: 'TROUSERS', measurementFields: [{key:'waist',label:'Waist'},{key:'hip',label:'Hip'},{key:'inseam',label:'Inseam'},{key:'outseam',label:'Outseam'},{key:'thigh',label:'Thigh'},{key:'ankle',label:'Ankle'}] },
  { id: 'men-blazer', audience: 'MEN', name: 'Blazer', description: 'Tailored formal and occasion blazers', garmentType: 'SHIRT', measurementFields: [{key:'chest',label:'Chest'},{key:'waist',label:'Waist'},{key:'shoulder',label:'Shoulder'},{key:'sleeveLength',label:'Sleeve length'},{key:'shirtLength',label:'Blazer length'},{key:'neck',label:'Neck'}] },
  { id: 'teen-casual', audience: 'TEENAGERS', name: 'Casual Tops & Shirts', description: 'Everyday casual looks for teens', garmentType: 'SHIRT', measurementFields: [{key:'chest',label:'Chest'},{key:'waist',label:'Waist'},{key:'shoulder',label:'Shoulder'},{key:'sleeveLength',label:'Sleeve length'},{key:'shirtLength',label:'Top length'},{key:'neck',label:'Neck'}] },
  { id: 'teen-coord', audience: 'TEENAGERS', name: 'Co-ord Set', description: 'Matching top and bottom sets', garmentType: 'DRESS', measurementFields: [{key:'bust',label:'Bust / chest'},{key:'waist',label:'Waist'},{key:'hip',label:'Hip'},{key:'shoulder',label:'Shoulder'},{key:'dressLength',label:'Top length'}] },
  { id: 'teen-hoodie', audience: 'TEENAGERS', name: 'Hoodie / Sweatshirt', description: 'Comfortable custom casual wear', garmentType: 'SHIRT', measurementFields: [{key:'chest',label:'Chest'},{key:'waist',label:'Waist'},{key:'shoulder',label:'Shoulder'},{key:'sleeveLength',label:'Sleeve length'},{key:'shirtLength',label:'Body length'}] },
  { id: 'child-frock', audience: 'CHILDREN', name: 'Frock', description: 'Everyday and party frocks', garmentType: 'DRESS', measurementFields: [{key:'bust',label:'Chest / bust'},{key:'waist',label:'Waist'},{key:'hip',label:'Hip'},{key:'shoulder',label:'Shoulder'},{key:'sleeveLength',label:'Sleeve length'},{key:'dressLength',label:'Frock length'}] },
  { id: 'child-kurta', audience: 'CHILDREN', name: 'Kids Kurta Set', description: 'Traditional outfits for children', garmentType: 'KURTA', measurementFields: [{key:'chest',label:'Chest'},{key:'waist',label:'Waist'},{key:'shoulder',label:'Shoulder'},{key:'sleeveLength',label:'Sleeve length'},{key:'kurtaLength',label:'Kurta length'}] },
  { id: 'child-shirt', audience: 'CHILDREN', name: 'Kids Shirt & Shorts', description: 'Custom casual sets for children', garmentType: 'SHIRT', measurementFields: [{key:'chest',label:'Chest'},{key:'waist',label:'Waist'},{key:'shoulder',label:'Shoulder'},{key:'sleeveLength',label:'Sleeve length'},{key:'shirtLength',label:'Shirt length'}] },
];


// Reuse field definitions without adding garment enums or duplicating records.
function service(audience:StyleAudience,id:string,name:string,description:string,template:string,keys?:string[]){
 const base=STYLE_CATALOGUE.find(s=>s.id===template)!;
 STYLE_CATALOGUE.push({...base,audience,id,name,description,measurementFields:base.measurementFields.filter(f=>!keys||keys.includes(f.key)).map(f=>({...f,label:f.key==='dressLength'?'Garment length':f.label}))});
}
service('WOMEN','women-dress','Dress','Wrap, midi and day dresses','women-suit');
service('WOMEN','women-gown','Gown','Full length occasion wear','women-suit');
service('WOMEN','women-skirt','Skirt','Pleated or flared','women-suit',['waist','hip','dressLength']);
service('WOMEN','women-trousers','Women’s Trousers','Wide leg and tailored fits','men-trousers');
service('WOMEN','women-shirt','Women’s Shirt','Everyday and office shirts','men-shirt');
service('MEN','men-jeans','Jeans alterations','Hem, waist and taper adjustments','men-trousers');
service('MEN','men-suit','Suit jacket','Pair with trousers in the same cart','men-blazer');
service('MEN','men-traditional','Traditional jacket','Nehru and festive jackets','men-blazer');
service('TEENAGERS','teen-trousers','Teen Trousers','School and everyday trousers','men-trousers');
service('TEENAGERS','teen-dress','Teen Dress','Everyday and occasion dresses','child-frock');
service('TEENAGERS','teen-uniform','School uniform shirt','Add uniform trousers separately','men-shirt');
service('TEENAGERS','teen-kurta','Teen Kurta','Festive ethnic wear','men-kurta');
service('CHILDREN','child-trousers','Kids Trousers','Play and school trousers','men-trousers');
service('CHILDREN','child-school','Kids uniform shirt','Add school trousers separately','child-shirt');
service('CHILDREN','child-toddler','Toddler tunic','Loose everyday tunic','child-kurta');
@Injectable()
export class StylesService {
  constructor(private db:PrismaService){}
  async findAll(audience?: string) {
    const hidden=await this.db.garmentCategory.findMany({where:{active:false}})
    const options=STYLE_CATALOGUE.filter(s=>!hidden.some(h=>h.key===s.garmentType||h.key===s.id))
    if (!audience) return options;
    const normalized = audience.toUpperCase();
    if (!['WOMEN', 'MEN', 'TEENAGERS', 'CHILDREN'].includes(normalized)) return [];
    return options.filter((style) => style.audience === normalized);
  }
}
