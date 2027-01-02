import { alongTrail, extraHeight, mapHeight, mapWidth } from "./map-path";

// Draw once per palette or progress change. No images, fonts or frame loop.
export function paintLandscape(ctx:CanvasRenderingContext2D, night:boolean, count:number, passed:number) {
  const extra=extraHeight(count);
  const color=(day:string,dark:string) => night ? dark : day;
  let seed=127;
  function random(n:number) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return Math.floor(seed/4294967296*n);
  }
  const box=(x:number,y:number,w:number,h:number,fill:string) => {
    ctx.fillStyle=fill;
    ctx.fillRect(Math.round(x),Math.round(y)+extra,w,h);
  };
  function oval(x:number,y:number,w:number,h:number,fill:string) {
    for(let i=-h;i<=h;i++){
      const radius=Math.round(w*Math.sqrt(1-i*i/((h+.4)**2)));
      box(x-radius,y+i,radius*2+1,1,fill);
    }
  }
  function sparkle(x:number,y:number,fill:string) {
    box(x-1,y,3,1,fill); box(x,y-1,1,3,fill);
  }
  const ink=color("#253638","#131c32");
  const field=color("#b8d978","#367263");
  const sunlit=color("#d6e889","#508568");
  const shade=color("#81bd65","#26575a");
  const moss=color("#539d59","#204452");
  const leaves=[color("#215b48","#122739"),color("#27825a","#183b48"),
    color("#53ac59","#205858"),color("#8cca59","#31766a"),color("#c4e265","#51a07a")];
  const bark=color("#794634","#432e3d"), timber=color("#b97242","#86514a"), honey=color("#f3ae5e","#be8051");
  const sky=color("#78c9ee","#1c2854"), mist=color("#c5ebed","#57588c"), cream=color("#fffbe1","#ffc55d");

  // A layered mountain skyline with broken snow ridges.
  box(0,-extra,mapWidth,mapHeight+extra,sky);
  for(let i=0;i<5;i++) box(0,14+i*6,mapWidth,7,night ?
    ["#243260","#2d3e72","#3c4a81","#515688","#a27996"][i] :
    ["#89d3ef","#99dcf1","#afe5f1","#c6eced","#ffe8be"][i]);
  function cloud(x:number,y:number,w:number) {
    const light=color("#fffbe9","#4e5488");
    box(x,y,w,2,mist);
    for(let i=4;i<w-3;i+=4) {
      const h=2+Math.floor(Math.sin(i/w*Math.PI)*random(9));
      box(x+i-3,y-h,6,h,light);
    }
    box(x-6,y+1,4,1,mist); box(x+w+1,y+1,7,1,mist);
  }
  cloud(-9,33,45); cloud(57,17,34); cloud(75,19,30); cloud(148,24,46); cloud(231,13,28);
  if(night) for(let i=0;i<70;i++){
    const x=random(mapWidth), y=random(38);
    if(i%11===0) sparkle(x,y,"#fff6bb");else box(x,y,1,1,"#e1dded");
  }
  function peak(x:number,y:number,h:number) {
    for(let i=0;i<h;i++){
      const l=Math.floor(i*1.32)+random(3), r=Math.floor(i*1.4)+random(3);
      const ridge=Math.floor(i*.25)+random(3);
      box(x-l,y+i,l+r+1,1,color("#79b5ca","#454f80"));
      box(x+ridge,y+i,r-ridge+1,1,color("#5b95ac","#363e70"));
      if(i<h*.35){
        const edge=i<h*.2 ? l : Math.max(0,Math.floor(l-4*(i-h*.2)));
        if(edge>0){
          box(x-edge,y+i,edge+ridge,1,color("#fffbee","#adb1ce"));
          box(x+ridge,y+i,edge,1,color("#d8e6e3","#7784b2"));
        }
      }
      if(i>7 && i%4<2) box(x+ridge-5,y+i,4,1,color("#a6cfd7","#535d91"));
    }
  }
  peak(56,24,39);peak(85,33,31);peak(143,17,45);peak(114,24,41);peak(182,33,32);
  for(let row=0;row<3;row++){
    const fill=[color("#508d8e","#343d67"),color("#377b6c","#283957"),leaves[1]][row];
    for(let x=0;x<mapWidth;x+=2){
      const base=46+row*6+Math.round(4*Math.sin(x/22+row));
      box(x,base,2,68-base,fill);
      const h=random(10);
      box(x,base-h,1,h,fill); if(h>4)box(x-1,base-h+3,3,h-2,fill);
    }
  }
  for(let x=0;x<mapWidth;x+=2){
    const y=62+Math.round(2.5*Math.sin(x/23))+random(3);
    box(x,y,2,mapHeight-y,field);
  }
  // Patchwork of light, grass and tiny wildflowers, with fixed positions in both themes.
  for(let i=0;i<170;i++){
    const x=random(256),y=69+random(195);
    const fill=i%4 ? sunlit : shade;
    for(let k=0;k<6;k++) box(x+random(15)-7,y+random(5),random(8)+2,1,fill);
  }
  for(let i=0;i<270;i++){
    const x=random(256),y=68+random(198);
    box(x,y,1,1,shade); box(x+2,y-1,1,2,shade);
    if(i%4===0) box(x+4,y,1,1,moss);
  }
  function flowers(x:number,y:number,n:number) {
    for(let k=0;k<n;k++){
      const a=x+random(13),b=y+random(7);
      box(a,b,1,3,leaves[2]);
      sparkle(a,b,[cream,"#ff9251","#ffd851"][k%3]);box(a,b,1,1,"#f4872b");
    }
  }
  for(const [x,y] of [[5,78],[71,113],[131,106],[219,93],[182,189],[70,237],[113,245],
    [83,180],[173,241],[241,183],[121,178],[10,214],[69,69],[157,118]]) flowers(x,y,4);

  function bush(x:number,y:number,r:number) {
    oval(x,y,r,Math.floor(r*.6),leaves[0]);
    oval(x,y-2,r-1,Math.floor(r*.6),leaves[2]);
    for(let i=0;i<r*2;i++) {
      const dx=random(r*2)-r;
      const dy=Math.floor(Math.abs(dx)*.45)-Math.floor(r*.6)+random(4);
      box(x+dx,y+dy-3,2,2,leaves[dy<0?3:1]);
    }
    box(x-3,y-Math.floor(r*.6)-3,4,1,leaves[4]);
  }
  function pine(x:number,y:number,h:number) {
    const size=Math.floor(h*.32);
    oval(x+2,y,size,3,moss);
    box(x-2,y-11,5,12,ink);box(x-1,y-9,2,10,timber);
    for(let tier=2;tier>=0;tier--){
      const top=y-h+Math.round(tier*h*.22), len=Math.round(h*.38);
      for(let j=0;j<len;j++){
        const w=Math.round(j/len*(size+tier-3));
        const cut=j<4 ? 0 : random(2);
        box(x-w,top+j,w*2+1,1,leaves[0]);
        if(j<len-2){
          box(x-w+1,top+j,Math.max(1,w*2-1),1,leaves[1]);
          box(x-w+cut,top+j,Math.max(1,w+random(3)),1,leaves[2]);
          if(j%4!==0)box(x-w+1,top+j,2,1,leaves[3]);
        }
      }
    }
  }
  function tree(x:number,y:number,s:number) {
    oval(x+3,y,s,4,moss);
    box(x-3,y-17,7,18,bark);box(x-2,y-14,3,15,timber);box(x-4,y-1,9,2,bark);
    const center=y-s-9;
    for(const [dx,dy] of [[-.5,.2],[.5,.15],[0,-.35],[0,.4]]){
      const a=x+Math.round(dx*s),b=center+Math.round(dy*s);
      oval(a,b,Math.round(s*.68),Math.round(s*.72),leaves[0]);
      oval(a-1,b-2,Math.round(s*.64),Math.round(s*.66),leaves[1]);
    }
    for(let i=0;i<40;i++){
      const dx=random(s*2)-s,dy=random(s*2)-s;
      if(dx*dx+dy*dy>s*s)continue;
      const c=dx+dy<-2 ? 3 : 2;
      oval(x+dx,center+dy-2,3+random(3),3,leaves[c]);
      box(x+dx-2,center+dy-5,3,1,leaves[c+1]);
      box(x+dx,center+dy-6,2,1,leaves[c+1]);
    }
  }

  for(const [x,y,h] of [[9,72,41],[30,71,30],[48,67,22],[69,62,18],[76,66,23],
    [93,64,16],[153,64,22],[161,61,17],[180,66,29],[247,80,54]])pine(x,y,h);
  bush(21,72,7);bush(242,81,11);
  tree(5,119,15);pine(17,114,33);

  // The pond also has a still-water reflection and a grassy bank.
  for(let y=0;y<53;y++){
    const inset=Math.round(Math.abs(y-26)**2/23+4*Math.sin(y*.28));
    const x=185+inset, w=mapWidth-x;
    box(x-4,100+y,w+4,1,y<25?moss:sunlit);
    box(x-2,100+y,w+2,1,y<25?bark:timber);
    box(x,100+y,w,1,color("#75dbe0","#437799"));
    if(y>3 && y<50)box(x+4,100+y,w-4,1,color("#42b1d3","#28527a"));
    if(y>7 && y<45)box(x+10+random(4),100+y,w-12,1,color("#3695c3","#223d65"));
  }
  for(let i=0;i<53;i++)box(217+random(40),104+random(43),random(7)+2,1,i%3?color("#72cedd","#427a98"):mist);
  for(const [x,y] of [[191,122],[206,145],[236,151],[250,104],[183,128]]){
    box(x,y,2,6,leaves[1]);box(x+3,y+1,1,6,leaves[2]);box(x,y-1,2,3,honey);
  }
  bush(251,156,9);bush(180,112,7);
  for(const [x,y] of [[244,141],[203,132],[233,108]]) {
    oval(x,y,4,1,leaves[0]);oval(x,y-1,4,1,leaves[3]);box(x,y-3,2,2,"#ffe9ba");
  }

  // Draw each band as a single pass so seams between successive curves disappear.
  const path = Array.from({length:Math.max(0,count-1)},(_,i)=>
    Array.from({length:61},(_,s)=>alongTrail(i,s/60)));
  for(const [r,fill] of [[10,shade],[9,color("#cb9d58","#625563")],[8,color("#f4cd83","#9b786d")],
    [6,color("#ffdf9a","#b9977b")]] as const) {
    for(const part of path) for(const {x,y} of part)oval(x,y,r,r,fill);
  }
  for(const [i,part] of path.entries()) {
    for(let j=0;j<part.length;j+=5){
      const {x,y}=part[j];
      box(x+random(5)-2,y+random(13)-6,random(3)+1,1,color("#dda967","#78616a"));
    }
    if(i<passed) for(const {x,y} of part)oval(x,y,2,2,"#57cde4");
  }

  function fence(x:number,y:number,n:number) {
    box(x,y+5,n*9,3,bark);box(x,y+5,n*9,1,honey);
    box(x,y+10,n*9,2,timber);
    for(let i=0;i<=n;i++){
      const a=x+i*9;
      box(a,y+2,5,12,bark);box(a+1,y+1,3,12,timber);box(a+1,y+1,3,2,honey);
      box(a+1,y+3,1,7,honey);box(a+2,y+5,1,1,ink);
    }
  }
  fence(8,181,6);bush(8,195,9);bush(63,195,6);
  pine(6,178,34);tree(16,177,12);
  flowers(20,201,4);
  fence(220,205,4); pine(246,214,44);
  tree(220,238,17);tree(251,241,20);pine(239,254,36);
  bush(204,244,10);bush(219,250,10);bush(238,259,10);
  pine(15,265,30);bush(2,257,8);bush(47,265,7);
  for(const [x,y,s] of [[81,267,9],[95,264,11],[117,267,10],[134,263,7],[200,265,12],[252,262,15]])bush(x,y,s);

  // Picnic table, checkered canopy, cups and small directional post.
  function picnic(x:number,y:number){
    oval(x,y+1,20,3,shade);
    for(const a of [-15,15]){
      box(x+a-3,y-6,7,6,bark);box(x+a-4,y-8,9,3,timber);box(x+a-3,y-8,7,1,honey);
    }
    box(x-1,y-22,2,23,bark);
    box(x-10,y-9,21,3,bark);box(x-10,y-10,21,2,honey);
    box(x+3,y-14,4,4,cream);box(x+3,y-14,4,1,ink);
    for(let j=0;j<9;j++){
      const w=j*2+2;
      box(x-w,y-28+j,w*2+1,1,color("#ff5a22","#db4429"));
      for(const dx of [-.65,.45])box(x+dx*w,y-28+j,1+Math.floor(w*.26),1,cream);
    }
    box(x-20,y-19,41,2,bark);box(x-1,y-30,3,3,ink);
  }
  picnic(112,126);
  bush(86,122,6);bush(135,123,5);
  box(149,184,3,15,bark);box(150,185,1,12,honey);
  box(141,185,18,7,bark);box(141,185,17,5,timber);
  box(144,187,10,1,cream);box(152,185,1,5,cream);box(153,186,1,3,cream);box(154,187,1,1,cream);
  flowers(144,195,3);

  // Small Talk shopfront. The lettering is drawn on the same pixel grid.
  const tile=color("#fb4c17","#cc3e2c"), stucco=color("#fff2cd","#b99783");
  oval(220,84,32,4,shade);
  box(189,35,60,48,ink);box(191,36,56,45,stucco);
  box(191,78,56,4,timber);
  box(231,13,9,16,ink);box(232,14,7,16,bark);box(230,12,11,3,ink);
  for(let i=0;i<14;i++){
    const x=199-i;
    box(x,23+i,41+2*i,1,ink);
    if(i>0)box(x+2,23+i,37+i*2,1,i%4===0 ? bark:tile);
  }
  box(185,37,69,3,ink);box(192,40,54,10,cream);
  const alphabet:Record<string,string[]> = {
    S:["111","100","111","001","111"],M:["10001","11011","10101","10001","10001"],
    A:["010","101","111","101","101"],L:["100","100","100","100","111"],
    T:["111","010","010","010","010"],K:["101","101","110","101","101"]," ":["00"],
  };
  let pen=198;
  for(const ch of "SMALL TALK"){
    const rows=alphabet[ch];
    rows.forEach((row,i)=>[...row].forEach((v,j)=>{if(v==="1")box(pen+j,42+i,1,1,ink);}));
    pen+=rows[0].length+1;
  }
  box(194,56,16,27,ink);box(196,57,12,23,bark);
  const glass=color("#528392","#ffb456");
  box(197,57,10,17,glass);box(206,71,2,2,honey);
  box(213,56,31,20,ink);box(215,58,27,16,glass);
  box(216,60,4,10,night?"#ffe17d":"#90bcc2");box(232,60,3,9,night?"#ffe17d":"#90bcc2");
  box(215,71,27,2,timber);box(218,68,4,3,"#fff9e2");box(231,65,8,6,ink);box(232,66,6,2,honey);
  box(226,57,2,17,ink);box(212,76,33,2,bark);
  box(188,49,63,10,ink);
  for(let i=0;i<12;i++){
    box(189+i*5,50,5,6,i%2 ? "#ffeac8":tile);
    box(189+i*5,56,5,2,i%2 ? "#efc69f":"#b23316");
  }
  box(193,83,18,2,bark);box(192,85,20,2,honey);
  bush(245,83,7);flowers(220,81,3);

  if(night) for(const [x,y] of [[164,103],[23,81],[182,198],[76,235],[72,177],[131,58],[11,144],[236,177]]){
    sparkle(x,y,"#ffe777");box(x+1,y-1,1,1,"#e09a47");
  }
}
