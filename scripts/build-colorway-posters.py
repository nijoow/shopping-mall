"""Render preset colorways from the same GLBs and palette as the product viewer.

Run from the repository root with Blender and ImageMagick installed:
  node --experimental-strip-types --disable-warning=ExperimentalWarning scripts/colorway-posters.mjs
"""
import bpy
import json
import sys
from pathlib import Path
from mathutils import Vector

def linear_color(value):
    channels = [int(value[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
                 for c in channels) + (1.0,)

source, output = sys.argv[sys.argv.index('--') + 1:]
output = Path(output)
for design in json.loads(Path(source).read_text()):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(Path(design['file']).resolve()))
    scene = bpy.context.scene
    vertices = [obj.matrix_world @ Vector(corner) for obj in scene.objects
                if obj.type == 'MESH' for corner in obj.bound_box]
    low, high = (Vector(tuple(op(v[i] for v in vertices) for i in range(3)))
                 for op in (min, max))
    center = (low + high) / 2
    for material in bpy.data.materials:
        part = material.name.split('.')[0]
        if part not in design['colors'] or not material.node_tree:
            continue
        tree = material.node_tree
        bsdf = next((node for node in tree.nodes if node.type == 'BSDF_PRINCIPLED'), None)
        if not bsdf:
            continue
        base = bsdf.inputs['Base Color']
        color = linear_color(design['colors'][part])
        if base.is_linked:
            source_socket = base.links[0].from_socket
            mix = tree.nodes.new('ShaderNodeMixRGB')
            mix.blend_type = 'MULTIPLY'
            mix.inputs[0].default_value = 1
            mix.inputs[2].default_value = color
            tree.links.new(source_socket, mix.inputs[1])
            tree.links.new(mix.outputs[0], base)
        else:
            base.default_value = color

    span = max(high - low)
    bpy.ops.object.camera_add(location=center + span * Vector((1.45, -2.1, .92)))
    camera = bpy.context.object
    camera.rotation_euler = (center - camera.location).to_track_quat('-Z', 'Y').to_euler()
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 1.20 * span
    scene.camera = camera
    world = bpy.data.worlds.new('Studio')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.25, .25, .25, 1)
    for direction, strength, size in [((.3, -1.5, 2), 150, 1.5), ((-1.2, -.4, 1.1), 85, 1.3), ((1, 1.5, 1.4), 130, 1.2)]:
        pos = center + span * Vector(direction)
        bpy.ops.object.light_add(type='AREA', location=pos)
        light = bpy.context.object
        light.data.energy = strength * span * span
        light.data.size = span * size
        light.rotation_euler = (center - pos).to_track_quat('-Z', 'Y').to_euler()
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 32
    scene.cycles.use_denoising = False
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 4
    scene.render.resolution_x, scene.render.resolution_y = 720, 590
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'AgX'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.filepath = str(output / f"{design['name']}.png")
    bpy.ops.render.render(write_still=True)
