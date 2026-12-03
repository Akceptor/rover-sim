import * as T from '/three.js';

export function addCoins(world,slotCount){
 if(!slotCount)return [];
 const face=document.createElement('canvas');
 face.width=face.height=128;
 const ctx=face.getContext('2d');
 ctx.fillStyle='#ffcb48';
 ctx.fillRect(0,0,128,128);
 for(const [radius,color,width] of [[56,'#9b5b13',5],[47,'#ffe9a2',3]]){
  ctx.beginPath();
  ctx.arc(64,64,radius,0,Math.PI*2);
  ctx.lineWidth=width;
  ctx.strokeStyle=color;
  ctx.stroke();
 }
 ctx.font='bold 59px sans-serif';
 ctx.textAlign='center';
 ctx.textBaseline='middle';
 ctx.fillStyle='#96540f';
 ctx.fillText('1',64,68);
 const texture=new T.CanvasTexture(face);
 texture.colorSpace=T.SRGBColorSpace;
 const cap=new T.MeshStandardMaterial({map:texture,metalness:.2,roughness:.48,emissive:0x493206});
 const edge=new T.MeshStandardMaterial({color:0xc87812,metalness:.25,roughness:.48});
 const geometry=new T.CylinderGeometry(.17,.17,.045,24);
 const coins=new T.Group();
 coins.name='collectible-coins';
 coins.userData.dispose=()=>texture.dispose();
 world.add(coins);
 return Array.from({length:slotCount},(_,i)=>{
  const coin=new T.Group();
  coin.visible=false;
  const mesh=new T.Mesh(geometry,[edge,cap,cap]);
  mesh.rotation.z=Math.PI/2;
  coin.add(mesh);
  coin.rotation.y=i*2.4;
  coins.add(coin);
  return coin;
 });
}
