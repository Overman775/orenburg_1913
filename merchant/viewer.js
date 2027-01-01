import * as T from './engine.js'
import {GLTFLoader, OrbitControls, RoomEnvironment} from './engine.js'
import {initGallery} from './gallery.js'
const $=id=>document.getElementById(id), press=(el,v)=>el.setAttribute('aria-pressed',String(v))
const prefersStill=matchMedia('(prefers-reduced-motion: reduce)').matches
const opt=new URLSearchParams(location.hash.slice(1))
const clamp=T.MathUtils.clamp
const mod=x=>x-Math.floor(x)
const keys=['single','both','wipe']
const stats=JSON.parse($('metrics').textContent)
const labels={body:'В полный рост',face:'Портрет',suit:'Костюм',neck:'Плечи',waist:'Пояс',side:'Профиль',rear:'Со спины'}
const online=true
const modalOpen=()=>!!document.querySelector('dialog[open]')
function message(title,hint,onRetry){
 const box=$('loading')
 box.hidden=false
 box.dataset.state='error'
 box.textContent=title
 const info=document.createElement('small')
 info.textContent=hint;box.appendChild(info)
 const retry=document.createElement('button')
 retry.textContent='Повторить';retry.onclick=onRetry
 box.appendChild(retry)
}
async function start(){
 initGallery()
 const area=$('stage')
 const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFShadowMap
 renderer.toneMapping=T.AgXToneMapping
 renderer.toneMappingExposure=1.27
 renderer.autoClear=false
 area.prepend(renderer.domElement)
 const pm=new T.PMREMGenerator(renderer),env=new RoomEnvironment()
 const room=pm.fromScene(env,.035)
 env.dispose();pm.dispose()
 const camera=new T.PerspectiveCamera(19,1,.025,320)
 const controls=new OrbitControls(camera,renderer.domElement)
 controls.enableDamping=true;controls.dampingFactor=.145;controls.enablePan=true
 controls.minDistance=.39;controls.maxDistance=188
 controls.maxPolarAngle=Math.PI*.59;controls.minPolarAngle=Math.PI*.08;controls.zoomSpeed=.835

 const stamp=document.createElement('canvas')
 stamp.width=stamp.height=128
 const context=stamp.getContext('2d'),gradient=context.createRadialGradient(64,64,0,64,64,64)
 gradient.addColorStop(0,'#ffffffff');gradient.addColorStop(.23,'#ffffffc9');gradient.addColorStop(.62,'#ffffff40');gradient.addColorStop(1,'#ffffff00')
 context.fillStyle=gradient;context.fillRect(0,0,128,128)
 const contactMap=new T.CanvasTexture(stamp)
 const clay=new T.MeshStandardMaterial({color:0xbeb4a9,roughness:.71,metalness:0,side:T.DoubleSide})
 const dark=new T.MeshStandardMaterial({color:0x40545f,roughness:.88,metalness:0,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:1.55,polygonOffsetUnits:1.7})
 const line=new T.MeshBasicMaterial({color:0xf5cd89,wireframe:true,depthWrite:false,transparent:true,opacity:.54,side:T.FrontSide})
 function actor(gltf){
   const world=new T.Scene(),root=gltf.scene
   world.environment=room.texture
   world.environmentIntensity=.28
   world.add(root)
   function light(color,strength,x,y,z){
     const o=new T.DirectionalLight(color,strength)
     o.position.set(x,y,z);o.target.position.set(0,1,0)
     world.add(o,o.target)
     return o
   }
   const key=light(0xffe8d9,2.4,-2.8,5.3,4.25)
   key.castShadow=true
   Object.assign(key.shadow.camera,{near:.25,far:13,left:-1.36,right:1.36,bottom:-1.36,top:1.36})
   key.shadow.mapSize.set(2048,2048);key.shadow.bias=-.00019;key.shadow.normalBias=.0018;key.shadow.radius=5
   light(0xe0ecff,.97,3.5,2.85,3.2)
   light(0xffdfbc,1.63,1.25,3.75,-3.9)
   world.add(new T.HemisphereLight(0xfffaff,0xc3ac96,.48))
   const ground=new T.Group();world.add(ground)
   const floor=new T.Mesh(new T.PlaneGeometry(12,12),new T.ShadowMaterial({color:0x111416,opacity:.154,depthWrite:false}))
   floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;floor.position.y=-.001;ground.add(floor)
   const spots=[],meshes=[],materials=[]
   let head=null
   function spot(bone,w,h,op,off=0,toe=false){
      const patch=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:contactMap,transparent:true,color:0x0b0e10,depthWrite:false,opacity:op}))
      patch.rotation.x=-Math.PI/2;ground.add(patch)
      if(bone)spots.push({patch,bone,off,op,toe})
   }
   spot(null,1.26,1.44,.235)
   root.traverse(o=>{

      if(o.isBone){
         const k=o.name.toLowerCase()
         if(k==='head')head=o
         if(k.startsWith('foot')){
            spot(o,.26,.36,.68)
            spot(o,.225,.299,.53,.145,true)
         }
         if(k.startsWith('toe'))spot(o,.24,.31,.69,0,true)
      }
      if(!o.isMesh)return
      o.frustumCulled=false
      o.castShadow=o.receiveShadow=true
      meshes.push(o);materials.push(o.material)
      for(const m of [].concat(o.material)){
         if(m.map)m.map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy())
         if(m.normalMap)m.normalMap.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy())
      }
   })
   const mixer=new T.AnimationMixer(root)
   const clip=gltf.animations.find(c=>c.name==='Walk'),idle=gltf.animations.find(c=>c.name==='Idle')
   if(!head||!idle||!clip||!meshes.length||!spots.length)throw Error('Модель или анимация загружена не полностью.')
   const actions=[mixer.clipAction(clip),mixer.clipAction(idle)],here=new T.Vector3()
   // Centre close-ups at the same eye line. Preserve scale, head rotation and the exported animation.
   const eye=new T.Vector3(0,1.67,.096)
   const headPoint=head.worldToLocal(eye.clone()),current=new T.Vector3()
   function update(t){
      if(!rest)actions[calm?1:0].time=mod(t)*(calm?idle:clip).duration
      mixer.update(0)
      root.position.set(0,0,0)
      if(view==='face'&&!rest){
        const amount=T.MathUtils.smoothstep(controls.target.y,1.38,1.60)*(1-T.MathUtils.smoothstep(camera.position.distanceTo(controls.target),2.7,4))
        head.localToWorld(current.copy(headPoint))
        root.position.copy(eye).sub(current).multiplyScalar(amount)
      }
      for(const item of spots){
        const {bone,off,op,patch,toe}=item
        bone.getWorldPosition(here)
        if(off){
          const q=bone.getWorldQuaternion(new T.Quaternion())
          const offset=new T.Vector3(0,off,0).applyQuaternion(q)
          here.add(offset)
        }
        const y=Math.max(0,here.y-(toe?.032:.088))
        patch.position.set(here.x,0,here.z)
        patch.material.opacity=op*Math.exp(-y*19)
        patch.scale.setScalar(1+y*3.4)
      }
   }
   function style(type){
     for(let i=0;i<meshes.length;i++){
       meshes[i].material=type==='wire'?dark:type==='clay'?clay:materials[i]
     }
     ground.visible=type!=='wire'
   }
   return {root,world,meshes,update,style,clip,actions,mixer,ground,key}
 }
 const cast=[]
 const requests=new Map(),failed=new Set()
 const loading=$('loading')
 function wanted(){return layout==='single'?[left]:[left,right]}
 function request(i){
   if(cast[i])return Promise.resolve(cast[i])
   if(requests.has(i))return requests.get(i)
   if(failed.has(i))return Promise.resolve()
   const report=ev=>{
     if(document.body.dataset.ready||!wanted().includes(i))return
     const total=ev.total||stats[i].bytes
     loading.textContent='Загружаю купца · '+Math.min(100,Math.round(ev.loaded*100/total))+' %'
   }
   const task=new GLTFLoader().loadAsync(stats[i].file,report).then(gltf=>{
     const model=actor(gltf)
     model.style(style)
     if(!rest)model.actions[calm?1:0].reset().play()
     model.mixer.update(0)
     cast[i]=model
     return model
   }).catch(error=>{
     console.error(error);failed.add(i)
   }).finally(()=>{requests.delete(i);refresh()})
   requests.set(i,task)
   return task
 }
 function ensureVisible(){
   const levels=wanted()
   const pending=levels.filter(i=>!cast[i])
   if(pending.length===0){
     loading.hidden=true
     document.body.dataset.visible=levels.join(',')
     return true
   }
   const bad=pending.find(i=>failed.has(i))
   if(bad!==undefined){
     if(loading.dataset.state!=='error'||loading.hidden)message('Не загрузился LOD '+bad,'Проверьте подключение и повторите загрузку модели.',()=>{
       failed.clear();loading.hidden=true;refresh()
     })
   }else{
     const start=pending.map(i=>'LOD '+i).join(' + ')
     if(loading.hidden||loading.dataset.state!=='pending'||loading.dataset.missing!==start){
       loading.hidden=false
       loading.dataset.state='pending'
       loading.dataset.missing=start
       loading.textContent='Загружаю '+start+'…'
     }
     for(const i of pending)request(i)
   }
   return false
 }
 let layout=keys.includes(opt.get('mode'))?opt.get('mode'):'single'
 const parseLevel=(k,def)=>/^[0-4]$/.test(opt.get(k))?Number(opt.get(k)):def
 let left=parseLevel('lod',0),right=parseLevel('other',2),auto=opt.get('lod')==='auto',calm=opt.get('pose')==='idle'
 if(left===right)right=left===0?2:0
 let autoLevel=null
 let view=Object.hasOwn(labels,opt.get('view'))?opt.get('view'):'body'
 let style=['wire','clay'].includes(opt.get('surface'))?opt.get('surface'):'color'
 let phase=opt.has('phase')?mod(Number(opt.get('phase'))||0):.5
 let rest=opt.get('pose')==='rest',playing=false,split=.5,speed=1,draw=2,tween=null,W=1,H=1
 let currentStamp='',last=performance.now(),userMoved=false,animFrame=0
 const movingIcon='<svg viewBox="0 0 24 24"><path d="M6 3h3v18H6zM15 3h3v18h-3z"/></svg>'
 const stillIcon='<svg viewBox="0 0 24 24"><path d="M6 3l14 9-14 9z"/></svg>'
 const refresh=()=>{draw=2}
 const views=[...document.querySelectorAll('button[data-view]')]
 const versions=[...document.querySelectorAll('button[data-layout]')]
 const recording=opt.get('plate')==='1'
 function display(){
   const total=calm?120:36
   const frame=Math.min(total,1+Math.floor(phase*total+.000001))
   const key=String(frame)+'-'+total+'-'+rest
   if(currentStamp===key)return
   currentStamp=key
   $('scrub').max=String(total);$('scrub').value=String(frame)
   $('frame').innerHTML=rest?'—':String(frame).padStart(2,'0')+'<span> / '+total+'</span>'
 }
 function play(v){
   playing=!!v&&!rest
   $('play').innerHTML=playing?movingIcon:stillIcon
   $('play').setAttribute('aria-label',playing?'Пауза':'Воспроизвести')
   document.body.dataset.playing=String(playing)
   refresh()
 }
 function pose(v,run=true,idle=false){
   rest=v;calm=idle
   press($('walk'),!rest&&!calm);press($('rest'),rest);press($('idle'),calm)
   document.body.dataset.pose=rest?'rest':calm?'idle':'walk'
   $('play').disabled=$('speed').disabled=$('scrub').disabled=rest
   for(const actor of cast){
     if(!actor)continue
     actor.mixer.stopAllAction()
     if(!rest)actor.actions[idle?1:0].reset().play()
     actor.mixer.update(0)
   }
   play(run&&!prefersStill&&!rest)
   display()
 }
 function materialMode(next){
   style=next
   press($('wire'),style==='wire');press($('clay'),style==='clay')
   cast.forEach(a=>a.style(style))
   document.body.dataset.surface=style
   renderer.shadowMap.enabled=style!=='wire'
   refresh()
 }
 function cameraPose(v,instant=false){
   view=v;userMoved=false;document.body.dataset.view=v
   const shot={
     body:[2.04,rest?1.035:.9,.895,0,rest?0:.315,.052],
     side:[2.04,1.04,.895,0,Math.PI/2,.05],
     rear:[1.999,rest?1.035:.9,.895,0,Math.PI+.162,.04],
     face:[.438,.30,1.601,.032,-.263,.02],
     suit:[.971,.74,1.18,.069,-.26,.032],
     waist:[.606,.535,.91,.108,.02,.009],
     neck:[.69,.663,1.472,.065,.349,.087]
   }[v]
   const [framing,width,y,z,yaw,pitch]=shot
   const span=Math.max(framing,width/camera.aspect)
   const distance=span*.5/Math.tan(camera.fov*Math.PI/360)
   const target=new T.Vector3(0,y,z)
   const direction=new T.Vector3(Math.sin(yaw),pitch,Math.cos(yaw)).normalize()
   const pos=direction.multiplyScalar(distance).add(target)
   views.forEach(b=>press(b,b.dataset.view===view))
   if(instant||prefersStill){
     tween=null;controls.target.copy(target);camera.position.copy(pos);controls.update()
   }else{
     const az=new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target))
     const to=new T.Spherical().setFromVector3(pos.clone().sub(target))
     to.theta=az.theta+Math.atan2(Math.sin(to.theta-az.theta),Math.cos(to.theta-az.theta))
     tween={az,to,start:performance.now(),target,from:controls.target.clone()}
   }
   refresh()
 }
 function resize(fit=true){
    W=area.clientWidth;H=area.clientHeight
    const px=Math.min(2,Math.max(devicePixelRatio,Math.min(1.55,1780/W,1500/H)))
    renderer.setPixelRatio(px)
    renderer.setSize(W,H,false)
    camera.aspect=(layout==='both'?Math.floor(W/2):W)/H
    camera.updateProjectionMatrix()
    if(fit)cameraPose(view,true)
    refresh()
 }
 function setLayout(k,first=false){
    layout=k;document.body.dataset.layout=k
    versions.forEach(btn=>press(btn,k===btn.dataset.layout))
    $('reveal').hidden=k!=='wipe';$('divider').hidden=k!=='both'
    $('right').hidden=k==='single';$('auto').hidden=k!=='single'
    $('help').innerHTML=k==='wipe'?'Тяните границу для сравнения<br>По краям можно вращать фигуру':'Мышь поворачивает фигуру<br>Колесо меняет масштаб'
    if(k!=='single'&&left===right)right=left===0?2:0
    autoLevel=null
    resize(first||!userMoved)
    display()
 }
 function shift(v){
   split=clamp(v,0,1)
   $('reveal').style.left='clamp(15px, '+(100*split)+'%, 100% - 15px)'
   $('reveal').setAttribute('aria-valuenow',String(Math.round(split*100)))
   refresh()
 }
 const fmt=n=>n.toLocaleString('ru-RU')
 function choose(col,n){
   if(col==='left'){
     if(layout!=='single'&&n===right)right=left
     left=n;auto=false
   }else{
     if(n===left)left=right
     right=n
   }
   refresh()
 }
 for(const col of ['left','right']){
   const host=$(col).querySelector('.choices')
   for(const {level,triangles} of stats){
     const b=document.createElement('button')
     b.textContent=level;b.dataset.lod=level
     b.title='LOD '+level+' · '+fmt(triangles)+' треугольников'
     b.setAttribute('aria-label','LOD '+level)
     b.onclick=()=>choose(col,level)
     host.appendChild(b)
   }
 }
 const limits=[600,350,190,90]
 let prev=''
 function updateLevels(){
   const automatic=auto&&layout==='single'
   const distance=camera.position.distanceTo(controls.target)
   const px=H*1.79/(2*Math.tan(camera.fov*Math.PI/360)*distance)
   if(automatic){
     if(autoLevel===null)autoLevel=limits.filter(v=>v>px).length
     while(autoLevel<4&&px<.955*limits[autoLevel])autoLevel++
     while(autoLevel>0&&px>1.045*limits[autoLevel-1])autoLevel--
     left=autoLevel
   }
   const key=[layout,automatic,left,right,innerWidth<=530,automatic?Math.round(px):0].join('/')
   if(key===prev)return
   prev=key
   document.body.dataset.lod=left;document.body.dataset.other=right;document.body.dataset.auto=automatic
   press($('auto'),automatic)
   for(const [col,lod,name] of [['left',left,'countLeft'],['right',right,'countRight']]){
     for(const b of $(col).querySelectorAll('[data-lod]')){
       const active=Number(b.dataset.lod)===lod
       press(b,active&&!automatic)
       b.classList.toggle('live',active&&automatic)
     }
     $(name).innerHTML=(automatic||innerWidth<=530?'<b>LOD '+lod+'</b> · ':'')+fmt(stats[lod].triangles)+' <span>тр.'+(automatic?' · '+Math.round(px)+' px':'')+'</span>'
     $(name).title=fmt(stats[lod].triangles)+' треугольников'+(automatic?' · высота фигуры на экране':'')
   }
 }
 $('auto').onclick=()=>{auto=!auto;autoLevel=null;refresh()}
 const boundary=$('reveal')
 const fromEvent=e=>shift((e.clientX-area.getBoundingClientRect().left)/W)
 boundary.onpointerdown=e=>{e.preventDefault();boundary.setPointerCapture(e.pointerId);fromEvent(e)}
 boundary.onpointermove=e=>{if(boundary.hasPointerCapture(e.pointerId))fromEvent(e)}
 boundary.ondblclick=()=>shift(.5)
 boundary.onkeydown=e=>{
    const inc=e.shiftKey?.1:.01
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();shift(split+(e.key==='ArrowLeft'?-inc:inc))}
    if(e.key==='Home'||e.key==='End'){e.preventDefault();shift(e.key==='Home'?0:1)}
 }
 $('wire').onclick=()=>materialMode(style==='wire'?'color':'wire')
 $('clay').onclick=()=>materialMode(style==='clay'?'color':'clay')
 $('rest').onclick=()=>{pose(true);if(!userMoved)cameraPose(view,true)}
 $('idle').onclick=()=>{pose(false,true,true);if(!userMoved)cameraPose(view,true)}
 $('walk').onclick=()=>{pose(false);if(!userMoved)cameraPose(view,true)}
 $('play').onclick=()=>play(!playing)
 $('speed').onclick=()=>{
    speed=speed===1?.5:speed===.5?.25:1
    $('speed').textContent=String(speed).replace('.',',')+'×'
    $('speed').setAttribute('aria-label','Скорость воспроизведения '+$('speed').textContent)
 }
 $('scrub').oninput=()=>{
    play(false);phase=(Number($('scrub').value)-1)/Number($('scrub').max)
    display();refresh()
 }
 versions.forEach(b=>b.onclick=()=>setLayout(b.dataset.layout))
 views.forEach(b=>b.onclick=()=>cameraPose(b.dataset.view))
 controls.addEventListener('start',()=>{tween=null;userMoved=true;refresh()})
 controls.addEventListener('change',refresh)
 addEventListener('resize',()=>resize())
 document.addEventListener('visibilitychange',()=>{last=performance.now();refresh()})
 document.addEventListener('keydown',e=>{
   if(modalOpen()||e.target.closest('input,[role=slider]')||e.repeat)return
   if(e.code==='Space'&&!e.target.closest('button,a')){e.preventDefault();if(rest)pose(false);else play(!playing)}
   if(e.code==='Escape')cameraPose('body')
   if(e.ctrlKey||e.metaKey||e.altKey)return
   if(/^Digit[0-4]$/.test(e.code))choose(e.shiftKey&&layout!=='single'?'right':'left',Number(e.code.slice(-1)))
   if(e.code==='KeyA'&&layout==='single')$('auto').click()
   if(e.code==='KeyC')setLayout(keys[(keys.indexOf(layout)+1)%3])
 })
 function panel(actor,x,w,clipX=x,clipW=w){
   if(clipW<=0)return
   const {world,root,key}=actor
   renderer.setViewport(x,0,w,H)
   renderer.setScissor(clipX,0,clipW,H)
   renderer.setScissorTest(true)
   actor.update(phase)
   renderer.render(world,camera)
   if(style==='wire'){
      world.overrideMaterial=line
      renderer.render(world,camera)
      world.overrideMaterial=null
   }
 }
 function render(){
   display();updateLevels()
   if(!ensureVisible())return
   renderer.setScissorTest(false);renderer.setViewport(0,0,W,H)
   renderer.clear(true,true,true)
   if(layout==='both'){
     const half=Math.floor(W/2)
     panel(cast[left],0,half);panel(cast[right],half,W-half)
   }else if(layout==='wipe'){
     const pct=Math.round(split*W)
     panel(cast[left],0,W,0,pct);panel(cast[right],0,W,pct,W-pct)
   }else panel(cast[left],0,W)
   renderer.setScissorTest(false)
   document.body.dataset.frame=String(++animFrame)
 }
 function loop(now){
   const dt=Math.min(.08,Math.max(0,(now-last)/1000));last=now
   if(document.hidden||modalOpen()){requestAnimationFrame(loop);return}
   if(tween){
     const {az,to,start,target,from}=tween
     const t=clamp((now-start)/460,0,1),s=t*t*(3-2*t)
     controls.target.copy(from).lerp(target,s)
     camera.position.setFromSpherical(new T.Spherical(T.MathUtils.lerp(az.radius,to.radius,s),T.MathUtils.lerp(az.phi,to.phi,s),T.MathUtils.lerp(az.theta,to.theta,s))).add(controls.target)
     if(t===1)tween=null
     refresh()
   }
   if(playing&&wanted().every(i=>cast[i])){phase=mod(phase+dt*speed/(calm?4:1.2));refresh()}
   controls.update()
   if(draw>0){render();draw--}
   requestAnimationFrame(loop)
 }
 if(recording){
   // A dedicated, chrome-free plate from this very renderer for the offline report.
   document.body.classList.add('plate')
   document.querySelectorAll('body>*:not(#stage)').forEach(el=>el.hidden=true)
   area.style.inset='0'
 }
 if(opt.has('split')&&Number.isFinite(Number(opt.get('split'))))shift(Number(opt.get('split'))/100)
 setLayout(layout,true);materialMode(style);pose(rest,opt.get('play')!=='0'&&!recording,calm)
 updateLevels()
 if(online){
   await Promise.all(wanted().map(request))
   if(wanted().some(i=>failed.has(i))){
     message('Не удалось загрузить персонажа','Проверьте подключение. Референсы можно открыть независимо от модели.',()=>location.reload())
     return
   }
 }
 render()
 document.body.dataset.ready='true'
 last=performance.now()
 requestAnimationFrame(loop)
}
start().catch(error=>{
 console.error(error)
 message('Не удалось открыть 3D','Проверьте поддержку WebGL 2. Референсы можно открыть отдельно.',()=>location.reload())
})
