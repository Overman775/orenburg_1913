// Controls work before a playback gesture. A single AudioContext is created
// lazily by the player, then the same gain nodes serve every clip and loop.
export function bindMixer(el) {
  const section=el['volume-control'];
  const sliders=[...section.querySelectorAll('input[type=range]')];
  const storageKey='b01:volumes';
  const levels={};
  const nodes={};
  let saved, context;
  try { saved=JSON.parse(localStorage.getItem(storageKey)); } catch { /* optional */ }

  function update(input) {
    const id=input.id.slice(0,-'-level'.length);
    const percent=input.value+'%';
    levels[id]=input.valueAsNumber;
    section.querySelector('output[for="'+input.id+'"]').value=percent;
    input.style.setProperty('--value',percent);
    input.setAttribute('aria-valuetext',percent);
    if (nodes[id]) nodes[id].gain.setTargetAtTime(levels[id]/100,context.currentTime,.015);
  }
  function remember() {
    try { localStorage.setItem(storageKey,JSON.stringify(levels)); } catch { /* private browsing */ }
  }
  for (const input of sliders) {
    const value=saved?.[input.id.slice(0,-'-level'.length)];
    if (Number.isFinite(value) && value>=0 && value<=100) input.value=value;
    update(input);
    input.addEventListener('input',()=>update(input));
    input.addEventListener('change',remember);
  }
  el['reset-levels'].addEventListener('click',()=>{
    for (const input of sliders) {
      input.value=input.defaultValue;
      update(input);
    }
    remember();
  });

  function connect(audio, mix, environment, voice) {
    context=audio;
    for (const [id,value] of Object.entries(levels)) {
      const gain=id==='sound' ? mix : context.createGain();
      if (gain!==mix) gain.connect(id==='guide' ? voice : environment);
      gain.gain.value=value/100;
      nodes[id]=gain;
    }
    return nodes;
  }
  function stats() {
    return Object.fromEntries(Object.entries(nodes).map(([name,node])=>[name,node.gain.value]));
  }
  return {connect,stats};
}
