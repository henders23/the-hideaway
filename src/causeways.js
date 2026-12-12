import * as THREE from 'three';
import { causewayRoutes } from './causeway-plan.js';

const LIME = {
  mortar: [.53,.48,.39], coping: [.77,.70,.59], paving: [.71,.65,.54],
  masonry: [.57,.51,.42], footing: [.44,.41,.34], damp: [.45,.45,.37],
};
const mix = (a,b,t) => a + (b-a)*t;
function grain(i,j,k) {
  const n = Math.sin((i+1)*78.233 + (j+3)*27.47 + (k+1)*41.81) * 43758.5453;
  return n - Math.floor(n);
}

// A swept limestone deck, from existing cave/terrace lips to the next landing.
// The old mesh stays untouched. The deck (including the underwater shoulders)
// encloses the old baked stepping stones without disturbing nearby architecture.
export function makeCausewayGeometry(layout) {
  const data = { pos:[], color:[], uv:[] };
  function triangle(a,b,c,col) {
    for (const v of [a,b,c]) { data.pos.push(...v); data.color.push(...col, 1); data.uv.push(v[0],v[2]); }
  }
  function quad(a,b,c,d,palette,rnd = .5,amount = .12) {
    const col = palette.map(c => c * (1 + (rnd-.5)*amount));
    triangle(a,b,c,col); triangle(a,c,d,col);
  }
  for (const [index,{nodes}] of causewayRoutes(layout).entries()) {
    const spans = []; let s = 0;
    function tangent(a,b) { const x=b[0]-a[0], z=b[1]-a[1], len=Math.hypot(x,z); return { x:x/len,z:z/len,len }; }
    const turns = nodes.slice(0,-1).map((a,i)=>tangent(a,nodes[i+1]));
    const frames = nodes.map((_,i)=>{
      const t0=turns[Math.max(0,i-1)], t1=turns[Math.min(turns.length-1,i)];
      const x=-(t0.z+t1.z), z=t0.x+t1.x, m=Math.hypot(x,z) || 1;
      const bx=x/m, bz=z/m, f=Math.min(1.25,1/Math.max(.8,-bx*t1.z+bz*t1.x));
      return [bx*f,bz*f];
    });
    turns.forEach(({len},i)=>{spans.push({start:s,end:s+len,i});s+=len;});
    const total=s;
    function at(d,f,drop = 0,overhang = 0,yOverride) {
      const {start,end,i}=spans.find(p=>d<=p.end+1e-7) ?? spans.at(-1);
      const t=Math.min(1,Math.max(0,(d-start)/(end-start)));
      const [x,z,y,w]=nodes[i],[X,Z,Y,W]=nodes[i+1], [u,v]=frames[i],[U,V]=frames[i+1];
      // Ease between corners. The miter is only needed at the station, not
      // spread diagonally along the entire straight run.
      const endBlend=Math.min(.65,(end-start)*.5), blend0=Math.max(0,1-(d-start)/endBlend), blend1=Math.max(0,1-(end-d)/endBlend);
      const nx= -turns[i].z, nz=turns[i].x;
      const bx=nx+(u-nx)*blend0+(U-nx)*blend1, bz=nz+(v-nz)*blend0+(V-nz)*blend1;
      const w2=mix(w,W,t)*.5+overhang;
      return [mix(x,X,t)+bx*w2*f,yOverride??(mix(y,Y,t)-drop),mix(z,Z,t)+bz*w2*f];
    }
    // Include every bend and short subdivisions so the stone follows its support.
    const stations=[0];
    for (const {start,end} of spans) {
      const count=Math.max(1,Math.ceil((end-start)/.45));
      for (let i=1;i<=count;i++) stations.push(mix(start,end,i/count));
    }
    function top(a,b,l,r,shade,rnd,offset=0) {
      quad(at(a,l,offset),at(a,r,offset),at(b,r,offset),at(b,l,offset),shade,rnd);
    }
    const bottom=-(layout.pad+.35);
    function flank(a,b,side,y1,y2,over1,over2,col,rnd) {
      const A=at(a,side,y1.drop,over1,y1.literal), B=at(b,side,y1.drop,over1,y1.literal);
      const C=at(b,side,y2.drop,over2,y2.literal), D=at(a,side,y2.drop,over2,y2.literal);
      if(side<0) quad(A,B,C,D,col,rnd,.19); else quad(B,A,D,C,col,rnd,.19);
    }
    const topEdge={drop:.008}, lowerCoping={drop:.14}, sill={literal:.035}, tide={literal:-.14}, foundation={literal:bottom};
    for(let i=1;i<stations.length;i++){
      const a=stations[i-1],b=stations[i];
      // The continuous underlay is visible only in recessed surface joints.
      top(a,b,-1,1,LIME.mortar,.5,.014);
      for (const side of [-1,1]){
        flank(a,b,side,topEdge,lowerCoping,0,.08,LIME.coping,grain(index,i,side));
        flank(a,b,side,lowerCoping,sill,.08,.23,LIME.masonry,grain(index,Math.floor(i/2),side+3));
        flank(a,b,side,sill,tide,.23,.28,LIME.damp,grain(index,Math.floor(i/2),side+5));
        flank(a,b,side,tide,foundation,.28,.36,LIME.footing,grain(index,Math.floor(i/4),side));
      }
    }
    // Long road-like coping and unevenly spaced flagstones (never stepping disks).
    // Split every panel at intermediate stations to keep even the paver edges curved.
    function panels(left,right,row,palette,step,joint,start){
      let bounds=[0], k=0, d=start;
      while(d < total){ if(d>.1)bounds.push(d); d+=step*(.85+.30*grain(index,k++,row)); }
      if(total-bounds.at(-1)<.15 && bounds.length>1)bounds.pop();
      bounds.push(total);
      for(let i=1;i<bounds.length;i++){
        const a=bounds[i-1]+(i===1?0:joint),b=bounds[i]-(i===bounds.length-1?0:joint);
        const cuts=[a,...stations.filter(s=>s>a && s<b),b];
        for(let j=1;j<cuts.length;j++)top(cuts[j-1],cuts[j],left,right,palette,grain(index,i,row));
      }
    }
    panels(-1,-.83,1,LIME.coping,1.4,.010,1.05); panels(.83,1,2,LIME.coping,1.4,.010,.73);
    panels(-.818,-.01,3,LIME.paving,1.07,.012,.75); panels(.01,.818,4,LIME.paving,1.07,.012,.31);
    for(const [d,flip] of [[0,false],[total,true]]){
      const cap=[at(d,-1,.01),at(d,1,.01),at(d,1,0,.36,bottom),at(d,-1,0,.36,bottom)];
      quad(...(flip?cap.reverse():cap),LIME.masonry);
    }
  }
  if (layout.multiplayer) {
    // Flat cap and limestone tiers on the west foot of the existing stack.
    // This intentionally overlays only the terrace; the baked rock remains as it was.
    const { x, z, r, deck } = layout.multiplayer;
    const count = 48, rings = [0, .30, .57, .80, .94, 1];
    const point = (a, radius, y, overhang = 0) => [
      x + Math.cos(a) * (r * radius + overhang), y, z + Math.sin(a) * (r * radius + overhang),
    ];
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count, b = (i + 1) * Math.PI * 2 / count;
      for (let j = 1; j < rings.length; j++) {
        const inner = rings[j - 1], outer = rings[j];
        const palette = j === rings.length - 1 ? LIME.coping : LIME.paving;
        quad(point(a,inner,deck),point(b,inner,deck),point(b,outer,deck),point(a,outer,deck),palette,grain(i,j,2),.075);
      }
      const courses = [[deck,deck - .18,0,.06,LIME.coping],[deck - .18,.015,.06,.20,LIME.masonry],
        [.015,-.14,.20,.28,LIME.damp],[-.14,-(layout.pad + .35),.28,.35,LIME.footing]];
      for (let j = 0; j < courses.length; j++) {
        const [top,bottom,out1,out2,palette] = courses[j];
        quad(point(a,1,top,out1),point(b,1,top,out1),point(b,1,bottom,out2),point(a,1,bottom,out2),palette,grain(i,j,7),.12);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(data.pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(data.color,4));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(data.uv,2));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
