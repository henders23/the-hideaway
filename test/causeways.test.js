import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Box3, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { causewayRoutes } from '../src/causeway-plan.js';
import { makeCausewayGeometry } from '../src/causeways.js';
import { makeWalk } from '../src/island.js';

const layout = JSON.parse(fs.readFileSync(new URL('../src/layout.json', import.meta.url), 'utf8'));
const routes = causewayRoutes(layout);
const geometry = makeCausewayGeometry(layout);
const walk = makeWalk(layout);
const mesh = new Mesh(geometry, new MeshBasicMaterial());
mesh.updateMatrixWorld();
const down = new Vector3(0, -1, 0);

test('all limestone paths are finite, continuous above the legacy plank tops, and clickable', () => {
  assert.deepEqual(routes.map((r) => r.id), Object.keys(layout.stones));
  const bounds = new Box3().setFromBufferAttribute(geometry.getAttribute('position'));
  assert.ok(Number.isFinite(bounds.min.x) && bounds.min.y < -1.5 && bounds.max.y > 1);
  assert.ok(geometry.getAttribute('position').count < 80000);
  let samples = 0;
  for (const {id, nodes} of routes) {
    if (id !== 'multiplayer') { assert.equal(nodes[0][3], 1.30); assert.equal(nodes.at(-1)[3], 1.30); }
    for (let i=1;i<nodes.length;i++) {
      const [x,z,y]=nodes[i-1], [X,Z,Y]=nodes[i];
      const len=Math.hypot(X-x,Z-z), ox=-(Z-z)/len, oz=(X-x)/len;
      const count=Math.max(3,Math.ceil(len/1.2));
      for(let j=1;j<count;j++) {
        const t=j/count, q=x+(X-x)*t, w=z+(Z-z)*t, expected=y+(Y-y)*t;
        for(const offset of i>1&&i<nodes.length-1?[-.87,0,.87]:[0]) {
          const cx=q+ox*offset, cz=w+oz*offset, ray=new Raycaster(new Vector3(cx,8,cz),down);
          const hit=ray.intersectObject(mesh)[0];
          assert.ok(hit, `${id}: visual gap at ${cx},${cz}`);
          assert.ok(Math.abs(hit.point.y-expected)<.18,`${id}: rendered height should match route`);
          const yy=walk.heightAt(cx,cz);
          assert.ok(yy>-1e9 && Math.abs(yy-hit.point.y)<.50,`${id}: walking height should match rendered stone`);
          if(offset===0 && !walk.blocked(cx,cz)) assert.ok(walk.pick({x:cx,y:4,z:cz},down),`${id}: clicking should target the deck`);
          samples++;
        }
      }
    }
  }
  assert.ok(samples>320);
});

test('same destinations are reachable from the landing after the path conversion', () => {
  for(const [label,x,z] of [
    ['Cove',1.4,7.6],['Lighthouse',56.4,-22.2],['Causeway',79,-40],
    ['Falls',22,-62.4],['Grotto',43.4,-78.4],['Lagoon',77.4,-104.6],
    ['Tunnel',-29.8,-22.8],['Workshop',-28.6,-52.2],['Multiplayer Island',96.55,21.2],
  ]) assert.ok(walk.route(layout.start.x,layout.start.z,x,z), label);
  assert.equal(walk.ok(-25,22), false, 'open water should remain off-limits');
  assert.ok(walk.heightAt(-30.8,-26)<=.35 && walk.heightAt(38.2,-70)<=.35,
    'old cave-mouth elevation must remain effectively unchanged');
});

test('multiplayer exhibits moved once and have a walkable approach at deck height', () => {
  assert.ok(!layout.exhibits.some(e => e.slot === 'grotto9' || e.slot === 'workshop1'));
  assert.equal(layout.multiplayer.stack, 'east');
  assert.equal(layout.exhibits.filter(e => e.slot.startsWith('multi')).length, 4);
  const terrace = layout.multiplayer;
  for (const e of layout.exhibits.filter(e => e.slot.startsWith('multi'))) {
    const x=e.x+Math.sin(e.yaw)*e.view, z=e.z+Math.cos(e.yaw)*e.view;
    assert.ok(walk.route(layout.start.x,layout.start.z,x,z), e.slot);
    assert.ok(Math.abs(walk.heightAt(x,z)-terrace.deck)<.001);
    const hit=new Raycaster(new Vector3(x,8,z),down).intersectObject(mesh)[0];
    assert.ok(hit&&Math.abs(hit.point.y-terrace.deck)<.001);
  }
  assert.ok(!walk.ok(105,28), 'the old stack itself is not navigable');
  assert.ok(!walk.ok(106,14), 'open water beside the new crossing stays nonwalkable');
});

test('Analytica occupies a separate Cove arch without blocking main arrival', () => {
  const e=layout.exhibits.find(e=>e.slot==='cove6');
  assert.ok(e&&e.kind==='frame');
  const x=e.x+Math.sin(e.yaw)*e.view,z=e.z+Math.cos(e.yaw)*e.view;
  assert.ok(walk.route(layout.start.x,layout.start.z,x,z));
  assert.ok(walk.ok(x,z)&&!walk.ok(e.x,e.z));
  assert.ok(walk.clear(1.4,6.6,1.4,4.25));
  assert.equal(layout.exhibits.filter(e=>e.slot.startsWith('cove')).length,7);
});
