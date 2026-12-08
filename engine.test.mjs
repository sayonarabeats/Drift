import { drift } from '../js/engine.js';
import { artistKey } from '../js/util.js';
// Synthetic world: 8 genres in a ring, 40 artists each. Similar = mostly same genre, some neighbours.
const G=['shoegaze','dreampop','indie','postpunk','synthpop','house','techno','ambient'];
const artists=[];G.forEach((g,gi)=>{for(let i=0;i<40;i++)artists.push({name:`${g}-${i}`,g:gi,fans:Math.round(5000*Math.pow(1.25,40-i))})});
const by=Object.fromEntries(artists.map(a=>[artistKey(a.name),a]));
function sim(a){const out=artists.filter(b=>b!==a).map(b=>{const dg=Math.min(Math.abs(b.g-a.g),8-Math.abs(b.g-a.g));return{b,s:Math.exp(-dg*1.2)*(0.6+0.4*Math.random())}}).sort((x,y)=>y.s-x.s).slice(0,100);return out.map(({b,s},i)=>({kind:'artist',name:b.name,key:artistKey(b.name),score:s,rank:i,fans:b.fans}))}
const catalog={hasLastfm:false,
 resolveArtist:async n=>({kind:'artist',name:n,key:artistKey(n)}),findSong:async()=>null,similarTrackNodes:async()=>[],
 similar:async n=>n.kind==="tag"?n.pool:sim(by[n.key]),artistTags:async n=>[G[by[n.key].g],'x','y'],tagArtists:async t=>artists.filter(a=>G[a.g]===t).map((a,i)=>({kind:'artist',name:a.name,key:artistKey(a.name),rank:i})),
 popularity:async n=>({fans:by[n.key].fans}),country:async()=>'NL',
 tracks:async n=>Array.from({length:12},(_,i)=>({title:`${n.name} song ${i}${i===0?' (Live)':''}`,year:1980+i*3,preview:'x',artist:n.name,source:'t'}))};
for(const lvl of [1,2,3,4,5]){
  let inGenre=0,tot=0,dist=0;
  for(let r=0;r<20;r++){
    const tr=[];for await(const ev of drift({seed:{type:'artist',text:'shoegaze-3'},filters:{drift:lvl,fame:'all',era:{preset:'all'},country:'',exclude:['live']},catalog,memory:{on:false},target:25})) if(ev.type==='track')tr.push(ev.track);
    tot+=tr.length; for(const t of tr){const g=by[t.artistKey].g;const dg=Math.min(g,8-g);dist+=dg;if(g===0)inGenre++; if(/Live/.test(t.title))throw 'live leaked';}
  }
  console.log(`drift ${lvl}: tracks/run ${(tot/20).toFixed(1)}  same-genre ${(100*inGenre/tot).toFixed(0)}%  avg genre-distance ${(dist/tot).toFixed(2)}`);
}
// filters
const tr=[];for await(const ev of drift({seed:{type:'artist',text:'shoegaze-3'},filters:{drift:3,fame:'underground',era:{preset:'1990s'},country:'',exclude:[]},catalog,memory:{on:false},target:25})) if(ev.type==='track')tr.push(ev.track);
console.log('underground+90s:',tr.length,'max fans',Math.max(...tr.map(t=>by[t.artistKey].fans)),'years',[...new Set(tr.map(t=>t.year))].sort().join(','));
const tg=[];for await(const ev of drift({seed:{type:'tag',text:'techno'},filters:{drift:1,fame:'all',era:{preset:'all'},country:'',exclude:[]},catalog,memory:{on:false},target:25})) if(ev.type==='track')tg.push(G[by[ev.track.artistKey].g]);
console.log('tag techno drift1:',Object.entries(tg.reduce((m,g)=>(m[g]=(m[g]||0)+1,m),{})));
