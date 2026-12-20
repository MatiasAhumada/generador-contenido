// Executed only in the offline Chromium media renderer. The direction is JSON,
// never executable code from Codex.
export const THREE_SCENE_SCRIPT = String.raw`
const THREE = window.THREE;
const data = window.DIRECTION;
const viewport = window.RENDER_SIZE;
const stage = new THREE.Scene();
stage.background = new THREE.Color(data.fondo);
const camera = new THREE.PerspectiveCamera(33, viewport.width / viewport.height, .1, 100);
camera.position.set(0, 2.25, 11.2);
camera.lookAt(0, 1.55, 0);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
renderer.setSize(viewport.width, viewport.height, false);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
stage.add(new THREE.HemisphereLight(0xfff8ef, 0x6f6685, 2.15));
const key = new THREE.DirectionalLight(0xffe8cd, 2.4);
key.position.set(-3, 7, 6); key.castShadow = true;
key.shadow.mapSize.set(1024, 1024); stage.add(key);
const fill = new THREE.DirectionalLight(0xb7c9ff, .7);
fill.position.set(4, 4, -2); stage.add(fill);
const mat = (color, roughness = .82) => new THREE.MeshStandardMaterial({ color, roughness });
const ink = new THREE.MeshBasicMaterial({ color: '#241b32', side: THREE.BackSide });
const toon = color => new THREE.MeshToonMaterial({ color });
const mesh = (geometry, material, parent, x=0, y=0, z=0) => {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x,y,z); object.castShadow = true; object.receiveShadow = true;
  parent.add(object); return object;
};
const drawn = (geometry, material, parent, x=0, y=0, z=0) => {
  const shape=mesh(geometry,material,parent,x,y,z);
  const outline=new THREE.Mesh(geometry,ink);
  outline.scale.setScalar(1.055);outline.castShadow=false;shape.add(outline);
  return shape;
};
const box = (x,y,z,m,p,a=0,b=0,c=0) => mesh(new THREE.BoxGeometry(x,y,z),m,p,a,b,c);
const sphere = (r,m,p,x=0,y=0,z=0) => mesh(new THREE.SphereGeometry(r,18,12),m,p,x,y,z);
const floor = box(12,.18,9,mat(data.suelo),stage,0,-.09,0); floor.castShadow=false;
const back = box(12,7,.12,mat(data.fondo),stage,0,3.5,-3.2); back.castShadow=false;
const sideX = { izquierda:-2.4, centro:0, derecha:2.4 };
const castX = { izquierda:-.78, centro:0, derecha:.78 };
for (const item of data.direccion?.escenografia ?? []) {
  const x = sideX[item.lado]; const frame = mat('#66525d');
  if (item.elemento==='espejo' || item.elemento==='ventana') {
    box(1.8,1.75,.12,frame,stage,x,3.25,-3.06);
    box(1.62,1.56,.025,mat(item.elemento==='espejo'?'#b9d9dc':'#98b8cb',.3),stage,x,3.25,-2.98);
    if(item.elemento==='ventana') box(.06,1.56,.04,mat('#e8dfda'),stage,x,3.25,-2.93);
  } else if(item.elemento==='mostrador' || item.elemento==='mesa') {
    box(2.4,.14,.82,mat('#9c6c56'),stage,x,1.03,-1.65);
    box(.14,1.05,.14,mat('#775442'),stage,x-.85,.5,-1.65);
    box(.14,1.05,.14,mat('#775442'),stage,x+.85,.5,-1.65);
  } else if(item.elemento==='estante') {
    for(const y of [1.6,2.45,3.3]) box(1.8,.12,.4,mat('#956a52'),stage,x,y,-2.96);
  } else if(item.elemento==='puerta') {
    box(1.55,3,.13,mat('#aa8067'),stage,x,1.52,-3.05);
    sphere(.07,mat('#e6c97b'),stage,x+.55,1.58,-2.94);
  } else if(item.elemento==='planta') {
    box(.6,.62,.6,mat('#bc8067'),stage,x,.38,-2.7);
    for(const dx of [-.22,0,.2]) sphere(.32,mat('#5a9271'),stage,x+dx,1.12+dx,-2.65);
  } else if(item.elemento==='reloj') {
    const clock=sphere(.46,mat('#f7f3e9'),stage,x,3.25,-2.96);clock.scale.z=.14;
  }
}
const actors=[];
for (const [i,beat] of data.elenco.entries()) {
  const design=data.personajes.find(p=>p.id===beat.personaje); if(!design)continue;
  const root=new THREE.Group(); stage.add(root);
  const size=design.altura==='alta'?1.12:design.altura==='baja'?.87:1;
  root.scale.setScalar(size);
  const silhouette=Array.from(design.nombre).reduce((sum,letter)=>sum+letter.charCodeAt(0),0)%3;
  const skin=toon(design.piel), hair=toon(design.pelo), cloth=toon(design.ropa), dark=toon('#29212d');
  const torsoWidth=[.43,.49,.37][silhouette];
  drawn(new THREE.CapsuleGeometry(torsoWidth,.70,6,12),cloth,root,0,1.30,0);
  drawn(new THREE.SphereGeometry(.44,18,12),cloth,root,0,1.72,0).scale.set(1.18,.34,.85);
  const head=new THREE.Group();root.add(head);head.position.set(0,2.26,0);
  const skull=drawn(new THREE.SphereGeometry(.58,20,16),skin,head);
  skull.scale.set([.96,1.06,.86][silhouette], [1.03,.94,1.10][silhouette],.74);
  const haircut=drawn(new THREE.SphereGeometry(.59,20,12),hair,head,0,.31,-.10);
  haircut.scale.set(1,.48,.80);
  if(design.accesorio==='gorro')drawn(new THREE.BoxGeometry(1.16,.14,.78),hair,head,0,.48,.12);
  if(design.accesorio==='barba'){const beard=drawn(new THREE.SphereGeometry(.35,16,12),hair,head,0,-.35,.16);beard.scale.set(1,.55,.60);}
  if(design.accesorio==='anteojos') for(const x of [-.18,.18]){
    const lens=drawn(new THREE.BoxGeometry(.34,.22,.045),dark,head,x,.02,.43);lens.castShadow=false;
  }
  const eyes=[];
  for(const x of [-.21,.21]) {
    const eye=drawn(new THREE.SphereGeometry(.105,14,10),toon('#fff9ee'),head,x,.055,.45);
    eye.scale.z=.42;
    sphere(.055,dark,eye,0,-.01,.74);
    eyes.push(eye);
  }
  const eyebrows=[];
  for(const x of [-.21,.21]) eyebrows.push(drawn(new THREE.BoxGeometry(.23,.055,.055),hair,head,x,.23,.49));
  const mouth=drawn(new THREE.SphereGeometry(.09,14,10),dark,head,0,-.27,.50);
  mouth.scale.set(1,.27,.36);
  const left=new THREE.Group(),right=new THREE.Group();root.add(left,right);
  left.position.set(-.46,1.74,0);right.position.set(.46,1.74,0);
  for(const [pivot,sgn] of [[left,-1],[right,1]]) {
    const arm=drawn(new THREE.CapsuleGeometry(.105,.55,4,8),skin,pivot,sgn*.05,-.38,.02);
    arm.rotation.z=sgn*.14;
    drawn(new THREE.SphereGeometry(.13,14,10),skin,pivot,sgn*.1,-.78,.03);
  }
  let phone=null;
  if(beat.movil){phone=box(.43,.72,.055,dark,right,.12,-.87,.17);
    const screen=box(.35,.6,.015,mat('#dceff1',.25),right,.12,-.87,.211);screen.castShadow=false;
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=128;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#e9f4ed';ctx.fillRect(0,0,256,128);
    ctx.fillStyle='#1a3034';ctx.font='bold 43px Arial';ctx.textAlign='center';ctx.fillText(String(beat.movil).slice(0,12),128,78);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const text=mesh(new THREE.PlaneGeometry(.34,.22),new THREE.MeshBasicMaterial({map:texture,transparent:true}),right,.12,-.87,.223);
    text.castShadow=false;
  }
  const legs=[];
  for(const x of [-.23,.23]) {const leg=new THREE.Group();root.add(leg);leg.position.set(x,.84,0);
    drawn(new THREE.CapsuleGeometry(.16,.45,4,8),toon('#41404b'),leg,0,-.40,0);
    drawn(new THREE.BoxGeometry(.34,.18,.52),dark,leg,0,-.80,.13);legs.push(leg);}
  actors.push({root,head,left,right,legs,eyes,eyebrows,mouth,beat,design,i});
}
let prop=null, propItem=null, propLid=null;
const kind=data.direccion?.utileria;
if(kind && kind!=='ninguna'){
  prop=new THREE.Group();stage.add(prop);prop.position.set(0,.62,.85);
  if(kind==='agenda'||kind==='documento'){
    box(1.18,.045,.83,mat('#f5e8c7'),prop,-.58,0,0);
    box(1.18,.045,.83,mat('#f5e8c7'),prop,.58,0,0);
    box(.04,.06,.85,mat('#816c7c'),prop,0,0,0);
  }else if(kind==='caja'){
    box(1,.52,.76,mat('#e7b35d'),prop,0,.27,0);
    propLid=box(1.06,.09,.82,mat('#f2c575'),prop,0,.58,0);
    propItem=sphere(.23,mat('#9d6645'),prop,0,.64,0);
    propItem.scale.set(1,.34,1);
  }
  else if(kind==='telefono'||kind==='pantalla')box(.55,.95,.09,mat('#344452'),prop,0,.53,0);
}
const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
window.renderFrame = (time, lockCamera = false) => {
  const r=data.direccion?.ritmo??{anticipacion_s:.2,accion_s:.7,reaccion_s:1.7,cierre_s:3.1};
  const action=ease((time-r.accion_s)/Math.max(.2,r.reaccion_s-r.accion_s));
  const react=ease((time-r.reaccion_s)/Math.max(.2,r.cierre_s-r.reaccion_s));
  for(const a of actors){const {root,head,left,right,legs,eyes,eyebrows,mouth,beat,i}=a;
    const base=castX[beat.lado] + (actors.length>3?(i-(actors.length-1)/2)*.34:0);
    const enter=ease(time/.65);
    root.position.x=base+(beat.entrada==='izquierda'?-1.5:beat.entrada==='derecha'?1.5:0)*(1-enter);
    root.position.z=(i%2)*.35;
    root.position.y=Math.sin(time*9+i)*.045*(1-enter)+Math.sin(time*3+i)*.014;
    root.rotation.z=(beat.gesto==='sorpresa'?-.09:.04)*action*(1-.4*react);
    root.rotation.y=(beat.mirada==='otro'?.13:beat.mirada==='objeto'?-.12:0)*react;
    head.rotation.z=(beat.gesto==='sorpresa'?.16:-.06)*react;
    head.rotation.y=(beat.mirada==='otro'?.25:beat.mirada==='objeto'?-.2:0)*react;
    right.rotation.z=(beat.gesto==='mostrar'||beat.gesto==='senalar'||beat.movil?-2.05:beat.gesto==='sorpresa'?-1.35:-.1)*action;
    left.rotation.z=(beat.gesto==='sorpresa'?.65:beat.gesto==='senalar'?.45:.08)*react;
    legs[0].rotation.x=Math.sin(time*13+i)*.32*(1-enter);
    legs[1].rotation.x=-legs[0].rotation.x;
    for(const eye of eyes)eye.scale.y=beat.gesto==='sorpresa'?1+.45*react:1;
    for(const [index,brow] of eyebrows.entries()) {brow.position.y=.23+(beat.gesto==='sorpresa'?.10:0)*react;brow.rotation.z=(index?1:-1)*(.18*react);}
    mouth.scale.y=beat.gesto==='sorpresa'?.9*react+.27*(1-react):beat.gesto==='sonreir'?.18:.27;
  }
  if(prop){prop.rotation.y=.08*Math.sin(time*2);
    if(propLid)propLid.rotation.x=-.75*action;
    if(propItem){propItem.position.x=data.cambio==='se_mueve'?.9*action:0;
      propItem.position.y=.64+(data.cambio==='se_mueve'?.38*action:0);
      propItem.scale.setScalar(data.cambio==='desaparece'?Math.max(.001,1-action):data.cambio==='aparece'?Math.max(.001,action):1);
      propItem.scale.y*=.34;
    } else {
      prop.position.x=data.cambio==='se_mueve'?.45*action:0;
      prop.scale.setScalar(data.cambio==='aparece'?Math.max(.01,action):data.cambio==='desaparece'?Math.max(.01,1-action):1);
    }
  }
  const c=lockCamera?null:data.direccion?.camara;
  const advance=c&&c.movimiento!=='fija'?ease((time-c.inicio_s)/(c.fin_s-c.inicio_s)):0;
  const baseZ=c?.plano==='detalle'?9.9:c?.plano==='medio'?11.0:11.8;
  camera.position.z=baseZ-(c?.movimiento==='acercar'?Math.min(.6,c.intensidad*3)*advance:0);
  camera.position.x=c?.movimiento==='panear'?.5*advance:0;
  camera.lookAt(0,c?.foco==='objeto'?1.15:1.55,0);
  renderer.render(stage,camera);
};
window.renderFrame(0);
window.THREE_READY=true;
`;
