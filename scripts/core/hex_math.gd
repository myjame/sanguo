class_name HexMath
extends RefCounted

## Odd-R 平顶错行六角格坐标工具（96x64 大地图纯数学核心）

const MAP_W: int = 96
const MAP_H: int = 64
const SQRT3: float = 1.7320508075688772

# 6 个风向名：0东 1东北 2西北 3西 4西南 5东南
const DIR_NAMES: Array[String] = ["东", "东北", "西北", "西", "西南", "东南"]

static func key(q: int, r: int) -> String:
	return "%d,%d" % [q, r]

static func parse_key(k: String) -> Vector2i:
	var parts := k.split(",")
	return Vector2i(int(parts[0]), int(parts[1]))

static func in_bounds(q: int, r: int) -> bool:
	return q >= 0 and q < MAP_W and r >= 0 and r < MAP_H

static func oddr_to_axial(q: int, r: int) -> Vector2i:
	var aq := q - ((r - (r & 1)) >> 1)
	return Vector2i(aq, r)

static func axial_to_oddr(aq: int, ar: int) -> Vector2i:
	var q := aq + ((ar - (ar & 1)) >> 1)
	return Vector2i(q, ar)

static func distance(q1: int, r1: int, q2: int, r2: int) -> int:
	var a := oddr_to_axial(q1, r1)
	var b := oddr_to_axial(q2, r2)
	var dq := a.x - b.x
	var dr := a.y - b.y
	var ds := (-a.x - a.y) - (-b.x - b.y)
	return int((absi(dq) + absi(dr) + absi(ds)) / 2)

static func neighbors(q: int, r: int) -> Array[Vector2i]:
	var dirs: Array
	if (r & 1) == 1:
		dirs = [Vector2i(1, 0), Vector2i(1, -1), Vector2i(0, -1), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(1, 1)]
	else:
		dirs = [Vector2i(1, 0), Vector2i(0, -1), Vector2i(-1, -1), Vector2i(-1, 0), Vector2i(-1, 1), Vector2i(0, 1)]
	var out: Array[Vector2i] = []
	for d in dirs:
		var nq: int = q + d.x
		var nr: int = r + d.y
		if in_bounds(nq, nr):
			out.append(Vector2i(nq, nr))
	return out

static func neighbor_in_dir(q: int, r: int, dir_idx: int) -> Vector2i:
	var i := posmod(dir_idx, 6)
	var dirs: Array
	if (r & 1) == 1:
		dirs = [Vector2i(1, 0), Vector2i(1, -1), Vector2i(0, -1), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(1, 1)]
	else:
		dirs = [Vector2i(1, 0), Vector2i(0, -1), Vector2i(-1, -1), Vector2i(-1, 0), Vector2i(-1, 1), Vector2i(0, 1)]
	return Vector2i(q + dirs[i].x, r + dirs[i].y)

static func direction_from_to(q1: int, r1: int, q2: int, r2: int) -> int:
	var a := oddr_to_axial(q1, r1)
	var b := oddr_to_axial(q2, r2)
	var dq := b.x - a.x
	var dr := b.y - a.y
	var ax_dirs := [
		Vector2i(1, 0), Vector2i(1, -1), Vector2i(0, -1),
		Vector2i(-1, 0), Vector2i(-1, 1), Vector2i(0, 1),
	]
	var best_i := 0
	var best_dot := -1e9
	for i in range(6):
		var dot := float(dq * ax_dirs[i].x + dr * ax_dirs[i].y)
		if dot > best_dot:
			best_dot = dot
			best_i = i
	return best_i

static func hexes_in_range(cq: int, cr: int, radius: int, include_center: bool = false) -> Array[Vector2i]:
	var ca := oddr_to_axial(cq, cr)
	var out: Array[Vector2i] = []
	for dq in range(-radius, radius + 1):
		var rmin := maxi(-radius, -dq - radius)
		var rmax := mini(radius, -dq + radius)
		for dr in range(rmin, rmax + 1):
			if not include_center and dq == 0 and dr == 0:
				continue
			var o := axial_to_oddr(ca.x + dq, ca.y + dr)
			if in_bounds(o.x, o.y):
				out.append(o)
	return out

static func line_hexes(q1: int, r1: int, q2: int, r2: int, steps: int = 2) -> Array[Vector2i]:
	var d := direction_from_to(q1, r1, q2, r2)
	var out: Array[Vector2i] = []
	var cur := Vector2i(q1, r1)
	for _i in range(steps):
		var nxt := neighbor_in_dir(cur.x, cur.y, d)
		if not in_bounds(nxt.x, nxt.y):
			break
		out.append(nxt)
		cur = nxt
	return out

## 尖顶六角格世界像素坐标（用于地图批量渲染与鼠标拾取）
static func hex_to_world(q: int, r: int, hex_size: float) -> Vector2:
	var w := SQRT3 * hex_size
	var x := w * (float(q) + 0.5 * float(r & 1))
	var y := 1.5 * hex_size * float(r)
	return Vector2(x, y)

static func world_to_hex(pos: Vector2, hex_size: float) -> Vector2i:
	# Exact axial cube rounding for pointy-top odd-r hexes
	var qf := (SQRT3 / 3.0 * pos.x - 1.0 / 3.0 * pos.y) / hex_size
	var rf := (2.0 / 3.0 * pos.y) / hex_size
	var sf := -qf - rf
	var rq := roundi(qf)
	var rr := roundi(rf)
	var rs := roundi(sf)
	var qd := absf(float(rq) - qf)
	var rd := absf(float(rr) - rf)
	var sd := absf(float(rs) - sf)
	if qd > rd and qd > sd:
		rq = -rr - rs
	elif rd > sd:
		rr = -rq - rs
	return axial_to_oddr(rq, rr)

static func build_hex_polygon(hex_size: float) -> PackedVector2Array:
	var pts := PackedVector2Array()
	pts.resize(6)
	for i in range(6):
		var ang := deg_to_rad(60.0 * float(i) - 30.0)
		pts[i] = Vector2(cos(ang) * hex_size, sin(ang) * hex_size)
	return pts
