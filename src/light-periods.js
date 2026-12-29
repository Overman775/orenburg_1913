// The original summer view is the calibrated reference. The other hours
// are staged lighting choices, not a calculation for a specific calendar date.
// Sky components are: low eastern light, twilight, night, electric lighting.
export const hours={
  morning:{title:'Утро',angles:{azimuth:82,elevation:23},sun:0xffd4a3,key:4.42,
    zenith:0xadcfff,earth:0xc1b7ac,fill:1.62,env:.235,clouds:.29,air:1.7,
    sky:[1,0,0,0],fog:[.8,.81,.85],beam:[.113,.083,.052],glass:[.91,.82,.75]},
  day:{title:'День',sky:[0,0,0,0],air:1,
    fog:[.58,.72,.89],beam:[.076,.061,.046],glass:[1,1,1]},
  evening:{title:'Вечер',angles:{azimuth:302,elevation:13.4},sun:0xffae69,key:3.27,
    zenith:0x9caedc,earth:0xc1a08d,fill:1.18,env:.159,clouds:.51,air:1.86,
    sky:[0,1,0,.45],fog:[.76,.49,.34],beam:[.115,.062,.029],glass:[.61,.44,.37]},
  night:{title:'Ночь',angles:{azimuth:173,elevation:30},sun:0xa9c8ff,key:.426,
    zenith:0x9ab5df,earth:0xb5a8a4,fill:.358,env:.051,clouds:.255,air:1.36,
    sky:[0,0,1,1],fog:[.059,.086,.153],beam:[0,0,0],glass:[.052,.078,.139]},
};
export const sequence=Object.keys(hours);

export function readHour(options,store){
  let name=options.get('time');
  if(!name)try{name=store?.getItem('b01:hour');}catch{/* optional tab storage */}
  return Object.hasOwn(hours,name)?name:'day';
}

// Keep both shadow passes, glass, volumetric integration and the physical
// sky on the same clock, even with a paused film or locked camera.
export function changeLight(world,name){
  if(!Object.hasOwn(hours,name)||world.period===name)return false;
  const p=hours[name],day=world.daySource;
  const actual=p.angles??day.angles;
  world.period=name;
  world.lightProfile=p;
  world.setSunAngles(actual);
  world.sun.intensity=p.key??day.key;
  world.sun.color.set(p.sun??day.sun);
  world.fillLight.color.set(p.zenith??day.zenith);
  world.fillLight.groundColor.set(p.earth??day.earth);
  world.fillLight.intensity=p.fill??day.fill;
  world.scene.environmentIntensity=p.env??day.env;
  world.scene.environmentRotation.y=(day.angles.azimuth-actual.azimuth)*Math.PI/180;
  world.sky?.relight(world.solar.direction,p.sky,p.clouds??world.cloudCover);
  world.lanterns?.set(p);
  world.shop114?.set(name);
  world.optics?.reset('hour');
  return true;
}
