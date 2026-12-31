// Fixed, offline Three.js module body. Only numeric pose data and captions cross the process boundary.
export const CARTOON_PROBE = `
const T = window.THREE;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(39, 9/16, .1, 50);
const renderer = new T.WebGLRenderer({antialias:true});
renderer.setSize(540,960);
document.body.append(renderer.domElement);
scene.background = new T.Color(0x142340);
scene.add(new T.HemisphereLight(0xfff4da,0x8792cf,1.9));
const key = new T.DirectionalLight(0xffe2b5,2.4);
key.position.set(4,6,5);
scene.add(key);
function oval(parent,color,x,y,z,a,b,c) {
  const mesh = new T.Mesh(new T.SphereGeometry(1,32,24),new T.MeshStandardMaterial({color}));
  mesh.position.set(x,y,z);
  mesh.scale.set(a,b,c);
  parent.add(mesh);
  return mesh;
}
const gold=0xffa62e, ink=0x151832, aqua=0x30dcc2;
oval(scene,0x235778,0,.7,-3,2.7,2.7,.2);
oval(scene,0x233555,0,.7,-2.9,2.5,2.5,.2);
oval(scene,aqua,0,-1.51,0,2,.14,1.6);
oval(scene,ink,0,-1.46,0,1.96,.13,1.56);
const bot = new T.Group();
scene.add(bot);
oval(bot,gold,0,-.33,0,.52,.68,.42);
oval(bot,ink,0,-.29,.4,.22,.22,.05);
oval(bot,aqua,0,-.29,.45,.14,.14,.03);
oval(bot,gold,0,.65,0,.83,.65,.6);
oval(bot,ink,0,.65,.41,.71,.47,.3);
oval(bot,ink,0,1.42,0,.03,.22,.03);
oval(bot,aqua,0,1.64,0,.12,.12,.12);
for(const sign of [-1,1]){
  oval(bot,aqua,sign*.28,.7,.693,.073,.15,.04);
  oval(bot,gold,sign*.29,-1.11,.05,.23,.23,.32);
  oval(bot,ink,sign*.8,.6,0,.12,.22,.2);
}
function arm(x){
  const joint = new T.Group();
  joint.position.set(x,-.06,0);
  bot.add(joint);
  oval(joint,ink,0,-.29,0,.105,.37,.105);
  oval(joint,gold,0,-.61,0,.17,.21,.16);
  return joint;
}
arm(-.5).rotation.z=-.29;
const wave=arm(.5);
const canvas=document.createElement('canvas');
canvas.width=540;
canvas.height=960;
const ctx=canvas.getContext('2d');
const stations=[
  [0x142340,0x73dffa,6,3],
  [0x452351,0xff99b6,3,6],
  [0x103f45,0x8fe082,8,2],
  [0x512931,0xffbb60,4,4],
  [0x231d59,0xc1acff,2,8]
].map(([sky,tint,columns,rows])=>{
  const group=new T.Group();
  scene.add(group);
  group.visible=false;
  for(let column=0;column<columns;column++){
    for(let row=0;row<rows;row++){
      const light=new T.Mesh(new T.BoxGeometry(3.6/columns,.98/rows,.04),new T.MeshBasicMaterial({color:tint}));
      light.position.set(((column+.5)/columns-.5)*4.3,1.55+row*1.55/rows,-2.1);
      group.add(light);
    }
  }
  return {sky,group};
});
window.capturePose=({shot,lift,caption,time,stage})=>{
  if(Number.isInteger(stage)){
    stations.forEach(({group},index)=>{group.visible=index===stage});
    scene.background.setHex(stations[stage].sky);
  }
  camera.position.set(...[[0,.4,7.6],[1.45,.7,5.9],[-1.6,.3,7]][shot]);
  camera.lookAt(0,.1,0);
  wave.rotation.z=.34+lift*2.25;
  bot.rotation.y=.15*Math.sin(time*4);
  renderer.render(scene,camera);
  ctx.drawImage(renderer.domElement,0,0);
  ctx.fillStyle='#101932';
  ctx.fillRect(94,790,352,82);
  ctx.fillStyle='#ffffff';
  ctx.font='bold 48px Arial';
  ctx.textAlign='center';
  ctx.fillText(caption,270,848,328);
  return canvas.toDataURL().split(',')[1];
};
window.THREE_READY=true;
`;
