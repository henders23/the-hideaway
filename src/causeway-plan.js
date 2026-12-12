// The old stepping-stone centrelines are saved in layout.json. Extend them onto
// their existing stairs, islands and cave lips; never reroute the geography.
const LANDINGS = {
  landing:   [[5, 37.2, .90], [1.4, 6.6, 1.30]],
  west:      [[-11.8348105549, -1.2438887129, .80], [-30.8, -26, .25]],
  tunnelOut: [[-12.6, -63.6, .25], [19.6, -65, .60]],
  p1Falls:   [[34, -19.6, 1.30], [22.3, -61.6, .60]],
  toGrotto:  [[24.4, -64.9, .60], [38.2, -70, .25]],
  toP3:      [[65.6, -106, .25], [75.6, -111.2, 1.30]],
  causeway:  [[77.6, -109, 1.30], [82.6, -14.6, 1.30]],
};
const DECK_LIFT = .075;  // covers the highest old stone; same height for clicks and feet
const DECK_WIDTH = 2.46; // accessible-width clear top, narrower at old openings

export function causewayRoutes(layout) {
  return Object.entries(layout.stones).map(([id, path]) => {
    if (id === 'multiplayer' && layout.multiplayer) return { id, nodes: layout.multiplayer.bridge };
    const [head, tail] = LANDINGS[id];
    const y = layout.stoneTop + DECK_LIFT;
    return { id, nodes: [[...head, 1.30], ...path.map(([x,z]) => [x,z,y,DECK_WIDTH]), [...tail, 1.30]] };
  });
}

export function causewayWalkSegments(routes) {
  const segs = [];
  for (const { nodes } of routes) {
    for (let i = 1; i < nodes.length; i++) {
      const [x,z,y,w] = nodes[i-1], [X,Z,Y,W] = nodes[i];
      // Same taper as the visible deck. Short segments on the taper let the
      // walk network hug the old entrance instead of treating it as wide water.
      const count = w === W ? 1 : Math.ceil(Math.hypot(X-x,Z-z) / .4);
      for (let j = 0; j < count; j++) {
        const a=j/count, b=(j+1)/count, mix=(v,V,t)=>v+(V-v)*t;
        segs.push([mix(x,X,a),mix(z,Z,a),mix(y,Y,a),mix(x,X,b),mix(z,Z,b),mix(y,Y,b),
          Math.min(mix(w,W,a),mix(w,W,b)) - .20]);
      }
    }
  }
  return segs;
}
