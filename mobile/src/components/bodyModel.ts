// Dimensions in centimetres. Each station is [height, transverse radius,
// sagittal radius, lateral offset, forward offset]. Interpolate adjacent rings.
type Ring = [number, number, number, number, number];
export function bodyModel(m: Record<string, number>, unit: 'in' | 'cm', garment: string) {
  const read = (key: string, fallback: number, min: number, max: number) => {
    const v = m[key] * (unit === 'in' ? 2.54 : 1);
    return Number.isFinite(v) && v > 0 ? Math.min(max, Math.max(min, v)) : fallback;
  };
  const h = read('height', 170, 65, 245);
  const get = (key: string, ratio: number, min = 0.03, max = 1.5) => read(key, h * ratio, h * min, h * max);
  const leg = read(
    'inseam',
    read('legLength', get('outseam', 0.61, 0.46, 0.73) - 0.14 * h, 0.32 * h, 0.58 * h),
    0.32 * h,
    0.58 * h,
  );
  const waistY = Math.min(0.696 * h, leg + 0.14 * h),
    shoulderY = 0.82 * h;
  // Ramanujan ellipse perimeter approximation, depth/width ratio q
  const radius = (c: number, q: number) => c / (Math.PI * (3 * (1 + q) - Math.sqrt((3 + q) * (1 + 3 * q))));
  const chest = radius(read('bust', get('chest', 0.55, 0.23), 0.23 * h, h * 1.5), 0.72);
  const waist = radius(get('waist', 0.46, 0.2), 0.8),
    hip = radius(get('hip', 0.57, 0.25), 0.78);
  const neck = get('neck', 0.21, 0.1, 0.45) / (2 * Math.PI),
    shoulder = get('shoulder', 0.24, 0.13, 0.46) / 2;
  const arm = get('armLength', 0.345, 0.19, 0.48),
    b = get('bicep', 0.18, 0.06, 0.44) / 6.28,
    w = get('wrist', 0.095, 0.04, 0.22) / 6.28;
  const thigh = get('thigh', 0.32, 0.12, 0.7) / 6.6,
    ankle = get('ankle', 0.13, 0.05, 0.29) / 6.28;
  const parts: { rings: Ring[]; cloth: boolean }[] = [];
  function add(rows: [number, number, number?, number?, number?][], cloth = false) {
    parts.push({ cloth, rings: rows.map(([y, x, d = x, c = 0, z = 0]) => [y, x, d, c, z]) });
  }
  const chestY = waistY + 0.57 * (shoulderY - waistY);
  add([
    [leg - 0.005 * h, hip * 0.56, hip * 0.45],
    [leg + 0.055 * h, hip, 0.78 * hip, 0, -0.009 * h],
    [waistY, waist, 0.8 * waist],
    [chestY, chest, 0.72 * chest, 0, 0.008 * h],
    [shoulderY - 0.026 * h, shoulder, 0.56 * chest],
    [shoulderY, shoulder * 0.88, 0.44 * chest],
    [0.845 * h, neck, neck],
    [0.9 * h, neck * 0.89],
  ]);
  add([
    [0.867 * h, 0.016 * h, 0.027 * h, 0, 0.023 * h],
    [0.9 * h, 0.043 * h, 0.052 * h, 0, 0.009 * h],
    [0.946 * h, 0.048 * h, 0.061 * h],
    [0.98 * h, 0.039 * h, 0.046 * h],
    [h, 0.002 * h],
  ]);
  const pants = garment === 'TROUSERS';
  for (const s of [-1, 1]) {
    const x = s * Math.max(shoulder * 0.92, Math.min(shoulder + b * 0.58, chest + 0.5 * b)),
      hand = x + s * (0.073 * h + Math.max(0, hip - Math.abs(x)));
    const y = shoulderY - arm;
    add([
      [y - 0.09 * h, 0.5 * w, w, hand],
      [y - 0.05 * h, 1.27 * w, 1.42 * w, hand],
      [y, w, w, hand],
      [y + 0.28 * arm, 1.55 * w, 1.55 * w, hand * 0.76 + x * 0.24],
      [y + 0.51 * arm, 0.81 * b, 0.85 * b, (hand + x) / 2],
      [shoulderY - 0.21 * arm, b, b, x * 0.82 + hand * 0.18],
      [shoulderY - 0.033 * h, 1.07 * b, b, x],
      [shoulderY, 0.5 * b, 0.5 * b, x * 0.96],
    ]);
    if (!pants && m.sleeveLength > 0) {
      const length = Math.min(arm, get('sleeveLength', 0.2));
      const end = x + ((hand - x) * length) / arm;
      const r = (b + (w - b) * Math.max(0, length / arm - 0.55) * 1.6) * 1.3;
      add(
        [
          [shoulderY - length, r, r, end],
          [shoulderY - 0.025 * h, b * 1.23, b * 1.23, x],
          [shoulderY, 0.72 * b, 0.72 * b, x * 0.94],
        ],
        true,
      );
    }
    const a = s * Math.max(thigh, hip * 0.49);
    add([
      [0, ankle * 1.25, 0.067 * h, a, 0.03 * h],
      [0.038 * h, ankle * 1.28, 0.065 * h, a, 0.03 * h],
      [0.068 * h, ankle, ankle, a],
      [leg * 0.33, 0.71 * thigh, 0.77 * thigh, a, -0.011 * h],
      [leg * 0.52, 0.62 * thigh, 0.66 * thigh, a],
      [leg * 0.82, 0.91 * thigh, thigh, a],
      [leg + 0.016 * h, thigh, 1.1 * thigh, a * 0.91],
      [leg + 0.06 * h, 0.67 * thigh, 0.7 * thigh, a * 0.87],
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
    if (hem < chestY) rows.push([chestY, chest * 1.085, chest * 0.9]);
    rows.push([shoulderY, shoulder * 1.03, chest * 0.58], [0.846 * h, neck * 1.1, neck * 1.1]);
    add(rows, true);
  }
  return { h, parts };
}

export function studioHtml(model: ReturnType<typeof bodyModel>) {
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<style>body{margin:0;background:radial-gradient(#fffdfa,#eee7de);color:#713B4B;font:14px system-ui;text-align:center}canvas{width:100%;height:calc(100vh - 98px);touch-action:none;display:block}button{font:600 13px system-ui;margin:3px 2px;border:0;border-radius:22px;padding:11px;background:white;color:inherit}#look{background:#713B4B;color:white}</style>
<canvas></canvas><button onclick="view(0)">Front</button><button onclick="view(90)">Side</button><button onclick="view(180)">Back</button><button onclick="zoom(-.2)">−</button><button onclick="zoom(.2)">+</button><br><button id="look" onclick="cloth=!cloth;this.textContent=cloth?'Body only':'Garment outline';draw()">Garment outline</button><button onclick="scale=1;dy=0;view(0)">Reset</button>
<script>
const {h,parts}=${JSON.stringify(model)},canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d')
let angle=0,scale=1,dy=0,cloth=false,last
function view(a){angle=a*Math.PI/180;draw()}
function zoom(step){scale=Math.max(.65,Math.min(3,scale+step));draw()}
function draw(){
 const W=canvas.width,H=canvas.height,k=Math.min(H*.91,W*1.58)*scale/h
 ctx.clearRect(0,0,W,H);ctx.fillStyle='#56243916';ctx.beginPath();ctx.ellipse(W/2,H/2+dy+k*h/2,k*h*.21,k*h*.025,0,0,7);ctx.fill()
 const faces=[],cs=Math.cos(angle),sn=Math.sin(angle)
 for(const part of parts){
 if(part.cloth&&!cloth)continue
 let prev
 for(const [y,rx,rz,x,z] of part.rings){
 const ring=[]
 for(let i=0;i<=40;i++){
 const t=i*Math.PI/20,X=x+rx*Math.sin(t),Z=z+rz*Math.cos(t)
 ring.push([W/2+k*(X*cs+Z*sn),H/2+dy+k*(h/2-y),Z*cs-X*sn])
 if(prev&&i){
 const p=[prev[i-1],prev[i],ring[i],ring[i-1]],u=p[1][0]-p[0][0],v=(p[1][2]-p[0][2])*k
 if(u<=0)continue
 const normal=Math.hypot(u,v)
 const slope=(p[3][2]-p[0][2])*k/(p[0][1]-p[3][1]||1)
 const light=((.82*u+.46*v)/normal-.43*slope)/Math.hypot(1,slope)
 faces.push([p.reduce((s,r)=>s+r[2],0),p,part.cloth?'hsl(342,31%,'+(21+light*20)+'%)':'hsl(28,29%,'+(51+light*30)+'%)'])
 }}
 prev=ring
 }}
 faces.sort((a,b)=>a[0]-b[0])
 for(const [,p,color] of faces){ctx.beginPath();for(const r of p)ctx.lineTo(r[0],r[1]);ctx.closePath();ctx.fillStyle=ctx.strokeStyle=color;ctx.fill();ctx.stroke()}
}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);last=e}
canvas.onpointermove=e=>{if(!last)return;angle+=(e.clientX-last.clientX)*.018;dy=Math.min(canvas.height/1.5,Math.max(-canvas.height/1.5,dy+2*(e.clientY-last.clientY)));last=e;draw()}
canvas.onlostpointercapture=()=>last=null
onresize=()=>{canvas.width=canvas.clientWidth*2;canvas.height=canvas.clientHeight*2;draw()};onresize()
</script>`;
}
