// Dimensions in centimetres. Each station is [height, transverse radius,
// sagittal radius, lateral offset, forward offset]. Interpolate adjacent rings.
type Ring = [number, number, number, number, number];
export const swatches = {
  Burgundy: [125, 52, 75],
  Blue: [44, 93, 161],
  Forest: [29, 101, 88],
  Ivory: [249, 230, 192],
  Clay: [190, 83, 54],
  Ink: [47, 48, 64],
  Gold: [217, 148, 39],
};
export type Look = {
  garmentColor?: string | null;
  fabric?: string | null;
  designType?: string | null;
  sizeLabel?: string | null;
};
export function bodyModel(
  m: Record<string, number>,
  unit: 'in' | 'cm',
  garment: string,
  audience?: 'MEN' | 'WOMEN' | 'TEENAGERS' | 'CHILDREN' | null,
  styleName = '',
  look: Look = {},
) {
  // Visual defaults for missing measurements only. Selection comes from the form.
  const child = audience === 'CHILDREN',
    teen = audience === 'TEENAGERS',
    women = audience === 'WOMEN',
    men = audience === 'MEN';
  const defaults = child
    ? [116, 0.52, 0.49, 0.54, 0.235, 0.305, 0.415, 0.162, 0.28]
    : teen
      ? [156, 0.51, 0.435, 0.54, 0.227, 0.336, 0.465, 0.155, 0.288]
      : women
        ? [164, 0.56, 0.45, 0.608, 0.227, 0.341, 0.463, 0.173, 0.344]
        : men
          ? [176, 0.575, 0.494, 0.56, 0.26, 0.352, 0.475, 0.19, 0.323]
          : [170, 0.55, 0.46, 0.57, 0.24, 0.345, 0.47, 0.18, 0.32];
  const [height, chestRatio, waistRatio, hipRatio, shoulderRatio, reach, stride, armRatio, thighRatio] =
    defaults;
  const skirt = /skirt/i.test(styleName);
  const design = look.designType || '',
    fabric = look.fabric || '';
  const jacket = /blazer|jacket/i.test(styleName),
    hoodie = /hoodie/i.test(styleName);
  const set = /co-ord|set|salwar|shorts/i.test(styleName);
  const shirt = garment === 'SHIRT' && !hoodie,
    blouse = garment === 'BLOUSE';
  const ease =
    look.sizeLabel === 'Slim fit' ? 1.045 : look.sizeLabel === 'Relaxed fit' || hoodie ? 1.19 : 1.1;
  const swatch = Object.prototype.hasOwnProperty.call(swatches, look.garmentColor || '')
    ? swatches[look.garmentColor as keyof typeof swatches]
    : swatches.Burgundy;
  const estimated: string[] = [],
    limited: string[] = [];
  const read = (key: string, fallback: number, min: number, max: number) => {
    const v = m[key] * (unit === 'in' ? 2.54 : 1);
    if (!Number.isFinite(v) || v <= 0) {
      estimated.push(key);
      return fallback;
    }
    if (v < min || v > max) limited.push(key);
    return Math.min(max, Math.max(min, v));
  };
  const h = read('height', height, child ? 48 : 65, 245);
  const get = (key: string, ratio: number, min = 0.03, max = 1.5) => read(key, h * ratio, h * min, h * max);
  const leg = read(
    'inseam',
    read('legLength', get('outseam', stride + 0.14, 0.46, 0.73) - 0.14 * h, 0.32 * h, 0.58 * h),
    0.32 * h,
    0.58 * h,
  );
  const rise =
    m.outseam > 0
      ? Math.max(0.11 * h, Math.min(0.19 * h, m.outseam * (unit === 'in' ? 2.54 : 1) - leg))
      : 0.14 * h;
  const growth = child ? Math.max(0, Math.min(1, (h - 70) / 80)) : 0;
  const drop = child ? 0.059 - 0.032 * growth : teen ? 0.014 : women ? 0.004 : men ? -0.004 : 0;
  const waistY = Math.min(0.696 * h, leg + rise),
    shoulderY = (0.82 - drop) * h;
  // Ramanujan ellipse perimeter approximation, depth/width ratio q
  const radius = (c: number, q: number) => c / (Math.PI * (3 * (1 + q) - Math.sqrt((3 + q) * (1 + 3 * q))));
  const chest = radius(get(m.bust > 0 ? 'bust' : 'chest', chestRatio, 0.34), women ? 0.775 : 0.72);
  const waist = radius(get('waist', waistRatio, 0.2), 0.8),
    hip = radius(get('hip', hipRatio, 0.34), 0.78);
  const neck = get('neck', 0.21, 0.1, 0.45) / (2 * Math.PI),
    shoulder = get('shoulder', shoulderRatio, 0.13, 0.46) / 2;
  const arm = get('armLength', reach, 0.19, 0.48),
    b = get('bicep', armRatio, 0.06, 0.44) / 6.28,
    w = get('wrist', 0.095, 0.04, 0.22) / 6.28;
  const thigh = get('thigh', thighRatio, 0.12, 0.7) / 6.6,
    ankle = get('ankle', 0.13, 0.05, 0.29) / 6.28;
  const rib = Math.max(chest, shoulder * 0.72);
  if (rib > chest) limited.push('chest / shoulder');
  const joint = Math.max(shoulder, rib + 0.35 * b);
  const parts: { rings: Ring[]; cloth: boolean; zone: string }[] = [];
  function add(rows: [number, number, number?, number?, number?][], cloth = false, zone = 'body') {
    parts.push({ cloth, zone, rings: rows.map(([y, x, d = x, c = 0, z = 0]) => [y, x, d, c, z]) });
  }
  const chestY = waistY + (women ? 0.53 : child ? 0.61 : 0.57) * (shoulderY - waistY);
  add([
    [leg - 0.008 * h, 0.32 * hip, 0.38 * hip],
    [leg + 0.018 * h, 0.9 * hip, 0.68 * hip, 0, -0.006 * h],
    [leg + 0.055 * h, hip, 0.78 * hip, 0, -0.009 * h],
    [leg + 0.085 * h, 0.82 * hip + 0.18 * waist, 0.65 * hip + 0.15 * waist, 0, -0.005 * h],
    [waistY, waist, 0.8 * waist],
    [waistY + 0.27 * (shoulderY - waistY), 0.57 * waist + 0.43 * rib, 0.47 * waist + 0.29 * rib],
    [chestY, rib, (women ? 0.775 : 0.72) * chest, 0, (women ? 0.012 : 0.007) * h],
    [shoulderY - 0.044 * h, 0.8 * rib + 0.2 * joint, 0.64 * chest],
    [shoulderY - 0.023 * h, joint, 0.55 * chest],
    [shoulderY - 0.005 * h, joint * 0.93, 0.42 * chest],
    [shoulderY + 0.009 * h, joint * 0.68, Math.max(neck, chest * 0.37)],
    [(0.849 - drop) * h, neck * 1.13, neck * 1.08],
    [(0.866 - drop) * h, neck, neck, 0, 0.002 * h],
    [(0.91 - drop) * h, neck * 0.91, neck, 0, 0.007 * h],
  ]);
  add([
    [0.868 * h, 0.009 * h, 0.012 * h, 0, 0.044 * h],
    [0.876 * h, 0.025 * h, 0.035 * h, 0, 0.029 * h],
    [0.892 * h, 0.035 * h, 0.05 * h, 0, 0.016 * h],
    [0.923 * h, 0.043 * h, 0.057 * h, 0, 0.01 * h],
    [0.952 * h, 0.044 * h, 0.056 * h, 0, 0.008 * h],
    [0.976 * h, 0.039 * h, 0.046 * h, 0, 0.006 * h],
    [0.992 * h, 0.025 * h, 0.031 * h, 0, 0.005 * h],
    [0.998 * h, 0.014 * h, 0.016 * h, 0, 0.005 * h],
    [h, 0.001 * h, 0.001 * h, 0, 0.005 * h],
  ]);
  // Keep crown height fixed while varying neck position and head-to-body ratio.
  for (const ring of parts[1].rings) {
    ring[0] = h - (h - ring[0]) * (1 + drop / 0.132);
    ring[1] *= 1 + drop * 5.6;
    ring[2] *= 1 + drop * 5.2;
  }
  const pants = garment === 'TROUSERS';
  const top = (0.846 - drop) * h;
  const trim = blouse || garment === 'DRESS' || garment === 'KURTA';
  const band = /band|mandarin/i.test(design) || garment === 'SHERWANI';
  const features = {
    swatch,
    waistY,
    shoulderY,
    top,
    chestY,
    leg,
    neck,
    hip,
    shirt,
    blouse,
    hoodie,
    band,
    jacket,
    trim,
    lapels: jacket || /camp collar/i.test(design),
    open: /boat neck/i.test(design),
    hidden: /concealed/i.test(design),
    tie: /tie back/i.test(design),
    wrap: /wrap|angrakha|asymmetric/i.test(design),
    empire: /empire/i.test(design),
    fancy: /embroidered|bridal|festive|traditional/i.test(design) || /lehenga/i.test(styleName),
    print: /print|floral/i.test(design),
    seam: /princess|panel/i.test(design),
    pleat: /pleat|anarkali/i.test(design),
    denim: /denim/i.test(fabric) || /jeans/i.test(styleName),
    sheen: /silk|satin/i.test(fabric) ? 1.8 : /velvet|wool/i.test(fabric) ? 0.22 : 0.68,
    woven: /linen|wool|cotton/i.test(fabric),
    kurta: garment === 'KURTA' || garment === 'SHERWANI',
  };
  // Refine the underarm, jaw and upper torso without changing the input values.
  const torso = parts[0].rings;
  const under = m.underBust > 0 ? radius(get('underBust', 0.49, 0.29), 0.78) : rib * 0.93;
  torso.splice(6, 0, [chestY - 0.1 * (shoulderY - waistY), under, under * 0.78, 0, h * 0.004]);
  torso.splice(5, 0, [
    waistY + 0.11 * (shoulderY - waistY),
    waist * 0.91 + rib * 0.09,
    waist * 0.72 + rib * 0.07,
    0,
    0,
  ]);
  const head = parts[1].rings;
  // Soften the transition from the chin to the cheek and narrow the temples.
  head.splice(2, 0, [head[1][0] * 0.52 + head[2][0] * 0.48, 0.03 * h, 0.043 * h, 0, 0.022 * h]);
  head[5][1] *= 0.975;
  head[2][1] *= 0.94;
  head[3][1] *= 0.96;
  head[4][2] *= 1.045;

  const thumbs: Ring[][] = [];
  for (const s of [-1, 1]) {
    const x = s * Math.max(shoulder * 0.94, rib + 0.48 * b),
      hand = s * Math.max(Math.abs(x) + 0.054 * h, hip + 2.2 * w, waist + 1.5 * b);
    const y = shoulderY - arm;
    add([
      [y - 0.097 * h, 0.15 * w, 0.35 * w, hand - s * 0.009 * h, 0.035 * h],
      [y - 0.087 * h, 0.49 * w, 1.15 * w, hand - s * 0.007 * h, 0.03 * h],
      [y - 0.051 * h, 0.78 * w, 1.55 * w, hand, 0.025 * h],
      [y - 0.024 * h, 0.85 * w, 1.36 * w, hand, 0.021 * h],
      [y, w, w * 1.08, hand, 0.016 * h],
      [y + 0.12 * arm, w * 1.12, w * 1.23, hand * 0.91 + x * 0.09, 0.008 * h],
      [y + 0.33 * arm, 0.82 * b, 0.85 * b, hand * 0.69 + x * 0.31, -0.005 * h],
      [y + 0.49 * arm, 0.72 * b, 0.81 * b, (hand + x) / 2, -0.014 * h],
      [y + 0.57 * arm, 0.81 * b, 0.9 * b, hand * 0.43 + x * 0.57, -0.01 * h],
      [shoulderY - 0.24 * arm, b, b, hand * 0.24 + x * 0.76],
      [shoulderY - 0.041 * h, 1.12 * b, 1.14 * b, x],
      [shoulderY - 0.023 * h, 1.03 * b, 1.04 * b, x * 0.98],
      [shoulderY - 0.007 * h, 0.79 * b, 0.8 * b, x * 0.95],
      [shoulderY + 0.003 * h, 0.37 * b, 0.4 * b, x * 0.91],
      [shoulderY + 0.005 * h, 0.05 * b, 0.1 * b, x * 0.9],
    ]);
    if (!skirt && !pants && (m.sleeveLength > 0 || garment !== 'DRESS' || /puff/i.test(design))) {
      const length = Math.min(arm, get('sleeveLength', blouse ? 0.11 : jacket || hoodie ? 0.35 : 0.23));
      const lower = shoulderY - length;
      // Cut sleeves from the corresponding arm stations. Include the exact cuff plane.
      const limb = parts[parts.length - 1].rings;
      const i = limb.findIndex((row) => row[0] >= lower);
      const from = limb[i - 1],
        to = limb[i];
      const cuff = from.map((v, j) => v + ((to[j] - v) * (lower - from[0])) / (to[0] - from[0])) as Ring;
      const rows: Ring[] = [cuff, ...limb.slice(i).filter((v) => v[0] > lower)].map(([y, r, d, c, z]) => {
        const puff = /puff/i.test(design) ? Math.sin((Math.PI * (y - lower)) / length) * b * 0.55 : 0;
        const extra = Math.max(b * 0.16, b * 0.8 * (1 - (y - lower) / length) * (1 - length / arm)) + puff;
        return [y, r * ease + extra, d * ease + extra, c, z];
      });
      rows[rows.length - 1] = [shoulderY + 0.012 * h, b * 0.42, b * 0.52, x * 0.89, 0];
      add(rows, true, 'sleeve');
    }
    // Separate tapered thumb offset from the palm, mirrored on each side.
    thumbs.push([
      [y - 0.069 * h, 0.12 * w, 0.15 * w, hand - s * 1.12 * w, 0.038 * h],
      [y - 0.059 * h, 0.32 * w, 0.39 * w, hand - s * 1.06 * w, 0.037 * h],
      [y - 0.042 * h, 0.45 * w, 0.56 * w, hand - s * 0.79 * w, 0.032 * h],
      [y - 0.021 * h, 0.24 * w, 0.4 * w, hand - s * 0.54 * w, 0.024 * h],
    ]);
    const a = s * Math.max(thigh * 1.03, hip * 0.49);
    add([
      [0, ankle * 1.07, 0.058 * h, a, 0.031 * h],
      [0.009 * h, ankle * 1.26, 0.07 * h, a, 0.037 * h],
      [0.021 * h, ankle * 1.25, 0.069 * h, a, 0.036 * h],
      [0.032 * h, ankle * 1.13, 0.049 * h, a, 0.018 * h],
      [0.048 * h, ankle, ankle * 1.36, a],
      [0.071 * h, ankle * 0.94, ankle * 1.08, a],
      [leg * 0.34, thigh * 0.7, thigh * 0.81, a, -0.011 * h],
      [leg * 0.42, thigh * 0.69, thigh * 0.78, a, -0.008 * h],
      [leg * 0.505, thigh * 0.58, thigh * 0.67, a, 0.002 * h],
      [leg * 0.545, thigh * 0.61, thigh * 0.71, a, 0.004 * h],
      [leg * 0.61, thigh * 0.67, thigh * 0.79, a, 0.003 * h],
      [leg * 0.88, thigh * 0.97, thigh * 1.08, a],
      [leg + 0.005 * h, thigh, thigh * 1.12, a * 0.96],
      [leg + 0.033 * h, Math.max(hip * 0.48, thigh * 0.96), thigh * 1.16, s * hip * 0.49, -0.009 * h],
      [leg + 0.056 * h, Math.min(hip * 0.5, thigh * 0.8), hip * 0.58, s * hip * 0.44, -0.012 * h],
      [leg + 0.08 * h, hip * 0.32, hip * 0.39, s * hip * 0.4],
    ]);
    if (pants || set) {
      const wide = /wide|palazzo/i.test(design + styleName),
        taper = /taper/i.test(design),
        short = /shorts/i.test(styleName);
      const bottom = short
        ? leg * 0.59
        : Math.max(0.034 * h, Math.min(leg * 0.64, waistY - get('outseam', waistY / h - 0.047)));
      const hem = Math.max(ankle * 1.42, thigh * (short || wide ? 1.15 : taper ? 0.69 : 0.88));
      add(
        [
          [bottom, hem, hem * 1.08, a],
          [Math.max(bottom + 0.01 * h, leg * 0.58), Math.max(hem, thigh * 0.84), thigh * 0.99, a],
          [leg * 0.9, thigh * 1.12, thigh * 1.29, a],
          [leg + 0.03 * h, thigh * 1.14, thigh * 1.31, a * 0.94, -0.008 * h],
          [leg + 0.055 * h, hip * 0.58, hip * 0.7, s * hip * 0.46, -0.009 * h],
        ],
        true,
        'leg',
      );
    }
  }
  if (pants || set)
    add(
      [
        [leg - 0.005 * h, hip * 0.88, hip * 0.75],
        [leg + 0.04 * h, hip * 1.09, hip * 0.95, 0, -0.009 * h],
        [leg + 0.065 * h, hip * 1.08, hip * 0.9],
        [waistY, waist * 1.09, waist * 0.91],
        [waistY + 0.012 * h, waist * 1.09, waist * 0.91],
      ],
      true,
      'belt',
    );
  if (!pants) {
    const len = get(
      garment.toLowerCase() + 'Length',
      blouse
        ? 0.205
        : garment === 'SHIRT'
          ? 0.414
          : skirt
            ? 0.48
            : /gown|lehenga/i.test(styleName)
              ? 0.76
              : 0.59,
      0.1,
      0.81,
    );
    const hem = Math.max(0.025 * h, (skirt ? waistY : shoulderY) - len);
    const flare =
      /gown|lehenga/i.test(styleName) || /anarkali|flare/i.test(design)
        ? 1.87
        : /straight/i.test(design) || set
          ? 1.12
          : garment === 'DRESS' || /a-line/i.test(design)
            ? 1.47
            : 1.11;
    const spread = hem < waistY ? Math.max(hip, waist) * flare : waist * ease;
    const rows: Ring[] = [[hem, spread, spread * 0.84, 0, 0]];
    if (hem < leg + 0.05 * h)
      rows.push([
        leg + 0.05 * h,
        Math.max(hip * ease, spread * 0.72),
        Math.max(hip * 0.94, spread * 0.59),
        0,
        -0.006 * h,
      ]);
    if (hem < waistY) rows.push([waistY, waist * ease, waist * 0.84 * ease, 0, 0]);
    if (!skirt) {
      if (hem < chestY - 0.1 * (shoulderY - waistY))
        rows.push([chestY - 0.1 * (shoulderY - waistY), under * ease, under * 0.84 * ease, 0, h * 0.004]);
      if (hem < chestY) rows.push([chestY, rib * ease, chest * 0.83 * ease, 0, h * 0.012]);
      rows.push(
        [shoulderY - 0.043 * h, Math.max(joint, rib) * 1.02, chest * 0.815, 0, 0],
        [shoulderY - 0.02 * h, joint * 1.085, chest * 0.69, 0, 0],
        [shoulderY + 0.003 * h, joint * 1.025, chest * 0.548, 0, 0],
        [shoulderY + 0.014 * h, joint * 0.77, Math.max(neck * 1.11, chest * 0.416), 0, 0],
        [top, neck * 1.17, neck * 1.2, 0, 0],
      );
      if (shirt || band || hoodie)
        add(
          [
            [top - 0.016 * h, neck * 1.6, neck * 1.55],
            [top + 0.006 * h, neck * 1.21, neck * 1.27],
            [top + h * (hoodie ? 0.034 : band ? 0.023 : 0.016), neck * 1.19, neck * 1.23],
          ],
          true,
          'collar',
        );
    }
    add(rows, true, 'bodice');
  }
  for (const rings of thumbs) add(rings);
  const ignored = ['outseam', 'legLength', ...(m.legLength > 0 || m.outseam > 0 ? ['inseam'] : [])];
  return {
    h,
    parts,
    features,
    estimated: [...new Set(estimated.filter((k) => !ignored.includes(k)))],
    limited: [...new Set(limited)],
  };
}

export function studioHtml(model: ReturnType<typeof bodyModel>) {
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<style>body{margin:0;background:radial-gradient(#fffdfa,#eee7de);color:#713B4B;font:14px system-ui;text-align:center}@media(prefers-reduced-motion:no-preference){canvas{animation:reveal .3s ease-out}}@keyframes reveal{from{opacity:0}to{opacity:1}}canvas{width:100%;height:max(1px,calc(100vh - 98px));touch-action:none;display:block}button{font:600 13px system-ui;margin:3px 2px;border:0;border-radius:22px;padding:10px;background:white;color:inherit}@media(max-width:320px){button{padding:8px;font-size:12px}}#look{background:#713B4B;color:white}</style>
<canvas></canvas><button onclick="view(0)">Front</button><button onclick="view(90)">Side</button><button onclick="view(180)">Back</button><button onclick="zoom(-.2)">−</button><button onclick="zoom(.2)">+</button><br><button id="look" onclick="cloth=!cloth;this.textContent=cloth?'Body only':'Show garment';draw();if(!reduced.matches)canvas.animate([{opacity:.55},{opacity:1}],{duration:220})">Body only</button><button onclick="scale=1;dy=0;view(0)">Reset</button>
<script>
const {h,parts,features:f}=${JSON.stringify({ h: model.h, parts: model.parts, features: model.features })},canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d')
let angle=0,scale=1,dy=0,cloth=true,pending=false
// Sample smooth cross-sections once. Limit tangents at extrema to avoid overshoots.
for(const part of parts){
 const rows=part.rings.sort((a,b)=>a[0]-b[0])
 part.sections=[]
 const slope=(i,c)=>(rows[i+1][c]-rows[i][c])/(rows[i+1][0]-rows[i][0]||1)
 const tangent=(i,c)=>{
   if(i===0)return slope(0,c)
   if(i===rows.length-1)return slope(i-1,c)
   const a=slope(i-1,c),b=slope(i,c)
   return a*b<=0?0:2*a*b/(a+b)
 }
 for(let i=0;i<rows.length-1;i++){
  const a=rows[i],b=rows[i+1],d=b[0]-a[0]
  for(let j=0;j<24;j++){
   const t=j/24,u=1-t
   part.sections.push(a.map((v,c)=>c===0?v+t*d:v*u*u*(1+2*t)+b[c]*t*t*(1+2*u)+d*t*u*(u*tangent(i,c)-t*tangent(i+1,c))))
  }
 }
 part.sections.push(rows.at(-1))
}
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
let motion=0
function view(a){
 cancelAnimationFrame(motion)
 const start=angle,delta=Math.atan2(Math.sin(a*Math.PI/180-start),Math.cos(a*Math.PI/180-start)),time=performance.now()
 function step(now){let t=reduced.matches?1:Math.max(0,Math.min(1,(now-time)/340));angle=start+delta*(1-(1-t)**3);draw();if(t<1)motion=requestAnimationFrame(step)}
 step(time)
}
function zoom(step){scale=Math.max(.65,Math.min(3,scale+step));draw()}
const porcelain=[235,219,199],brass=[200,151,91],pearl=[255,239,193];const ordered=parts.slice().sort((a,b)=>rank(a)-rank(b))
function rank(part){return !part.cloth?0:part.zone==='collar'?3:part.zone==='bodice'?2:1}
// Fine shading uses a garment-space thread pattern so it rotates with the fabric.
const fine=(navigator.hardwareConcurrency||4)>=4 && (navigator.deviceMemory||4)>=4
let depth,material,image,thread
function draw(){
 const W=canvas.width,H=canvas.height,k=Math.min(H*.91,W*1.58)*scale/h
 dy=Math.min(k*h*.46,Math.max(-k*h*.46,dy))
 const data=image.data,cs=Math.cos(angle),sn=Math.sin(angle)
 depth.fill(-1e5);material.fill(0);thread.fill(0);data.fill(0)
 // Analytic front intersection of the view ray with each rotated ellipse.
 for(const part of ordered){
  if(part.cloth&&!cloth)continue
  const r=part.sections
  for(let y=0,i=0;y<H;y++){
   const height=(y-H/2-dy)/k+h/2
   if(height<r[0][0])continue
   while(i+1<r.length && r[i+1][0]<=height)i++
   if(i+1>=r.length)break
   const a=r[i],b=r[i+1],t=(height-a[0])/(b[0]-a[0])
   const rx=k*(a[1]+t*(b[1]-a[1])),rz=k*(a[2]+t*(b[2]-a[2]))
   const cx=k*(a[3]+t*(b[3]-a[3])),cz=k*(a[4]+t*(b[4]-a[4]))
   const center=W/2+cx*cs+cz*sn,base=cz*cs-cx*sn
   const width=Math.sqrt(rx*rx*cs*cs+rz*rz*sn*sn),tilt=(rz*rz-rx*rx)*cs*sn/(width*width)
   const blend=k*h*.022
   const zone=part.zone,dist=(height-r[0][0])/h,down=(f.top-height)/h
   const amplitude=zone==='bodice'?Math.min(1,Math.max(0,(f.waistY-height)/h*8)):(zone==='leg'?.32:zone==='sleeve'?.22:0)
   const hem=dist<.008||height>r[r.length-1][0]-.003*h
   for(let x=Math.max(0,Math.ceil(center-width));x<=Math.min(W-1,center+width);x++){
    const p=(H-1-y)*W+x,u=x-center
    const z=base+tilt*u+rx*rz/width*Math.sqrt(Math.max(0,1-u*u/(width*width)))
    const old=depth[p],gap=Math.max(0,blend-Math.abs(old-z))
    if(part.cloth){
      if(z<old-k*.25)continue
      // Evaluate seams, cuts, pleats and plackets in garment-local coordinates.
      const X=(u*cs-(z-base)*sn)/rx,Z=(u*sn+(z-base)*cs)/rz
      const front=Z>0,V=Math.abs(X),waist=(height-f.waistY)/h
      let m=hem?2:1,offset=0
      if(zone==='bodice'){
        if((f.blouse||f.trim)&&!f.kurta && down<(f.open?.036:.077)*(front?1:.75)*(1-(V/(f.open?.74:.48))**2))continue
        const edge=(f.open?.036:.077)*(front?1:.75)*(1-(V/(f.open?.74:.48))**2)
        if(f.trim&&!f.kurta&&Math.abs(down-edge)<.006)m=2
        if(f.shirt||f.kurta||f.wrap){
          const seam=Math.abs(X-(f.wrap?Math.max(0,.71-3*down):0))
          if(front && (f.shirt||down<.174||f.wrap)){
            if(seam<.058)m=3
            if(!f.hidden && down>.04&&seam<.029&&Math.abs((down+.012)%.052-.026)<.0038)m=4
          }
          if(!front&&Math.abs(down-.089)<.002)m=3
        }
        if((f.shirt&&!f.band||f.jacket)&&front&&down>0){
          const t=down/(f.lapels?.21:.079)
          if(t<1&&V>(f.lapels?.41*(1-t):t*.35)&&V<(f.lapels?.72*(1-t):.63-t*.22)){m=5;offset=k*.55}
        }
        if(f.tie&&!front&&V<.33&&Math.abs(down-.1)<.046*V+.005)m=2
        if(f.trim&&Math.abs(waist-(f.empire?.074:0))<.009)m=3
        if(f.seam&&Math.abs(V-.47)<.017)m=3
        if(f.fancy){
          const border=dist<.035, panel=front&&V<.14&&down<.19
          const lozenge=Math.abs(Math.cos(2*Math.PI*(border?dist:down)/.026)+Math.cos((border?56:42)*X))
          if(border&&(dist<.005||dist>.031||lozenge<.48)||panel&&(V>.115||lozenge<.36||down>.183))m=2
        }
        if(waist<0&&f.pleat){offset+=k*h*.001*Math.sin(29*X+waist*5)*Math.min(1,-waist*12)}
      }
      if(zone==='collar')m=front&&V<.12?3:5
      if(zone==='sleeve'&&dist<.03)m=dist<.005?2:3
      if(zone==='belt'){m=(waist>-.012||V<.02&&front)?3:1}
      if(zone==='leg'&&(V>.994||f.pleat&&Math.abs(V-.25)<.021))m=f.denim?2:3
      if(m===1&&f.print&&Math.cos(24*X)+Math.cos(180*down)>1.47)m=2
      const arc=Math.atan2(X,Z)
      const ripple=arc*(f.pleat?18:12)+.55*Math.sin(14*down)+.4*Math.sin(5*arc)
      // Relief between fold ridges, seam piping and alternating thread highlights.
      if(amplitude)offset+=k*h*amplitude*(f.pleat?.0038:.0023)*(.65+.55*Math.cos(ripple)+.18*Math.sin(2*ripple))
      if(m===2||m===4)offset+=k*h*.0016
      if(fine){
       thread[p]=Math.sin(arc*132+height*3.8)*Math.sin(height*5.1-arc*36)*(f.woven?.054:.028)
       if(f.fancy&&m===2)thread[p]+=.15*Math.cos(arc*88+height*2)
      }
      depth[p]=Math.max(z+offset,old);material[p]=m
    }else depth[p]=Math.max(old,z)+gap*gap/(4*blend)
   }
  }
 }
 for(let p=0;p<depth.length;p++){
   const z=depth[p];if(z<-1e4)continue
   const l=depth[p-1],r=depth[p+1],a=depth[p-W],b=depth[p+W]
   const nx=((l>-1e4?l:z)-(r>-1e4?r:z))*.5,ny=((a>-1e4?a:z)-(b>-1e4?b:z))*.5
   const nz=1/Math.sqrt(1+nx*nx+ny*ny)
   const key=Math.max(0,(.66-.52*nx-.54*ny)*nz),rim=(1-nz)**3
   const m=material[p],i=4*p
   const base=!m?porcelain:m===4?pearl:m===2?brass:f.swatch
   const reach=Math.max(2,Math.floor(k*h*.012))
   const occlusion=Math.max(0,Math.min(1,(Math.max(depth[p-reach]||z,depth[p+reach]||z,depth[p-reach*W]||z)-z)/reach-0.6))
   const fill=Math.max(0,(.36+.86*nx-.21*ny)*nz)
   const light=.39+.64*key+.16*fill+.24*rim-.14*occlusion
   const half=Math.max(0,Math.min(1,(.914-.32*nx-.24*ny)*nz))
   const metal=m===2||m===4
   const gloss=metal?52:m?12+14*f.sheen:22
   const shine=(metal?92:m?19*f.sheen:15)*Math.pow(half,gloss)+rim*(m?10*f.sheen:6)
   const tone=(light+thread[p])*(m===3?.76:m===5?1.13:1)
   data[i]=base[0]*tone+shine
   data[i+1]=base[1]*tone+shine
   data[i+2]=base[2]*tone+shine
   data[i+3]=255
 }
 ctx.putImageData(image,0,0)
 ctx.globalCompositeOperation='destination-over'
 ctx.save();ctx.translate(W/2,H/2+dy+k*h*.5);ctx.scale(1,.12)
 const shadow=ctx.createRadialGradient(0,0,0,0,0,k*h*.21)
 shadow.addColorStop(0,'#482c2355');shadow.addColorStop(1,'#482c2300')
 ctx.fillStyle=shadow;ctx.fillRect(-k*h,-k*h,k*h*2,k*h*2);ctx.restore()
 ctx.save();ctx.translate(W/2,H/2+dy+k*h*.502);ctx.scale(1,.16)
 const contact=ctx.createRadialGradient(0,0,0,0,0,k*h*.105)
 contact.addColorStop(0,'#54311e66');contact.addColorStop(1,'#54311e00')
 ctx.fillStyle=contact;ctx.fillRect(-k*h,-k*h,k*h*2,k*h*2);ctx.restore()
 ctx.globalCompositeOperation='source-over' 
}
const touches=new Map()
function distance(){const [a,b]=touches.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)}
canvas.onpointerdown=e=>{cancelAnimationFrame(motion);canvas.setPointerCapture(e.pointerId);touches.set(e.pointerId,e)}
canvas.onpointermove=e=>{
 const last=touches.get(e.pointerId);if(!last)return
 const d=touches.size===2?distance():0;touches.set(e.pointerId,e)
 if(d)scale=Math.min(3,Math.max(.65,scale*distance()/d))
 else{angle+=(e.clientX-last.clientX)*.015;dy+=(e.clientY-last.clientY)*canvas.height/canvas.clientHeight}
 if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;draw()})}
}
canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>touches.delete(e.pointerId)
onresize=()=>{
 if(!canvas.clientWidth||!canvas.clientHeight)return;const ratio=Math.min(2,Math.sqrt((fine?475000:182000)/(canvas.clientWidth*canvas.clientHeight)))
 canvas.width=canvas.clientWidth*ratio;canvas.height=canvas.clientHeight*ratio
 depth=new Float32Array(canvas.width*canvas.height);material=new Uint8Array(depth.length);thread=new Float32Array(depth.length)
 image=ctx.createImageData(canvas.width,canvas.height);draw()
};onresize()
</script>`;
}
