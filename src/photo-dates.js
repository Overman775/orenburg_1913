import photos from './photo-index.json' with {type:'json'};

export const hasAlbum=import.meta.env?.DEV && import.meta.env?.VITE_HAS_ALBUM === true;

// Leave catalogue qualifications and publication dates in the source notes.
export function photoDate(id){
  if(id==='S0469')return 'Вероятно, 1880-е годы';
  if(id==='S0492')return 'Предположительно, 1900–1913 гг.';
  const date=photos[id].year;
  if(date==='Дата не установлена')return '';
  if(date.startsWith('Издание'))return date;
  return date.replace(/^По карточке /,'')+(date.includes('–')?' гг.':' г.');
}

export function shortCredit(id){
  const p=photos[id];
  if(!p.href)return 'Фотокопия';
  return p.credit.split(' · ')[0];
}
