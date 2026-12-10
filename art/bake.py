# Bakes the light: sun + sky + the lagoon's bounce.
#  - arch: into a light map (its only UV set), stored as sqrt(light / lightScale) in 8 bits
#  - det (balusters) and veg (trees): colour x light into each face corner
# then writes public/models/world.glb, world_lm.webp and world.json.
import bpy, os, json, time, math
import numpy as np


def only(ob):
    bpy.context.view_layer.update()
    for o in bpy.context.view_layer.objects:
        if o: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob


def dilate(rgb, valid, steps):
    """Spread baked texels into the empty gaps so smaller copies of the map never pull in black."""
    rgb = rgb.copy(); valid = valid.copy()
    for _ in range(steps):
        if valid.all(): break
        acc = np.zeros_like(rgb); cnt = np.zeros(valid.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            v = np.roll(valid, (dy, dx), (0, 1)); c = np.roll(rgb, (dy, dx), (0, 1))
            acc += c * v[..., None]; cnt += v
        new = (~valid) & (cnt > 0)
        rgb[new] = acc[new] / cnt[new][:, None]; valid = valid | new
    return rgb, valid


def run(sc, obs, size, samples, ROOT, cycles):
    out = os.path.join(ROOT, 'public', 'models'); os.makedirs(out, exist_ok=True)
    arch, det, veg, rock = obs['arch'], obs['det'], obs['veg'], obs['rock']
    boats = [o for n, o in obs.items() if n.startswith('boat')]
    for b in boats: b.hide_render = True
    cycles(sc, samples); sc.cycles.use_denoising = False
    mat = arch.data.materials[0]; nt = mat.node_tree
    t0 = time.time()

    # ---- the stone's light map ----
    arch.data.uv_layers.new(name='lm'); only(arch)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=3.0 / size, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    print('unwrapped in %.1f s' % (time.time() - t0)); t0 = time.time()
    img = bpy.data.images.new('lm', size, size, alpha=True, float_buffer=True)
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img
    for n in nt.nodes: n.select = False
    tex.select = True; nt.nodes.active = tex
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=3, margin_type='EXTEND', use_clear=True, target='IMAGE_TEXTURES')
    print('light map baked in %.1f s' % (time.time() - t0)); t0 = time.time()
    px = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(size, size, 4)
    valid = px[..., 3] > 0.5; rgb = px[..., :3]
    scale = float(np.percentile(rgb[valid].max(axis=1), 99.9))
    used = float(valid.mean())
    rgb, v2 = dilate(rgb, valid, 28); rgb[~v2] = rgb[valid].mean(axis=0)
    for ax in (0, 1): rgb = 0.25 * np.roll(rgb, 1, ax) + 0.5 * rgb + 0.25 * np.roll(rgb, -1, ax)     # takes the last of the grain off
    enc = np.sqrt(np.clip(rgb / scale, 0, 1))
    o8 = bpy.data.images.new('lm8', size, size, alpha=False); o8.colorspace_settings.name = 'Non-Color'
    o8.pixels.foreach_set(np.concatenate([enc, np.ones((size, size, 1), np.float32)], axis=2).ravel())
    png = os.path.join(out, 'world_lm.png'); o8.filepath_raw = png; o8.file_format = 'PNG'; o8.save()
    print('light map: scale %.3f, %.0f%% of the sheet used, mean %.3f' % (scale, used * 100, float(rgb[valid].mean())))

    # ---- colour x light into the corners of the small things ----
    vscale = 0.0; baked = {}
    for ob in (det, veg, rock):
        me = ob.data; only(ob)
        att = me.color_attributes.new('bake', 'FLOAT_COLOR', 'CORNER'); me.color_attributes.active_color = att
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT', 'COLOR'}, target='VERTEX_COLORS')
        n = len(me.loops); c = np.empty(n * 4, np.float32); me.color_attributes['bake'].data.foreach_get('color', c); c = c.reshape(n, 4)
        a = np.empty(n * 4, np.float32); me.color_attributes['albedo'].data.foreach_get('color', a); a = a.reshape(n, 4)
        baked[ob.name] = (c[:, :3].copy(), a[:, 3].copy()); vscale = max(vscale, float(np.percentile(c[:, :3].max(axis=1), 99.7)))
    print('corners baked in %.1f s, scale %.3f' % (time.time() - t0, vscale))
    for ob in (det, veg, rock):
        me = ob.data; rgbc, alpha = baked[ob.name]
        for nme in [a.name for a in me.color_attributes]: me.color_attributes.remove(me.color_attributes[nme])
        att = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        att.data.foreach_set('color', np.concatenate([np.clip(rgbc / vscale, 0, 1), alpha[:, None]], axis=1).ravel())
        me.color_attributes.active_color = att; me.color_attributes.render_color_index = 0
    for ob in [arch] + boats:
        me = ob.data; me.color_attributes['albedo'].name = 'Col'; me.color_attributes.active_color = me.color_attributes['Col']
    for b in boats: b.hide_render = False

    # ---- write ----
    for o in bpy.context.view_layer.objects:
        if o: o.select_set(o in (arch, det, veg, rock) or o in boats)
    for o in (arch, det, veg, rock, *boats): o.data.materials.clear()
    props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    kw = dict(filepath=os.path.join(out, 'world_raw.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_materials='NONE',
              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_normals=True, export_texcoords=True,
              export_animations=False, export_cameras=False, export_lights=False)
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in props or k == 'filepath'})
    json.dump({'model': 'world.glb', 'lightmap': 'world_lm.webp', 'lightScale': scale, 'vegScale': vscale}, open(os.path.join(out, 'world.json'), 'w'))
    print('exported')
