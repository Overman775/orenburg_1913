// One set of full-size references for the desktop panel and the accessible lightbox.
export function initGallery(){
 const $=id=>document.getElementById(id)
 const panel=$('refShelf'),dialog=$('reference'),photo=$('bigPhoto'),area=$('zoomView')
 const items=JSON.parse($('references').textContent)
 $('references').remove()
 let current=0,scale=1,dx=0,dy=0,w=0,h=0,start=null,pinch=null,origin=null
 const points=new Map()
 const constrain=(v,r)=>Math.min(r,Math.max(-r,v))
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
 const center=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
 const local=e=>{const r=area.getBoundingClientRect();return {x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2}}
 function layout(){
   if(!dialog.open)return
   const item=items[current]
   const factor=Math.min(area.clientWidth/item.width,area.clientHeight/item.height,1)
   w=Math.round(item.width*factor);h=Math.round(item.height*factor)
   photo.width=w;photo.height=h
   transform()
 }
 function transform(){
   const reachX=Math.max(0,(w*scale-area.clientWidth)*.5)
   const reachY=Math.max(0,(h*scale-area.clientHeight)*.5)
   dx=constrain(dx,reachX);dy=constrain(dy,reachY)
   photo.style.transform='translate(-50%,-50%) translate('+dx+'px,'+dy+'px) scale('+scale+')'
   area.dataset.zoom=scale>1?'true':'false'
   $('actual').textContent=Math.round(scale*100)+'%'
   $('less').disabled=scale<=1
   $('more').disabled=scale>=6
 }
 function zoom(value,p={x:0,y:0}){
   const target=Math.max(1,Math.min(6,value))
   dx=p.x-(p.x-dx)*(target/scale)
   dy=p.y-(p.y-dy)*(target/scale)
   scale=target
   transform()
 }
 function show(i){
   current=(i+items.length)%items.length
   const item=items[current]
   $('refTitle').textContent=item.label
   $('photoIndex').textContent=String(current+1).padStart(2,'0')+' / '+String(items.length).padStart(2,'0')
   photo.alt='Купец. '+item.label
   photo.src=item.src
   for(const [k,b] of [...$('refStrip').children].entries())b.setAttribute('aria-pressed',String(k===current))
   dx=dy=0;scale=1;points.clear();start=pinch=null
   layout()
 }
 function open(index,button){
   origin=button
   if(!dialog.open)dialog.showModal()
   show(index)
 }
 for(const [i,item] of items.entries()){
   for(const host of [$('refGrid'),$('refStrip')]){
     const btn=document.createElement('button'),thumb=new Image()
     btn.className='refTile';btn.type='button';btn.title=item.label
     btn.setAttribute('aria-label',item.label)
     btn.style.setProperty('--tileColor',item.edge)
     if(host.id==='refGrid')btn.setAttribute('aria-haspopup','dialog')
     thumb.src=item.thumb;thumb.alt='';thumb.decoding='async';thumb.draggable=false
     btn.appendChild(thumb)
     btn.onclick=()=>host.id==='refGrid'?open(i,btn):show(i)
     host.appendChild(btn)
   }
 }
 $('openRefs').onclick=e=>{
   if(document.body.dataset.refs==='folded'&&document.body.dataset.layout!=='both'&&innerWidth>905&&innerHeight>610){
     document.body.removeAttribute('data-refs')
     panel.querySelector('.refTile').focus({preventScroll:true})
   }else open(current,e.currentTarget)
 }
 $('foldRefs').onclick=()=>{document.body.dataset.refs='folded';$('openRefs').focus({preventScroll:true})}
 $('prevRef').onclick=()=>show(current-1)
 $('nextRef').onclick=()=>show(current+1)
 // A tap immediately following a fast swipe may have no synthetic click.
 // Delay closing until the finger comes up. Keep the click for keys and mouse.
 const close=$('closeRef')
 close.addEventListener('touchend',e=>{
   if(e.touches.length||e.changedTouches.length!==1)return
   const point=e.changedTouches[0]
   if(!close.contains(document.elementFromPoint(point.clientX,point.clientY)))return
   // Do not let the compatibility click activate a control beneath the dialog.
   if(e.cancelable)e.preventDefault()
   dialog.close()
 },{passive:false})
 close.onclick=()=>{if(dialog.open)dialog.close()}
 $('more').onclick=()=>zoom(scale*1.5)
 $('less').onclick=()=>zoom(scale/1.5)
 $('actual').onclick=()=>zoom(1)
 dialog.onclose=()=>{points.clear();start=pinch=null;origin?.focus({preventScroll:true})}
 dialog.onkeydown=e=>{
   const keys={ArrowLeft:()=>show(current-1),ArrowRight:()=>show(current+1),Home:()=>show(0),End:()=>show(items.length-1),'+':()=>zoom(scale*1.5),'=':()=>zoom(scale*1.5),'-':()=>zoom(scale/1.5),'0':()=>zoom(1)}
   e.stopPropagation()
   if(!e.ctrlKey&&!e.metaKey&&Object.hasOwn(keys,e.key)){e.preventDefault();keys[e.key]()}
 }
 area.addEventListener('wheel',e=>{
   e.preventDefault()
   zoom(scale*Math.exp(-e.deltaY*(e.deltaMode===1?.095:.0021)),local(e))
 },{passive:false})
 area.onpointerdown=e=>{
   if(e.button!==0||points.size>=2)return
   const p=local(e)
   area.setPointerCapture(e.pointerId);points.set(e.pointerId,p)
   if(points.size===1)start={...p,dx,dy,kind:e.target===photo?'image':'outside'}
   else{
     const [a,b]=[...points.values()]
     pinch={distance:Math.max(1,dist(a,b)),mid:center(a,b),dx,dy,scale};start=null
   }
 }
 area.onpointermove=e=>{
   if(!points.has(e.pointerId))return
   const p=local(e)
   points.set(e.pointerId,p)
   if(pinch&&points.size===2){
     const [a,b]=[...points.values()],mid=center(a,b)
     scale=Math.min(6,Math.max(1,pinch.scale*dist(a,b)/pinch.distance))
     dx=mid.x-(pinch.mid.x-pinch.dx)*scale/pinch.scale
     dy=mid.y-(pinch.mid.y-pinch.dy)*scale/pinch.scale
     transform()
   }else if(start&&scale>1){
     dx=start.dx+p.x-start.x;dy=start.dy+p.y-start.y;transform()
   }
 }
 area.onpointerup=e=>{
   if(!points.has(e.pointerId))return
   const p=local(e),prior=start
   points.delete(e.pointerId)
   start=pinch=null
   if(!prior)return
   if(dist(prior,p)<6){
      if(prior.kind==='outside'){dialog.close();return}
      zoom(scale===1?2.5:1,p)
   }else if(scale===1&&Math.abs(p.x-prior.x)>48&&Math.abs(p.x-prior.x)>1.3*Math.abs(p.y-prior.y)){
      show(current+(p.x<prior.x?1:-1))
   }
 }
 area.onpointercancel=()=>{points.clear();start=pinch=null}
 addEventListener('resize',layout)
 if($('aboutButton')){
    const about=$('about')
    $('aboutButton').onclick=()=>about.showModal()
    about.onclick=e=>{
       const r=about.getBoundingClientRect()
       if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)about.close()
    }
 }
}
