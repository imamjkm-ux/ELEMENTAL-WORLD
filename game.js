(() => {
"use strict";
const $ = id => document.getElementById(id);
const showError = msg => { $("errorText").textContent = msg; $("errorBox").style.display = "flex"; };
if (!window.THREE) { showError("Three.js gagal dimuat. Sambungkan internet atau tambahkan three.min.js ke folder game."); return; }

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8bd0e8);
scene.fog = new THREE.Fog(0x8bd0e8, 35, 100);
const camera = new THREE.PerspectiveCamera(65, innerWidth/innerHeight, .1, 180);
const renderer = new THREE.WebGLRenderer({canvas:$("game"),antialias:false,powerPreference:"low-power"});
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled = false;
const clock = new THREE.Clock();
scene.add(new THREE.HemisphereLight(0xdff5ff,0x66734b,1.65));
const sun = new THREE.DirectionalLight(0xffedc4,1.25); sun.position.set(-15,25,12); scene.add(sun);

const mat = (color, roughness=1) => new THREE.MeshStandardMaterial({color,roughness});
const mats = {
 grass:mat(0x5b9b58), sand:mat(0xd8c18a), water:mat(0x3a9fc2), trunk:mat(0x765037),
 leaf:mat(0x287b4b), rock:mat(0x77828b), wood:mat(0x98653e), skin:mat(0xf0bd91),
 cloth:mat(0x3474a6), gold:mat(0xe7b94f), white:mat(0xf0f0e8)
};
const ground = new THREE.Mesh(new THREE.CylinderGeometry(31,34,2,48),mats.grass);
ground.position.y=-1; ground.receiveShadow=true; scene.add(ground);
const shore = new THREE.Mesh(new THREE.CylinderGeometry(34,36,1.3,48),mats.sand); shore.position.y=-1.8; scene.add(shore);
const sea = new THREE.Mesh(new THREE.CircleGeometry(120,64),mats.water); sea.rotation.x=-Math.PI/2; sea.position.y=-2.55; scene.add(sea);
const islandLimit=27;
function box(parent,w,h,d,material,x,y,z){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);parent.add(m);return m;}
function sphere(parent,r,material,x,y,z){const m=new THREE.Mesh(new THREE.SphereGeometry(r,10,8),material);m.position.set(x,y,z);parent.add(m);return m;}
function tree(x,z,s=1){const g=new THREE.Group();box(g,.55*s,2*s,.55*s,mats.trunk,0,1*s,0);const crown=new THREE.Mesh(new THREE.ConeGeometry(1.35*s,3*s,7),mats.leaf);crown.position.y=3*s;g.add(crown);g.position.set(x,0,z);scene.add(g);}
for(let i=0;i<23;i++){const a=i/23*Math.PI*2,r=20+(i%3)*2;tree(Math.cos(a)*r,Math.sin(a)*r,.75+(i%3)*.16);}
for(let i=0;i<13;i++){const a=i*2.4,r=5+(i%4)*4;const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.55+(i%3)*.18,0),mats.rock);rock.position.set(Math.cos(a)*r,.1,Math.sin(a)*r);rock.rotation.set(a,a*.7,0);scene.add(rock);}
const path = new THREE.Mesh(new THREE.RingGeometry(4.1,5.3,32),mat(0xc7a875));path.rotation.x=-Math.PI/2;path.position.y=.025;scene.add(path);

// Village hut
const hut=new THREE.Group();box(hut,5,3.2,4,mats.wood,0,1.6,0);
const roof=new THREE.Mesh(new THREE.ConeGeometry(3.7,2.2,4),mat(0x684532));roof.rotation.y=Math.PI/4;roof.position.y=4.1;hut.add(roof);
box(hut,1.1,2,.12,mat(0x35271f),0,1,2.08);hut.position.set(-7,0,-5);scene.add(hut);
const sign=box(scene,1.5,1.2,.15,mats.wood,-7,2.3,-8); 

// Player low-poly adventurer
const player=new THREE.Group();const body= new THREE.Group();player.add(body);
sphere(body,.48,mat(0x2f6d9a),0,1.35,0);sphere(body,.34,mats.skin,0,2.05,0);
sphere(body,.09,mat(0x222222),-.13,2.08,.29);sphere(body,.09,mat(0x222222),.13,2.08,.29);
const cape=box(body,.75,.95,.12,mat(0x27364e),0,1.35,-.34);cape.rotation.x=-.12;
const armL=box(body,.2,.75,.2,mats.skin,-.58,1.35,0),armR=box(body,.2,.75,.2,mats.skin,.58,1.35,0);
player.position.set(0,0,7);scene.add(player);
let facing=0, camYaw=0, camPitch=.22, vertical=0, onGround=true;
const playerStats={hp:100,maxHp:100,level:1,exp:0,next:50,damage:12};
let currentElement="Api", lastAttack=0, lastSkill=[0,0], invuln=0;
const elements=[
{name:"Api",color:0xff542e,damage:1.05,skills:["Bola Api","Hujan Bara"]},
{name:"Air",color:0x38bce8,damage:1.0,skills:["Peluru Air","Gelombang"]},
{name:"Tanah",color:0xb58a55,damage:1.1,skills:["Batu Lontar","Retakan Bumi"]},
{name:"Angin",color:0x8de7b2,damage:.98,skills:["Pisau Angin","Pusaran"]},
{name:"Petir",color:0xffe45c,damage:1.04,skills:["Kilat","Rantai Petir"]},
{name:"Es",color:0x9beaff,damage:1.02,skills:["Pecahan Es","Nova Beku"]}
];
const inventory={"Monster Core":0,"Fire Crystal":0,"Earth Stone":0,"Gold":0};
const quests=[
{id:"talk",name:"Kenalan dengan Warga",desc:"Bicara dengan Penduduk Desa.",target:1,progress:0,reward:20,done:false,accepted:false},
{id:"slime",name:"Pembersihan Slime",desc:"Kalahkan 3 Slime di sekitar pulau.",target:3,progress:0,reward:45,done:false,accepted:false},
{id:"fire",name:"Ancaman Api",desc:"Kalahkan 1 Monster Api.",target:1,progress:0,reward:60,done:false,accepted:false}
];
let monsters=[], npcs=[], particles=[], toastTimer;
function toast(t){const el=$("toast");el.textContent=t;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),1700);}
function makeLabel(text,color="#fff"){const c=document.createElement("canvas"),ctx=c.getContext("2d");c.width=256;c.height=64;ctx.fillStyle="rgba(9,20,30,.78)";ctx.roundRect?ctx.roundRect(4,8,248,48,12):ctx.fillRect(4,8,248,48);ctx.fill();ctx.font="bold 25px sans-serif";ctx.textAlign="center";ctx.fillStyle=color;ctx.fillText(text,128,42);const tex=new THREE.CanvasTexture(c);const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false}));s.scale.set(2.8,.7,1);return s;}
function createNPC(name,role,x,z,color,dialog){const g=new THREE.Group();sphere(g,.38,mat(color),0,1.35,0);sphere(g,.29,mats.skin,0,2,0);box(g,.17,.6,.17,mats.skin,-.48,1.35,0);box(g,.17,.6,.17,mats.skin,.48,1.35,0);const label=makeLabel(name,"#ffe7a1");label.position.y=2.8;g.add(label);g.position.set(x,0,z);scene.add(g);const n={name,role,group:g,dialog};npcs.push(n);return n;}
createNPC("Mira • Penduduk","penduduk",-5,-2,0x4e9b75,"Selamat datang di Pulau Elemental! Monster kecil muncul di padang rumput. Temui Penjaga Arka jika kamu ingin belajar bertarung.");
createNPC("Arka • Pemberi Quest","quest",-10,-4,0x3474b9,"Aku punya tugas untuk petualang baru. Bantu warga, kalahkan Slime, lalu hentikan Monster Api. Ambil quest yang tersedia!");
createNPC("Bram • Penjaga","guard",2,-5,0xb58a3e,"Aku menjaga desa ini. Pilih elemen yang cocok dengan gaya bertarungmu. Hati-hati, monster akan mengejarmu jika terlalu dekat.");

function makeMonster(type,x,z){
 const cfg={Slime:{color:0x48d47b,hp:35,damage:7,xp:12,scale:.85,drop:"Monster Core"},Api:{color:0xff542e,hp:65,damage:11,xp:25,scale:1.1,drop:"Fire Crystal"},Batu:{color:0x92989e,hp:90,damage:9,xp:30,scale:1.25,drop:"Earth Stone"} }[type];
 const g=new THREE.Group();const core=new THREE.Mesh(type==="Slime"?new THREE.SphereGeometry(.75,12,9):new THREE.DodecahedronGeometry(.72,0),mat(cfg.color));core.position.y=.8;core.scale.y=type==="Slime"?.72:1;g.add(core);
 if(type==="Api"){const flame=new THREE.Mesh(new THREE.ConeGeometry(.35,.8,6),mat(0xffb02e));flame.position.y=1.55;g.add(flame);}
 if(type==="Batu"){for(let i=0;i<3;i++){const spike=new THREE.Mesh(new THREE.ConeGeometry(.2,.6,5),mat(0x69737d));spike.position.set((i-1)*.35,1.35,0);g.add(spike);}}
 sphere(g,.09,mat(0x161616),-.23,1,.58);sphere(g,.09,mat(0x161616),.23,1,.58);
 const label=makeLabel(type+"  "+cfg.hp,"#ffffff");label.position.y=2.25;g.add(label);
 g.position.set(x,0,z);scene.add(g);
 monsters.push({type,group:g,core,hp:cfg.hp,maxHp:cfg.hp,damage:cfg.damage,xp:cfg.xp,drop:cfg.drop,home:new THREE.Vector3(x,0,z),state:"patrol",attack:0,dead:false,phase:Math.random()*5,label});
}
makeMonster("Slime",5,1);makeMonster("Slime",9,7);makeMonster("Slime",-1,-10);makeMonster("Api",14,-7);makeMonster("Batu",-15,8);makeMonster("Batu",16,12);

function addParticle(pos,color,size=.22,count=8){for(let i=0;i<count;i++){const m=new THREE.Mesh(new THREE.SphereGeometry(size*(.5+Math.random()),6,5),new THREE.MeshBasicMaterial({color,transparent:true,opacity:1}));m.position.copy(pos);scene.add(m);particles.push({mesh:m,vel:new THREE.Vector3((Math.random()-.5)*3,Math.random()*3,(Math.random()-.5)*3),life:.55+Math.random()*.4});}}
function updateHUD(){
 $("playerLevel").textContent="Lv. "+playerStats.level;$("hpText").textContent=Math.ceil(playerStats.hp)+" / "+playerStats.maxHp;
 $("hpFill").style.width=(playerStats.hp/playerStats.maxHp*100)+"%";$("expText").textContent=playerStats.exp+" / "+playerStats.next;$("expFill").style.width=(playerStats.exp/playerStats.next*100)+"%";
 $("statusText").textContent=currentElement+" Element";$("questMiniText").textContent=activeQuestText();
 $("inventoryList").innerHTML=Object.entries(inventory).map(([k,v])=>`<div class="invRow"><span>${k}</span><b>${v}</b></div>`).join("");
 $("questList").innerHTML=quests.map(q=>`<div class="questRow"><span>${q.name}${q.done?" ✓":""}<br><small>${q.desc}</small></span><b>${q.progress}/${q.target}</b></div>`).join("");
}
function activeQuestText(){const q=quests.find(q=>q.accepted&&!q.done);return q?`${q.name}: ${q.progress}/${q.target}`:"Temui Arka untuk mengambil quest";}
function gainExp(v){playerStats.exp+=v;while(playerStats.exp>=playerStats.next){playerStats.exp-=playerStats.next;playerStats.level++;playerStats.next=Math.round(playerStats.next*1.35);playerStats.maxHp+=12;playerStats.hp=playerStats.maxHp;playerStats.damage+=2;toast("LEVEL UP! Level "+playerStats.level);}updateHUD();}
function progressQuest(id){const q=quests.find(q=>q.id===id);if(!q||!q.accepted||q.done)return;q.progress=Math.min(q.target,q.progress+1);if(q.progress>=q.target){q.done=true;gainExp(q.reward);toast("Quest selesai: +"+q.reward+" EXP");}updateHUD();}
function showDialog(n){$("dialogName").textContent=n.name;$("dialogText").textContent=n.dialog;$("dialogPanel").classList.remove("hidden");$("dialogAccept").style.display=n.role==="quest"?"block":"none";$("dialogAccept").onclick=()=>{const q=quests.find(q=>!q.accepted&&!q.done);if(q){q.accepted=true;toast("Quest diterima: "+q.name);updateHUD();}else toast("Semua quest sudah diambil atau selesai.");$("dialogPanel").classList.add("hidden");};}
let nearbyNPC=null,nearbyMonster=null;
function nearest(){
 let best=3.2;nearbyNPC=null;for(const n of npcs){const d=player.position.distanceTo(n.group.position);if(d<best){best=d;nearbyNPC=n;}}
 $("btnInteract").classList.toggle("hidden",!nearbyNPC);
}
function nearestMonster(){let best=5;nearbyMonster=null;for(const m of monsters){if(m.dead)continue;const d=player.position.distanceTo(m.group.position);if(d<best){best=d;nearbyMonster=m;}}}
function hitMonster(m,damage,color){if(!m||m.dead)return;m.hp-=damage;addParticle(m.group.position.clone().add(new THREE.Vector3(0,1,0)),color,.16,7);m.label.material.color.setHex(0xffffff);m.label.material.map.dispose();m.label=makeLabel(m.type+"  "+Math.max(0,Math.ceil(m.hp)),"#fff");m.label.position.y=2.25;m.group.add(m.label);
 if(m.hp<=0){m.dead=true;addParticle(m.group.position.clone().add(new THREE.Vector3(0,1,0)),color,.3,18);scene.remove(m.group);inventory[m.drop]=(inventory[m.drop]||0)+1;inventory.Gold+=5;inventory["Monster Core"]+=m.type==="Slime"?1:0;gainExp(m.xp);if(m.type==="Slime")progressQuest("slime");if(m.type==="Api")progressQuest("fire");toast(m.type+" dikalahkan! +"+m.xp+" EXP");updateHUD();}}
function attack(skillIndex=-1){
 const now=performance.now();if(skillIndex<0&&now-lastAttack<550)return;if(skillIndex>=0&&now-lastSkill[skillIndex]<[2600,5200][skillIndex]){toast("Skill masih cooldown!");return;}
 if(skillIndex<0)lastAttack=now;else lastSkill[skillIndex]=now;
 nearestMonster();const el=elements.find(e=>e.name===currentElement),skillColor=el.color;
 const skillName=skillIndex<0?"Basic Attack":el.skills[skillIndex];
 const radius=skillIndex===1?7:skillIndex===0?6:4.5;
 const damage=Math.round(playerStats.damage*(skillIndex<0?1:skillIndex===0?1.8:2.5)*el.damage);
 const forward=new THREE.Vector3(Math.sin(facing),0,Math.cos(facing));
 let targets=monsters.filter(m=>!m.dead&&player.position.distanceTo(m.group.position)<radius);
 targets=targets.filter(m=>{const dir=m.group.position.clone().sub(player.position).normalize();return dir.dot(forward)>.0||player.position.distanceTo(m.group.position)<1.8;});
 if(!targets.length){toast(skillName+" • tidak ada target");return;}
 targets.forEach(m=>hitMonster(m,damage,skillColor));
 addParticle(player.position.clone().add(new THREE.Vector3(0,1.4,0)).add(forward.multiplyScalar(1.2)),skillColor,.25,skillIndex===1?20:12);
 toast(skillName+" • "+damage+" DMG");
}
function hurtPlayer(dmg){if(invuln>0)return;playerStats.hp=Math.max(0,playerStats.hp-dmg);invuln=1.0;addParticle(player.position.clone().add(new THREE.Vector3(0,1,0)),0xff4c4c,.18,8);updateHUD();if(playerStats.hp<=0){playerStats.hp=playerStats.maxHp;player.position.set(0,0,7);toast("Kamu tumbang! Kembali ke desa.");updateHUD();}}
function makeElementUI(){$("elementChoices").innerHTML=elements.map(e=>`<button class="elementChoice" data-element="${e.name}" style="border-color:#${e.color.toString(16).padStart(6,"0")}">${e.name}</button>`).join("");document.querySelectorAll("[data-element]").forEach(b=>b.onclick=()=>{currentElement=b.dataset.element;$("elementPanel").classList.add("hidden");toast("Elemen "+currentElement+" dipilih");updateHUD();});}
makeElementUI();updateHUD();

// Touch joystick and right-side camera drag
let joyPointer=null,joyOrigin={x:0,y:0},moveInput={x:0,y:0},cameraPointer=null,lastTouch={x:0,y:0};
const joyZone=$("joyZone"),joyBase=$("joyBase"),joyKnob=$("joyKnob");
joyZone.addEventListener("pointerdown",e=>{joyPointer=e.pointerId;joyZone.setPointerCapture(e.pointerId);joyOrigin={x:e.clientX,y:e.clientY};joyBase.style.left=e.clientX+"px";joyBase.style.top=e.clientY+"px";joyBase.style.bottom="auto";joyBase.classList.add("active");moveJoy(e);});
function moveJoy(e){if(joyPointer!==e.pointerId)return;let dx=e.clientX-joyOrigin.x,dy=e.clientY-joyOrigin.y,l=Math.hypot(dx,dy),max=48;if(l>max){dx=dx/l*max;dy=dy/l*max;}moveInput.x=dx/max;moveInput.y=dy/max;joyKnob.style.left=`calc(50% + ${dx}px)`;joyKnob.style.top=`calc(50% + ${dy}px)`;}
joyZone.addEventListener("pointermove",moveJoy);
function endJoy(e){if(joyPointer!==e.pointerId)return;joyPointer=null;moveInput={x:0,y:0};joyBase.classList.remove("active");joyBase.style.top="auto";joyBase.style.bottom="85px";joyBase.style.left="95px";joyKnob.style.left="50%";joyKnob.style.top="50%";}
joyZone.addEventListener("pointerup",endJoy);joyZone.addEventListener("pointercancel",endJoy);
$("game").addEventListener("pointerdown",e=>{if(e.clientX>innerWidth*.48){cameraPointer=e.pointerId;lastTouch={x:e.clientX,y:e.clientY};}});
$("game").addEventListener("pointermove",e=>{if(cameraPointer!==e.pointerId)return;const dx=e.clientX-lastTouch.x,dy=e.clientY-lastTouch.y;camYaw-=dx*.006;camPitch=Math.max(-.05,Math.min(.65,camPitch+dy*.003));lastTouch={x:e.clientX,y:e.clientY};});
$("game").addEventListener("pointerup",e=>{if(cameraPointer===e.pointerId)cameraPointer=null;});
$("btnJump").addEventListener("pointerdown",e=>{e.preventDefault();if(onGround){vertical=7.5;onGround=false;}});
$("btnAttack").onclick=()=>attack(-1);$("btnSkill1").onclick=()=>attack(0);$("btnSkill2").onclick=()=>attack(1);
$("btnInteract").onclick=()=>{if(nearbyNPC){showDialog(nearbyNPC);if(nearbyNPC.role==="penduduk")progressQuest("talk");}};
$("btnElements").onclick=()=>$("elementPanel").classList.toggle("hidden");
$("btnInventory").onclick=()=>$("inventoryPanel").classList.toggle("hidden");
$("btnQuests").onclick=()=>$("questPanel").classList.toggle("hidden");
$("dialogClose").onclick=()=>$("dialogPanel").classList.add("hidden");
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>$(b.dataset.close).classList.add("hidden"));

function updateMonsterAI(dt,time){
 for(const m of monsters){if(m.dead)continue;const pos=m.group.position,dist=pos.distanceTo(player.position);m.phase+=dt*3;
  if(dist<10){m.state="chase";const dir=player.position.clone().sub(pos);dir.y=0;dir.normalize();if(dist>1.65)pos.addScaledVector(dir,dt*(m.type==="Batu"?1.5:2.25));else if(time-m.attack>1.45){m.attack=time;hurtPlayer(m.damage);}}
  else{m.state="patrol";const target=m.home.clone().add(new THREE.Vector3(Math.sin(time*.45+m.phase)*2,0,Math.cos(time*.4+m.phase)*2));const dir=target.sub(pos);if(dir.length()>.25){dir.normalize();pos.addScaledVector(dir,dt*.65);}}
  m.group.position.y=Math.abs(Math.sin(time*4+m.phase))*(m.type==="Slime"?.13:.04);m.group.rotation.y+=dt*.5;
 }
}
function animate(){
 requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04),time=clock.elapsedTime;
 const forward=new THREE.Vector3(Math.sin(camYaw),0,Math.cos(camYaw)),right=new THREE.Vector3(forward.z,0,-forward.x);
 const move=forward.clone().multiplyScalar(-moveInput.y).add(right.multiplyScalar(moveInput.x));
 if(move.lengthSq()>.01){move.normalize();const speed=moveInput.x||moveInput.y?5.2:0;player.position.addScaledVector(move,dt*speed);facing=Math.atan2(move.x,move.z);body.rotation.y=facing;armL.rotation.x=Math.sin(time*10)*.25;armR.rotation.x=-Math.sin(time*10)*.25;}
 player.position.x=Math.max(-islandLimit,Math.min(islandLimit,player.position.x));player.position.z=Math.max(-islandLimit,Math.min(islandLimit,player.position.z));
 vertical-=18*dt;player.position.y+=vertical*dt;if(player.position.y<=0){player.position.y=0;vertical=0;onGround=true;}
 invuln=Math.max(0,invuln-dt);
 updateMonsterAI(dt,time);nearest();nearestMonster();
 const target=new THREE.Vector3(player.position.x,player.position.y+1.4,player.position.z);
 const offset=new THREE.Vector3(Math.sin(camYaw)*Math.cos(camPitch),.25+Math.sin(camPitch),Math.cos(camYaw)*Math.cos(camPitch)).multiplyScalar(7);
 camera.position.lerp(target.clone().add(offset),.12);camera.lookAt(target);
 for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;p.mesh.position.addScaledVector(p.vel,dt);p.vel.y-=4*dt;p.mesh.material.opacity=Math.max(0,p.life);if(p.life<=0){scene.remove(p.mesh);p.mesh.geometry.dispose();p.mesh.material.dispose();particles.splice(i,1);}}
 $("infoText").textContent="MONSTER: "+monsters.filter(m=>!m.dead).length+" • "+Math.round(1/dt)+" FPS";
 renderer.render(scene,camera);
}
window.addEventListener("resize",()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
$("loading").classList.add("hide");setTimeout(()=>$("loading").remove(),700);
animate();
})();