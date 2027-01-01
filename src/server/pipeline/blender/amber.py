import ctypes
import json
import math
import os
import sys

import bpy
from mathutils import Vector


class ProcessMemory(ctypes.Structure):
    _fields_ = [
        ("size", ctypes.c_uint32),
        ("faults", ctypes.c_uint32),
        ("peak", ctypes.c_size_t),
        ("rest", ctypes.c_size_t * 7),
    ]


def check_memory():
    counters = ProcessMemory()
    size = ctypes.sizeof(counters)
    if not ctypes.windll.psapi.GetProcessMemoryInfo(ctypes.c_void_p(-1), ctypes.byref(counters), size):
        raise OSError("memory")
    print("DELTA_PEAK", counters.peak, flush=True)
    if counters.peak > limit:
        raise MemoryError()


def material(name, color):
    surface = bpy.data.materials.new(name)
    surface.diffuse_color = (*color, 1)
    bpy.context.object.data.materials.append(surface)


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 4
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 2
    scene.render.resolution_x = 180
    scene.render.resolution_y = 320
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new("Twilight")
    scene.world.color = (0.05, 0.09, 0.2)
    bpy.ops.mesh.primitive_plane_add(size=80)
    material("Slate", (0.035, 0.07, 0.14))
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=1.25, depth=0.4, location=(0, 0, 0.2))
    material("Base", (0.1, 0.38, 0.55))
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.86)
    gem = bpy.context.object
    material("Amber", (1, 0.27, 0.025))
    bpy.ops.object.light_add(type="POINT", location=(2, -2, 4))
    light = bpy.context.object.data
    bpy.ops.object.camera_add()
    scene.camera = bpy.context.object
    return scene, gem, light


def render():
    scene, gem, light = setup()
    scene.render.fps = fps
    scene.frame_end = len(impacts)
    for frame, impact in enumerate(impacts, 1):
        angle = math.tau * (frame - 1) / scene.frame_end
        scene.frame_set(frame)
        gem.location.z = 1.26 + 1.35 * (1 - impact)
        gem.rotation_euler.z = angle
        light.energy = 850 + 1200 * impact
        camera = scene.camera
        camera.location = (7 * math.sin(angle), -7 * math.cos(angle), 3.6)
        camera.rotation_euler = (Vector((0, 0, 1.65)) - camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.abspath(f"{frame:04}.png")
        bpy.ops.render.render(write_still=True)
        check_memory()


version, limit, fps, impacts = json.loads(sys.argv[sys.argv.index("--") + 1])
if list(bpy.app.version) != version or bpy.app.online_access:
    raise RuntimeError('runtime')
check_memory()
render()
