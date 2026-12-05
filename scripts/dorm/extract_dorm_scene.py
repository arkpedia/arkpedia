#!/usr/bin/env python3
"""
Extract an Arknights Base Dormitory theme from official Unity AssetBundles + building_data.json
into a compact web-ready 3D scene directory:
  - scene.json  (room shell, quickSetup placements, materials, attach points, camera)
  - scene.bin   (packed Float32 positions/normals/uvs + Uint16 indices)
  - *.webp      (furniture atlases, floor, wallpaper, shadow textures)
"""
import argparse
import base64
import gzip
import io
import json
import math
import os
import ssl
import struct
import urllib.request
import zipfile

import UnityPy
from UnityPy.enums import CompressionFlags
from UnityPy.helpers import CompressionHelper

def decompress_lz4_ak(data: bytes, uncompressed_size: int) -> bytes:
    out = bytearray(uncompressed_size)
    ip = op = 0
    n = len(data)
    while ip < n:
        token = data[ip]; ip += 1
        lit_len = token & 0x0F
        if lit_len == 15:
            while ip < n:
                b = data[ip]; ip += 1; lit_len += b
                if b != 255: break
        if lit_len:
            out[op:op + lit_len] = data[ip:ip + lit_len]; ip += lit_len; op += lit_len
        if ip >= n or op >= uncompressed_size: break
        offset = (data[ip] << 8) | data[ip + 1]; ip += 2
        match_len = (token >> 4) + 4
        if (token >> 4) == 15:
            while ip < n:
                b = data[ip]; ip += 1; match_len += b
                if b != 255: break
        match_pos = op - offset
        for _ in range(match_len):
            out[op] = out[match_pos]; op += 1; match_pos += 1
    return bytes(out[:op])

CompressionHelper.DECOMPRESSION_MAP[CompressionFlags.LZHAM] = decompress_lz4_ak
CompressionHelper.DECOMPRESSION_MAP[4] = decompress_lz4_ak

SSL_CTX = ssl.create_default_context()
SSL_CTX.check_hostname = False
SSL_CTX.verify_mode = ssl.CERT_NONE

def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "arkpedia-dorm-extractor/1.0"})
    with urllib.request.urlopen(req, context=SSL_CTX, timeout=30) as resp:
        return resp.read()

def fetch_json(url: str):
    return json.loads(fetch_bytes(url).decode("utf-8"))

def download_ab(res_ver: str, ab_name: str, cache_dir: str) -> str:
    os.makedirs(cache_dir, exist_ok=True)
    local_ab = os.path.join(cache_dir, os.path.basename(ab_name))
    if os.path.exists(local_ab):
        return local_ab
    dat_name = ab_name.replace("/", "_").rsplit(".", 1)[0] + ".dat"
    url = f"https://ak.hycdn.cn/assetbundle/official/Android/assets/{res_ver}/{dat_name}"
    raw = fetch_bytes(url)
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        with open(local_ab, "wb") as f:
            f.write(zf.read(zf.namelist()[0]))
    return local_ab

def parse_obj_mesh(obj_text: str):
    """Parse UnityPy Mesh.export() OBJ text into indexed float arrays (keeping Unity's native +X right)."""
    verts = []
    uvs = []
    norms = []
    # Unique vertex tuples -> index
    vert_map = {}
    out_pos = []
    out_uv = []
    out_norm = []
    indices = []

    for line in obj_text.splitlines():
        if line.startswith("v "):
            p = line.split()
            # UnityPy mesh.export() negates X to convert Unity LH -> OBJ RH.
            # Un-negate X so coordinates stay in Unity's native left-handed room space (+X right, +Y up, -Z forward).
            verts.append((-float(p[1]), float(p[2]), float(p[3])))
        elif line.startswith("vt "):
            p = line.split()
            uvs.append((float(p[1]), 1.0 - float(p[2])))
        elif line.startswith("vn "):
            p = line.split()
            norms.append((-float(p[1]), float(p[2]), float(p[3])))
        elif line.startswith("f "):
            parts = line.split()[1:]
            face_idx = []
            for tok in parts:
                sp = tok.split("/")
                vi = int(sp[0]) - 1
                ti = int(sp[1]) - 1 if len(sp) > 1 and sp[1] else -1
                ni = int(sp[2]) - 1 if len(sp) > 2 and sp[2] else -1
                key = (vi, ti, ni)
                idx = vert_map.get(key)
                if idx is None:
                    idx = len(out_pos) // 3
                    vert_map[key] = idx
                    v = verts[vi]
                    out_pos.extend(v)
                    t = uvs[ti] if 0 <= ti < len(uvs) else (0.0, 0.0)
                    out_uv.extend(t)
                    n = norms[ni] if 0 <= ni < len(norms) else (0.0, 1.0, 0.0)
                    out_norm.extend(n)
                face_idx.append(idx)
            # Triangulate fan (reverse winding since we un-negated X)
            for i in range(1, len(face_idx) - 1):
                indices.extend([face_idx[0], face_idx[i + 1], face_idx[i]])

    return out_pos, out_uv, out_norm, indices

def quat_to_mat4(q):
    x, y, z, w = q.x, q.y, q.z, q.w
    xx, yy, zz = x*x, y*y, z*z
    xy, xz, yz = x*y, x*z, y*z
    wx, wy, wz = w*x, w*y, w*z
    return [
        [1 - 2*(yy + zz), 2*(xy - wz),     2*(xz + wy),     0],
        [2*(xy + wz),     1 - 2*(xx + zz), 2*(yz - wx),     0],
        [2*(xz - wy),     2*(yz + wx),     1 - 2*(xx + yy), 0],
        [0,               0,               0,               1],
    ]

def trs_mat4(pos, rot, scale):
    m = quat_to_mat4(rot)
    for r in range(3):
        m[r][0] *= scale.x
        m[r][1] *= scale.y
        m[r][2] *= scale.z
    m[0][3] = pos.x
    m[1][3] = pos.y
    m[2][3] = pos.z
    return m

def mat4_mul(a, b):
    out = [[0.0]*4 for _ in range(4)]
    for i in range(4):
        for j in range(4):
            out[i][j] = sum(a[i][k] * b[k][j] for k in range(4))
    return out

def transform_point(m, pt):
    x, y, z = pt
    return (
        m[0][0]*x + m[0][1]*y + m[0][2]*z + m[0][3],
        m[1][0]*x + m[1][1]*y + m[1][2]*z + m[1][3],
        m[2][0]*x + m[2][1]*y + m[2][2]*z + m[2][3],
    )

def apply_mat4_to_positions(m, positions):
    out = []
    for i in range(0, len(positions), 3):
        x, y, z = transform_point(m, (positions[i], positions[i+1], positions[i+2]))
        out.extend([x, y, z])
    return out

def extract_theme(theme_id: str, out_root: str, cache_dir: str, building_data=None, ab_infos=None, res_ver=None):
    if res_ver is None:
        ver = fetch_json("https://ak-conf.hypergryph.com/config/prod/official/Android/version")
        res_ver = ver["resVersion"]
    if ab_infos is None:
        hot = fetch_json(f"https://ak.hycdn.cn/assetbundle/official/Android/assets/{res_ver}/hot_update_list.json")
        ab_infos = hot["abInfos"]
    if building_data is None:
        building_data = fetch_json("https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/master/cn/gamedata/excel/building_data.json")

    theme = building_data["customData"]["themes"].get(theme_id)
    if not theme:
        raise ValueError(f"Theme {theme_id} not found in building_data.json")
    all_furni = building_data["customData"]["furnitures"]

    # Derive theme bundle key: furni_set_tsarPalace -> furni_tsarpalace
    short_key = theme_id.replace("furni_set_", "furni_").lower()
    prefab_ab = next((b["name"] for b in ab_infos if b["name"].lower().startswith(f"building/diy/prefabs/furnitures/{short_key}.")), None)
    if not prefab_ab:
        # Fallback: try prefixes of each furniture id in the theme
        prefixes = []
        for sample_id in (theme.get("furnitures") or []):
            parts = sample_id.split("_")
            if len(parts) >= 2:
                p2 = "_".join(parts[:2]).lower()
                if p2 not in prefixes:
                    prefixes.append(p2)
            if len(parts) >= 3:
                p3 = "_".join(parts[:3]).lower()
                if p3 not in prefixes:
                    prefixes.append(p3)
        for prefix in prefixes:
            prefab_ab = next((b["name"] for b in ab_infos if b["name"].lower().startswith(f"building/diy/prefabs/furnitures/{prefix}.")), None)
            if prefab_ab:
                break
    if not prefab_ab:
        raise ValueError(f"Could not locate furniture prefab bundle for {theme_id}")

    # Locate floor & wallpaper bundles from quickSetup / theme furnitures
    floor_id = None
    wall_id = None
    for fid in theme.get("furnitures", []):
        f = all_furni.get(fid, {})
        loc = f.get("location")
        if loc == "CARPET" and "floor" in fid.lower():
            pass
        if loc == "FLOOR_TILE" or f.get("type") == "FLOOR":
            floor_id = fid
        elif loc == "WALLPAPER" or f.get("type") == "WALLPAPER":
            wall_id = fid

    floor_ab = next((b["name"] for b in ab_infos if floor_id and f"building/diy/materials/{floor_id.lower()}." in b["name"].lower()), None)
    wall_ab = next((b["name"] for b in ab_infos if wall_id and f"building/diy/materials/{wall_id.lower()}." in b["name"].lower()), None)
    room_ab = next((b["name"] for b in ab_infos if b["name"].lower().startswith("building/diy/arts/models/room/s_room_dormitory_6x2.")), None)

    out_dir = os.path.join(out_root, theme_id)
    os.makedirs(out_dir, exist_ok=True)

    textures = {}  # tex_name -> filename

    def save_texture(tex_obj, alias=None):
        name = alias or tex_obj.m_Name
        if name in textures:
            return textures[name]
        img = tex_obj.image
        fname = f"{name}.webp"
        img.save(os.path.join(out_dir, fname), "WEBP", quality=88)
        textures[name] = fname
        return fname

    floor_tex = None
    if floor_ab:
        env = UnityPy.load(download_ab(res_ver, floor_ab, cache_dir))
        for obj in env.objects:
            if obj.type.name == "Texture2D":
                floor_tex = save_texture(obj.read(), "floor")
                break

    wall_tex = None
    if wall_ab:
        env = UnityPy.load(download_ab(res_ver, wall_ab, cache_dir))
        for obj in env.objects:
            if obj.type.name == "Texture2D":
                wall_tex = save_texture(obj.read(), "wallpaper")
                break

    # Pack binary buffers
    bin_chunks = bytearray()
    def append_buffer(arr, fmt):
        # 4-byte align
        while len(bin_chunks) % 4 != 0:
            bin_chunks.append(0)
        offset = len(bin_chunks)
        data = struct.pack(f"<{len(arr)}{fmt}", *arr)
        bin_chunks.extend(data)
        return {"byteOffset": offset, "count": len(arr)}

    # 1. Extract room shell meshes (align interior floor to X=[0,34], Y=[0,10], Z=[-10,0])
    room_draws = []
    if room_ab:
        env = UnityPy.load(download_ab(res_ver, room_ab, cache_dir))
        # After un-negating OBJ X, s_room_dormitory_6x2 spans X=[-35,-1], Y=[1,11], Z=[-10,0]
        # with the back wall at Z=-10 and the open front/frame at Z=0.
        # Map (x, y, z) -> (x + 35, y - 1, -10 - z) so back wall is Z=0, open front/frame is Z=-10.
        room_shift = [[1,0,0,35],[0,1,0,-1],[0,0,-1,-10],[0,0,0,1]]
        for obj in env.objects:
            if obj.type.name == "Mesh":
                m = obj.read()
                pos, uv, norm, idx = parse_obj_mesh(m.export())
                if not idx:
                    continue
                pos = apply_mat4_to_positions(room_shift, pos)
                part_name = m.m_Name
                tex_file = None
                color = [0.16, 0.19, 0.23, 1.0]
                if part_name == "room":
                    tex_file = wall_tex
                    color = [1.0, 1.0, 1.0, 1.0]
                elif part_name == "floor":
                    tex_file = floor_tex
                    color = [1.0, 1.0, 1.0, 1.0]
                elif part_name in ("LDoor", "RDoor"):
                    color = [0.22, 0.25, 0.30, 1.0]
                elif part_name == "frame":
                    color = [0.09, 0.11, 0.14, 1.0]
                room_draws.append({
                    "name": part_name,
                    "texture": tex_file,
                    "color": color,
                    "alphaMode": "OPAQUE",
                    "positions": append_buffer(pos, "f"),
                    "uvs": append_buffer(uv, "f"),
                    "normals": append_buffer(norm, "f"),
                    "indices": append_buffer(idx, "H"),
                })

    # 2. Extract all furniture prefabs from prefab_ab
    prefab_env = UnityPy.load(download_ab(res_ver, prefab_ab, cache_dir))

    # Map Material path_id -> (texture_filename, alphaMode)
    mat_info = {}
    for obj in prefab_env.objects:
        if obj.type.name == "Material":
            mat = obj.read()
            tex_file = None
            for k, v in mat.m_SavedProperties.m_TexEnvs:
                if k == "_MainTex" and v.m_Texture.path_id:
                    try:
                        tex_obj = v.m_Texture.read()
                        tex_file = save_texture(tex_obj)
                    except Exception:
                        pass
            mname = mat.m_Name.lower()
            alpha_mode = "OPAQUE"
            if "shadow" in mname:
                alpha_mode = "SHADOW"
            elif "cutout" in mname or "alpha" in mname:
                alpha_mode = "CUTOUT"
            elif "fire" in mname or "glow" in mname or "effect" in mname:
                alpha_mode = "ADDITIVE"
            mat_info[obj.path_id] = (tex_file, alpha_mode)

    # Walk each root prefab
    prefab_catalog = {}  # furnitureId -> { draws: [...], attachPoints: [...] }

    def collect_node(t_obj, parent_mat, draws, attach_points, inside_attach=False):
        go = t_obj.m_GameObject.read()
        local_m = trs_mat4(t_obj.m_LocalPosition, t_obj.m_LocalRotation, t_obj.m_LocalScale)
        world_m = mat4_mul(parent_mat, local_m)
        gname = go.m_Name

        if gname == "attach_point":
            for ch_ref in t_obj.m_Children:
                collect_node(ch_ref.read(), world_m, draws, attach_points, inside_attach=True)
            return

        if inside_attach:
            pt = transform_point(world_m, (0.0, 0.0, 0.0))
            attach_points.append({"name": gname, "x": round(pt[0], 3), "y": round(pt[1], 3), "z": round(pt[2], 3)})
            return

        mesh_ref = None
        mat_ref = None
        for comp_ref in go.m_Components:
            if comp_ref.type.name == "MeshFilter":
                mf = comp_ref.read()
                if mf.m_Mesh.path_id:
                    mesh_ref = mf.m_Mesh
            elif comp_ref.type.name == "MeshRenderer":
                mr = comp_ref.read()
                if mr.m_Materials and mr.m_Materials[0].path_id:
                    mat_ref = mr.m_Materials[0]

        if mesh_ref is not None:
            m = mesh_ref.read()
            pos, uv, norm, idx = parse_obj_mesh(m.export())
            if idx:
                pos = apply_mat4_to_positions(world_m, pos)
                tex_file, alpha_mode = mat_info.get(mat_ref.path_id, (None, "OPAQUE")) if mat_ref else (None, "OPAQUE")
                # Skip raw fire/noise particle planes if no clean texture
                if alpha_mode != "ADDITIVE":
                    draws.append({
                        "name": gname,
                        "texture": tex_file,
                        "alphaMode": alpha_mode,
                        "positions": append_buffer(pos, "f"),
                        "uvs": append_buffer(uv, "f"),
                        "normals": append_buffer(norm, "f"),
                        "indices": append_buffer(idx, "H"),
                    })

        for ch_ref in t_obj.m_Children:
            collect_node(ch_ref.read(), world_m, draws, attach_points, inside_attach=False)

    ident = [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]]
    for obj in prefab_env.objects:
        if obj.type.name == "Transform":
            t = obj.read()
            if t.m_Father.path_id == 0:
                go = t.m_GameObject.read()
                draws = []
                attach_points = []
                collect_node(t, ident, draws, attach_points)
                if draws or attach_points:
                    prefab_catalog[go.m_Name] = {"draws": draws, "attachPoints": attach_points}

    # 3. Build quickSetup placements
    placements = []
    for item in theme.get("quickSetup", []):
        fid = item["furnitureId"]
        fmeta = all_furni.get(fid, {})
        loc = fmeta.get("location", "FLOOR")
        if loc in ("WALLPAPER", "FLOOR_TILE") or fmeta.get("type") in ("WALLPAPER", "FLOOR"):
            continue
        prefab = prefab_catalog.get(fid)
        if not prefab:
            continue
        pos0 = item.get("pos0", 0)
        pos1 = item.get("pos1", 0)
        direction = item.get("dir", 0)
        width = fmeta.get("width", 1)
        depth = fmeta.get("depth", 1)
        height = fmeta.get("height", 1)

        # Map Arknights grid coords to Unity interior room space: X=[0,34], Y=[0,10], Z=[-10,0]
        if loc == "WALL":
            wx, wy, wz = float(pos0), float(pos1), 0.0
        elif loc == "CEILING":
            wx, wy, wz = float(pos0), 10.0, -float(pos1)
        else:  # FLOOR or CARPET
            wx, wy, wz = float(pos0), 0.0, -float(pos1)

        # Determine interaction type from building_data type/subType
        ftype = fmeta.get("type", "")
        fsub = fmeta.get("subType", "")
        action = "inspect"
        if ftype == "BEDDING" or "BED" in fsub:
            action = "sleep"
        elif ftype == "SEATING" or fsub in ("SOFA", "CHAIR", "STOOL", "BENCH"):
            action = "sit"

        placements.append({
            "furnitureId": fid,
            "name": fmeta.get("name", fid),
            "location": loc,
            "type": ftype,
            "subType": fsub,
            "action": action,
            "width": width,
            "depth": depth,
            "height": height,
            "x": wx,
            "y": wy,
            "z": wz,
            "dir": direction,
        })

    bin_gzip_b64 = base64.b64encode(gzip.compress(bytes(bin_chunks), compresslevel=9)).decode("ascii")
    scene = {
        "version": 1,
        "themeId": theme_id,
        "title": theme.get("name", theme_id),
        "room": {"width": 34, "height": 10, "depth": 10},
        "textures": list(set(textures.values())),
        "roomDraws": room_draws,
        "prefabs": prefab_catalog,
        "placements": placements,
        "binBytes": len(bin_chunks),
        "binGzipBase64": bin_gzip_b64,
    }

    with open(os.path.join(out_dir, "scene.json"), "w", encoding="utf-8") as f:
        json.dump(scene, f, ensure_ascii=False, separators=(",", ":"))

    print(f"Extracted {theme_id}: {len(room_draws)} room draws, {len(prefab_catalog)} prefabs, {len(placements)} placements, {len(bin_chunks)} bin bytes ({len(bin_gzip_b64)} b64 gzip), {len(textures)} textures")
    return scene

if __name__ == "__main__":
    import re
    from concurrent.futures import ThreadPoolExecutor, as_completed

    ap = argparse.ArgumentParser()
    ap.add_argument("theme_id", nargs="?")
    ap.add_argument("--all-from-rewards", help="Path to event-rewards.json to batch-extract all event furniture themes")
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", default="/Users/hyunmin/.gemini/antigravity/brain/fca364d4-ea5b-4a17-9f5a-b8bd6c2e6012/scratch/dorm_bundles")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    if args.all_from_rewards:
        with open(args.all_from_rewards, "r", encoding="utf-8") as f:
            rewards = json.load(f)
        theme_ids = set()
        for ev in (rewards.get("events") or rewards).values():
            for g in (ev.get("groups") or []):
                if g.get("kind") == "furniture-set":
                    tid = g.get("themeId")
                    if not tid and isinstance(g.get("source"), str):
                        m = re.search(r"furni_set_[a-zA-Z0-9_]+", g["source"])
                        if m:
                            tid = m.group(0)
                    if tid:
                        theme_ids.add(tid)
        theme_list = sorted(theme_ids)
        print(f"Fetching CN version, hot_update_list, and building_data for {len(theme_list)} themes...")
        ver = fetch_json("https://ak-conf.hypergryph.com/config/prod/official/Android/version")
        res_ver = ver["resVersion"]
        hot = fetch_json(f"https://ak.hycdn.cn/assetbundle/official/Android/assets/{res_ver}/hot_update_list.json")
        ab_infos = hot["abInfos"]
        building_data = fetch_json("https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/master/cn/gamedata/excel/building_data.json")
        # Pre-download shared room shell once
        room_ab = next((b["name"] for b in ab_infos if b["name"].lower().startswith("building/diy/arts/models/room/s_room_dormitory_6x2.")), None)
        if room_ab:
            download_ab(res_ver, room_ab, args.cache)

        ok, skipped, failed = 0, 0, []
        def run_one(tid):
            scene_path = os.path.join(args.out, tid, "scene.json")
            if not args.force and os.path.exists(scene_path):
                return ("skip", tid, None)
            try:
                extract_theme(tid, args.out, args.cache, building_data=building_data, ab_infos=ab_infos, res_ver=res_ver)
                return ("ok", tid, None)
            except Exception as e:
                return ("fail", tid, str(e))

        with ThreadPoolExecutor(max_workers=6) as pool:
            futs = [pool.submit(run_one, tid) for tid in theme_list]
            for fut in as_completed(futs):
                status, tid, err = fut.result()
                if status == "ok":
                    ok += 1
                elif status == "skip":
                    skipped += 1
                else:
                    failed.append((tid, err))
                    print(f"FAILED {tid}: {err}")
        print(f"\nBatch complete: {ok} extracted, {skipped} skipped, {len(failed)} failed")
    elif args.theme_id:
        extract_theme(args.theme_id, args.out, args.cache)
    else:
        ap.error("Provide theme_id or --all-from-rewards")
