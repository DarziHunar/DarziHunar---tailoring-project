import { it, expect, describe } from 'vitest';
import { discount } from './checkout';
import { bodyModel } from '../../mobile/src/components/bodyModel';

describe('profile geometry', () => {
  it('normalizes inch values and changes actual waist radius', () => {
    const metric = bodyModel({ waist: 76.2 }, 'cm', 'SHIRT');
    const imperial = bodyModel({ waist: 30 }, 'in', 'SHIRT');
    expect(imperial.parts[0].rings[4][1]).toBeCloseTo(metric.parts[0].rings[4][1]);
    expect(bodyModel({ waist: 111 }, 'cm', 'SHIRT').parts[0].rings[4][1]).toBeGreaterThan(
      metric.parts[0].rings[4][1],
    );
  });
  it('keeps dimensions finite with missing measurements', () => {
    for (const garment of ['SHIRT', 'DRESS', 'TROUSERS', 'BLOUSE', 'KURTA', 'SHERWANI']) {
      const mesh = bodyModel({ height: 121, hip: 73 }, 'cm', garment);
      expect(mesh.parts.some((p) => p.cloth)).toBe(true);
      expect(mesh.parts.flatMap((p) => p.rings.flat()).every(Number.isFinite)).toBe(true);
    }
  });
  it('moves the wrists, thighs and shoulders independently', () => {
    const a = bodyModel({}, 'cm', 'SHIRT'),
      b = bodyModel({ armLength: 48, thigh: 67, shoulder: 49 }, 'cm', 'SHIRT');
    for (const [part, ring, col] of [
      [2, 4, 0],
      [4, 12, 1],
      [0, 8, 1],
    ])
      expect(a.parts[part].rings[ring][col]).not.toEqual(b.parts[part].rings[ring][col]);
  });
});
describe('server quote', () => {
  const c = {
    code: 'SAVE',
    percent: true,
    active: true,
    value: 15,
    cap: 120,
    minimum: 100,
    starts: new Date(0),
    ends: new Date('2099-01-01'),
    services: ['SHIRT'],
    perUser: 1,
    maxUses: 10,
  };
  const shirt = [{ garmentType: 'Formal / Casual Shirt' }];
  it('rounds down whole rupees and respects caps', () => {
    expect(discount(c, 199, shirt)).toBe(29);
    expect(discount(c, 2000, shirt)).toBe(120);
    expect(discount({ ...c, percent: false }, 2000, shirt)).toBe(15);
  });
  it('checks date, activation, minimum and every service', () => {
    expect(() => discount(c, 100, shirt, c.ends)).toThrow();
    expect(() => discount(c, 99, shirt)).toThrow();
    expect(() => discount({ ...c, active: false }, 100, shirt)).toThrow();
    expect(() => discount(c, 300, [...shirt, { garmentType: 'Trousers' }])).toThrow();
  });
});

describe('explicit audience geometry',()=>{
 for(const audience of ['WOMEN','MEN','TEENAGERS','CHILDREN'] as const){
   it('uses input dimensions in both units for '+audience,()=>{
    const h=audience==='CHILDREN'?99:160;
    const sample={height:h,waist:h*.48,armLength:h*.3,hip:h*.56,inseam:h*.46};
    const cm=bodyModel(sample,'cm','SHIRT',audience);
    const inches=bodyModel(Object.fromEntries(Object.entries(sample).map(([k,v])=>[k,v/2.54])),'in','SHIRT',audience);
    expect(cm.parts[0].rings[4][1]).toBeCloseTo(inches.parts[0].rings[4][1]);
    expect(bodyModel({...sample,waist:h*.62},'cm','SHIRT',audience).parts[0].rings[4][1]).toBeGreaterThan(cm.parts[0].rings[4][1]);
    expect(cm.parts.flatMap(p=>p.rings.flat()).every(Number.isFinite)).toBe(true);
   })
 }
 it('varies head proportions at identical height',()=>{
   const heads=['WOMEN','MEN','TEENAGERS','CHILDREN'] as const;
   expect(new Set(heads.map(a=>bodyModel({height:155},'cm','SHIRT',a).parts[1].rings[3][1])).size).toBe(4);
 })
});
