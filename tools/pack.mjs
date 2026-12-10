// After art/build.py --bake: pack the model (meshopt, light-map UVs kept at 16 bits) and the light map (WebP).
//   node tools/pack.mjs
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import url from 'node:url';

const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
// the packing libraries come from this project when installed here (see README), otherwise from $TOOLKIT_ROOT
const own = fs.existsSync(path.join(root, 'node_modules/@gltf-transform/core'));
const require = createRequire(path.join(own ? root : (process.env.TOOLKIT_ROOT || path.resolve(root, '../toolkit')), 'package.json'));
const { NodeIO, PropertyType } = require('@gltf-transform/core');
const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
const { meshopt, prune, dedup } = require('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder } = require('meshoptimizer');
await MeshoptEncoder.ready; await MeshoptDecoder.ready;

const dir = path.join(root, 'public/models');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(path.join(dir, 'world_raw.glb'));
await doc.transform(
  dedup({ propertyTypes: [PropertyType.ACCESSOR] }), prune({ keepAttributes: true }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 15, quantizeNormal: 10, quantizeTexcoord: 16, quantizeColor: 8 }),
);
await io.write(path.join(dir, 'world.glb'), doc);
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) console.log(m.getName(), p.listSemantics().join(' '), p.getAttribute('POSITION').getCount(), 'points');

const ffmpeg = process.env.FFMPEG || [path.join(os.homedir(), '.local/bin/ffmpeg'), '/opt/homebrew/bin/ffmpeg'].find((p) => fs.existsSync(p)) || 'ffmpeg';
execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', path.join(dir, 'world_lm.png'), '-c:v', 'libwebp', '-quality', '93', '-compression_level', '6', path.join(dir, 'world_lm.webp')]);
const kb = (f) => (fs.statSync(path.join(dir, f)).size / 1024).toFixed(0) + ' kB';
console.log('world.glb', kb('world.glb'), '| world_lm.webp', kb('world_lm.webp'));
