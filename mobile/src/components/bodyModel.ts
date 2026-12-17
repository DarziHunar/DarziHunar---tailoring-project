// Dimensions in centimetres. Each station is [height, transverse radius,
// sagittal radius, lateral offset, forward offset]. Interpolate adjacent rings.
type Ring = [number, number, number, number, number];
export function bodyModel(m: Record<string, number>, unit: 'in' | 'cm', garment: string) {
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
  const h = read('height', 170, 65, 245);
  const get = (key: string, ratio: number, min = 0.03, max = 1.5) => read(key, h * ratio, h * min, h * max);
  const leg = read(
    'inseam',
    read('legLength', get('outseam', 0.61, 0.46, 0.73) - 0.14 * h, 0.32 * h, 0.58 * h),
    0.32 * h,
    0.58 * h,
  );
  const rise =
    m.outseam > 0
      ? Math.max(0.11 * h, Math.min(0.19 * h, m.outseam * (unit === 'in' ? 2.54 : 1) - leg))
      : 0.14 * h;
  const waistY = Math.min(0.696 * h, leg + rise),
    shoulderY = 0.82 * h;
  // Ramanujan ellipse perimeter approximation, depth/width ratio q
  const radius = (c: number, q: number) => c / (Math.PI * (3 * (1 + q) - Math.sqrt((3 + q) * (1 + 3 * q))));
  const chest = radius(get(m.bust > 0 ? 'bust' : 'chest', 0.55, 0.34), 0.72);
  const waist = radius(get('waist', 0.46, 0.2), 0.8),
    hip = radius(get('hip', 0.57, 0.34), 0.78);
  const neck = get('neck', 0.21, 0.1, 0.45) / (2 * Math.PI),
    shoulder = get('shoulder', 0.24, 0.13, 0.46) / 2;
  const arm = get('armLength', 0.345, 0.19, 0.48),
    b = get('bicep', 0.18, 0.06, 0.44) / 6.28,
    w = get('wrist', 0.095, 0.04, 0.22) / 6.28;
  const thigh = get('thigh', 0.32, 0.12, 0.7) / 6.6,
    ankle = get('ankle', 0.13, 0.05, 0.29) / 6.28;
  const rib = Math.max(chest, shoulder * 0.72);
  if (rib > chest) limited.push('chest / shoulder');
  const joint = Math.max(shoulder, rib + 0.35 * b);
  const parts: { rings: Ring[]; cloth: boolean }[] = [];
  function add(rows: [number, number, number?, number?, number?][], cloth = false) {
    parts.push({ cloth, rings: rows.map(([y, x, d = x, c = 0, z = 0]) => [y, x, d, c, z]) });
  }
  const chestY = waistY + 0.57 * (shoulderY - waistY);
  add([
    [leg - 0.008 * h, 0.32 * hip, 0.38 * hip],
    [leg + 0.018 * h, 0.9 * hip, 0.68 * hip, 0, -0.006 * h],
    [leg + 0.055 * h, hip, 0.78 * hip, 0, -0.009 * h],
    [leg + 0.085 * h, 0.82 * hip + 0.18 * waist, 0.65 * hip + 0.15 * waist, 0, -0.005 * h],
    [waistY, waist, 0.8 * waist],
    [waistY + 0.27 * (shoulderY - waistY), 0.57 * waist + 0.43 * rib, 0.47 * waist + 0.29 * rib],
    [chestY, rib, 0.72 * chest, 0, 0.007 * h],
    [shoulderY - 0.044 * h, 0.8 * rib + 0.2 * joint, 0.64 * chest],
    [shoulderY - 0.023 * h, joint, 0.55 * chest],
    [shoulderY - 0.005 * h, joint * 0.93, 0.42 * chest],
    [shoulderY + 0.009 * h, joint * 0.68, Math.max(neck, chest * 0.37)],
    [0.849 * h, neck * 1.13, neck * 1.08],
    [0.866 * h, neck, neck, 0, 0.002 * h],
    [0.91 * h, neck * 0.91, neck, 0, 0.007 * h],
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
  const pants = garment === 'TROUSERS';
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
    if (!pants && (m.sleeveLength > 0 || garment === 'SHIRT')) {
      const length = Math.min(arm, get('sleeveLength', 0.2));
      const end = x + ((hand - x) * length) / arm;
      const r = (b + (w - b) * Math.max(0, length / arm - 0.55) * 1.6) * 1.38;
      add(
        [
          [shoulderY - length, r, r, end],
          [shoulderY - 0.025 * h, b * 1.28, b * 1.32, x],
          [shoulderY, 0.72 * b, 0.72 * b, x * 0.94],
        ],
        true,
      );
    }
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
    if (pants)
      add(
        [
          [0.055 * h, ankle * 1.7, ankle * 1.8, a],
          [leg * 0.52, thigh * 0.85, thigh * 0.88, a],
          [leg + 0.05 * h, thigh * 1.08, thigh * 1.2, a * 0.95],
        ],
        true,
      );
  }
  if (pants)
    add(
      [
        [leg, hip * 1.04, hip * 0.84],
        [leg + 0.06 * h, hip * 1.07, hip * 0.89],
        [waistY, waist * 1.06, waist * 0.89],
      ],
      true,
    );
  else {
    const len = get(
      garment.toLowerCase() + 'Length',
      garment === 'BLOUSE' ? 0.19 : garment === 'SHIRT' ? 0.4 : 0.59,
      0.1,
      0.8,
    );
    const hem = shoulderY - len;
    const skirt = garment === 'DRESS';
    const rows: [number, number, number][] = [[hem, Math.max(waist, hip) * (skirt ? 1.58 : 1.1), hip * 0.96]];
    if (hem < leg + 0.05 * h) rows.push([leg + 0.05 * h, hip * 1.09, hip * 0.9]);
    if (hem < waistY) rows.push([waistY, waist * 1.1, waist * 0.92]);
    if (hem < chestY) rows.push([chestY, rib * 1.085, chest * 0.9]);
    rows.push([shoulderY, joint * 1.03, chest * 0.58], [0.846 * h, neck * 1.1, neck * 1.1]);
    add(rows, true);
  }
  const ignored = ['outseam', 'legLength', ...(m.legLength > 0 || m.outseam > 0 ? ['inseam'] : [])];
  return { h, parts, estimated: estimated.filter((k) => !ignored.includes(k)), limited };
}

export function studioHtml(model: ReturnType<typeof bodyModel>) {
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<style>body{margin:0;background:radial-gradient(#fffdfa,#eee7de);color:#713B4B;font:14px system-ui;text-align:center}canvas{width:100%;height:calc(100vh - 98px);touch-action:none;display:block}button{font:600 13px system-ui;margin:3px 2px;border:0;border-radius:22px;padding:11px;background:white;color:inherit}#look{background:#713B4B;color:white}</style>
<canvas></canvas><button onclick="view(0)">Front</button><button onclick="view(90)">Side</button><button onclick="view(180)">Back</button><button onclick="zoom(-.2)">−</button><button onclick="zoom(.2)">+</button><br><button id="look" onclick="cloth=!cloth;this.textContent=cloth?'Body only':'Garment outline';draw()">Garment outline</button><button onclick="scale=1;dy=0;view(0)">Reset</button>
<script>
const {h,parts}=${JSON.stringify({ h: model.h, parts: model.parts })},canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d')
let angle=0,scale=1,dy=0,cloth=false,pending=false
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
function view(a){angle=a*Math.PI/180;draw()}
function zoom(step){scale=Math.max(.65,Math.min(3,scale+step));draw()}
let depth,material,image
function draw(){
 const W=canvas.width,H=canvas.height,k=Math.min(H*.91,W*1.58)*scale/h
 dy=Math.min(k*h*.46,Math.max(-k*h*.46,dy))
 const data=image.data,cs=Math.cos(angle),sn=Math.sin(angle)
 depth.fill(-1e5);material.fill(0);data.fill(0)
 // Analytic front intersection of the view ray with each rotated ellipse.
 for(const part of parts){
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
   for(let x=Math.max(0,Math.ceil(center-width));x<=Math.min(W-1,center+width);x++){
    const p=(H-1-y)*W+x,u=x-center
    const z=base+tilt*u+rx*rz/width*Math.sqrt(Math.max(0,1-u*u/(width*width)))
    const old=depth[p],gap=Math.max(0,blend-Math.abs(old-z))
    if(part.cloth){
      if(z>=old-k*.9){depth[p]=Math.max(old,z);material[p]=i<2||i>=r.length-4?2:1}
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
   const light=.59+.42*key+.17*rim+.035*Math.min(1,z/(k*h*.1))
   const spec=17*Math.pow(Math.max(0,(.914-.32*nx-.24*ny)*nz),18)
   const m=material[p],i=4*p
   data[i]=(m===2?207:m?138:235)*light+spec
   data[i+1]=(m===2?163:m?65:218)*light+spec
   data[i+2]=(m===2?119:m?87:198)*light+spec
   data[i+3]=255
 }
 ctx.putImageData(image,0,0)
 ctx.globalCompositeOperation='destination-over'
 ctx.save();ctx.translate(W/2,H/2+dy+k*h*.5);ctx.scale(1,.12)
 const shadow=ctx.createRadialGradient(0,0,0,0,0,k*h*.21)
 shadow.addColorStop(0,'#482c2355');shadow.addColorStop(1,'#482c2300')
 ctx.fillStyle=shadow;ctx.fillRect(-k*h,-k*h,k*h*2,k*h*2);ctx.restore()
 ctx.globalCompositeOperation='source-over'
}
const touches=new Map()
function distance(){const [a,b]=touches.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);touches.set(e.pointerId,e)}
canvas.onpointermove=e=>{
 const last=touches.get(e.pointerId);if(!last)return
 const d=touches.size===2?distance():0;touches.set(e.pointerId,e)
 if(d)scale=Math.min(3,Math.max(.65,scale*distance()/d))
 else{angle+=(e.clientX-last.clientX)*.015;dy+=(e.clientY-last.clientY)*canvas.height/canvas.clientHeight}
 if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;draw()})}
}
canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>touches.delete(e.pointerId)
onresize=()=>{
 const ratio=Math.min(2,Math.sqrt(490000/(canvas.clientWidth*canvas.clientHeight)))
 canvas.width=canvas.clientWidth*ratio;canvas.height=canvas.clientHeight*ratio
 depth=new Float32Array(canvas.width*canvas.height);material=new Uint8Array(depth.length)
 image=ctx.createImageData(canvas.width,canvas.height);draw()
};onresize()
</script>`;
}
