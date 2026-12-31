class_name MapGenerator
extends RefCounted

## 确定性全中国 96x64 六角格地形生成器（12种地形、黄河长江水系、干线官道、64据点、城周用地）

const TERRAIN_INFO: Dictionary = {
	"grass":    {"name": "草地", "move_cost": 2, "def_bonus": 0.00, "flammable": true},
	"road":     {"name": "官道", "move_cost": 1, "def_bonus": -0.05, "flammable": false},
	"waste":    {"name": "荒地", "move_cost": 3, "def_bonus": 0.00, "flammable": true},
	"forest":   {"name": "森林", "move_cost": 4, "def_bonus": 0.12, "flammable": true},
	"swamp":    {"name": "湿地", "move_cost": 5, "def_bonus": -0.05, "flammable": false},
	"poison":   {"name": "毒泉", "move_cost": 5, "def_bonus": -0.10, "flammable": false},
	"ford":     {"name": "浅滩", "move_cost": 3, "def_bonus": -0.08, "flammable": false},
	"river":    {"name": "大河", "move_cost": 3, "def_bonus": 0.00, "flammable": false},
	"cliffroad":{"name": "栈道", "move_cost": 5, "def_bonus": 0.15, "flammable": true},
	"mountain": {"name": "高山", "move_cost": 99, "def_bonus": 0.25, "flammable": false},
	"sand":     {"name": "砂地", "move_cost": 3, "def_bonus": -0.05, "flammable": false},
	"settlement":{"name": "据点", "move_cost": 1, "def_bonus": 0.25, "flammable": false},
}

static func generate_terrain(settlements: Array) -> PackedStringArray:
	var total := HexMath.MAP_W * HexMath.MAP_H
	var grid := PackedStringArray()
	grid.resize(total)
	for r in range(HexMath.MAP_H):
		for q in range(HexMath.MAP_W):
			var idx := r * HexMath.MAP_W + q
			grid[idx] = _base_terrain(q, r)

	# 1. Yellow River (黄河) sweeping west -> north -> east -> Bohai sea
	var yellow_pts := [
		Vector2i(8, 22), Vector2i(16, 20), Vector2i(24, 18), Vector2i(30, 17),
		Vector2i(34, 24), Vector2i(35, 27), Vector2i(42, 24), Vector2i(48, 23),
		Vector2i(53, 21), Vector2i(59, 18), Vector2i(66, 17), Vector2i(74, 15),
	]
	_carve_polyline(grid, yellow_pts, "river", 1)

	# 2. Yangtze River (长江) flowing from Shu -> Yongan -> Jiangling -> Wulin -> Jianye -> East Sea
	var yangtze_pts := [
		Vector2i(22, 51), Vector2i(29, 51), Vector2i(36, 46), Vector2i(44, 46),
		Vector2i(47, 46), Vector2i(52, 45), Vector2i(56, 44), Vector2i(59, 44),
		Vector2i(69, 45), Vector2i(74, 40), Vector2i(79, 37), Vector2i(85, 37),
		Vector2i(93, 38),
	]
	_carve_polyline(grid, yangtze_pts, "river", 1)

	# 3. Han River tributary (汉水)
	var han_pts := [
		Vector2i(33, 35), Vector2i(41, 38), Vector2i(49, 40), Vector2i(49, 43), Vector2i(53, 44),
	]
	_carve_polyline(grid, han_pts, "river", 0)

	# 4. East/South sea border (coastal feel)
	for r in range(HexMath.MAP_H):
		for q in range(HexMath.MAP_W):
			var is_east_sea := (q >= 91 and r >= 22) or (q >= 88 and r >= 48)
			var is_bohai := (q >= 69 and q <= 95 and r >= 12 and r <= 23)
			var is_south_sea := (r >= 62 and q >= 58)
			if is_east_sea or is_bohai or is_south_sea:
				grid[r * HexMath.MAP_W + q] = "river"

	# 5. Scenic Mountain Chains (秦岭 / 太行 / 巫山 / 大巴 / 南岭 / 横断)
	_carve_polyline(grid, [Vector2i(18, 32), Vector2i(26, 31), Vector2i(34, 31), Vector2i(40, 30)], "mountain", 0)
	_carve_polyline(grid, [Vector2i(38, 12), Vector2i(40, 17), Vector2i(41, 22)], "mountain", 0)
	_carve_polyline(grid, [Vector2i(20, 42), Vector2i(24, 40), Vector2i(29, 37)], "mountain", 0)
	_carve_polyline(grid, [Vector2i(38, 41), Vector2i(40, 48), Vector2i(42, 54)], "mountain", 0)
	_carve_polyline(grid, [Vector2i(54, 59), Vector2i(62, 60), Vector2i(71, 57)], "mountain", 0)

	# 6. Build historic trunk roads connecting nearby cities
	var city_list: Array = []
	for s in settlements:
		if str(s["kind"]) == "city":
			city_list.append(s)
	for i in range(city_list.size()):
		var a: Dictionary = city_list[i]
		# Connect each city to its 2 nearest neighbors for clean strategic network
		var dists: Array = []
		for j in range(city_list.size()):
			if i == j:
				continue
			var b: Dictionary = city_list[j]
			dists.append({"idx": j, "d": HexMath.distance(int(a["q"]), int(a["r"]), int(b["q"]), int(b["r"]))})
		dists.sort_custom(func(x, y): return x["d"] < y["d"])
		for k in range(mini(2, dists.size())):
			var target: Dictionary = city_list[dists[k]["idx"]]
			if int(dists[k]["d"]) <= 18:
				_carve_road(grid, int(a["q"]), int(a["r"]), int(target["q"]), int(target["r"]))

	# 7. Ensure Shu cliffroads (栈道) around Hanzhong-Chengdu
	_carve_polyline(grid, [Vector2i(26, 39), Vector2i(28, 38), Vector2i(30, 36), Vector2i(32, 35)], "cliffroad", 0)

	# 8. Stamp settlements and ensure every city's plot_coords are buildable land (grass/road/forest)
	for s in settlements:
		var sq := int(s["q"])
		var sr := int(s["r"])
		if str(s["kind"]) == "port":
			grid[sr * HexMath.MAP_W + sq] = "settlement"
			# Ensure adjacent water access
			var nbs := HexMath.neighbors(sq, sr)
			if nbs.size() > 0:
				var nb := nbs[0]
				if grid[nb.y * HexMath.MAP_W + nb.x] != "settlement":
					grid[nb.y * HexMath.MAP_W + nb.x] = "river"
		else:
			grid[sr * HexMath.MAP_W + sq] = "settlement"
		for pc in s.get("plot_coords", []):
			var pq := int(pc[0])
			var pr := int(pc[1])
			if HexMath.in_bounds(pq, pr):
				var cur := grid[pr * HexMath.MAP_W + pq]
				if cur == "mountain" or cur == "river" or cur == "poison" or cur == "swamp":
					grid[pr * HexMath.MAP_W + pq] = "grass"

	return grid

static func _base_terrain(q: int, r: int) -> String:
	var h := _hash(q, r)
	# Outer frontier mountains
	if r <= 2 or r >= 61 or q <= 2:
		if h % 10 < 7:
			return "mountain"
	# Northwest deserts (凉州/西凉)
	if q <= 22 and r <= 24:
		if h % 10 < 4:
			return "sand"
		elif h % 10 < 6:
			return "waste"
	# Southwest jungle & poison springs (南中)
	if q <= 28 and r >= 50:
		if h % 23 == 0:
			return "poison"
		if h % 10 < 4:
			return "forest"
		if h % 10 == 5:
			return "mountain"
	# Jingnan & Jiangdong forests / wetlands
	if r >= 44 and q >= 42:
		if h % 11 == 0:
			return "swamp"
		if h % 10 < 3:
			return "forest"
	# Central plains (中原) mostly grass & occasional woods
	if q >= 38 and q <= 72 and r >= 18 and r <= 40:
		if h % 9 == 0:
			return "forest"
		if h % 19 == 0:
			return "waste"
		return "grass"
	# General hills & woods
	if h % 12 == 0:
		return "mountain"
	if h % 6 == 0:
		return "forest"
	if h % 14 == 0:
		return "waste"
	return "grass"

static func _carve_polyline(grid: PackedStringArray, pts: Array, terrain: String, width: int) -> void:
	for i in range(pts.size() - 1):
		var a: Vector2i = pts[i]
		var b: Vector2i = pts[i + 1]
		var steps := maxi(1, HexMath.distance(a.x, a.y, b.x, b.y) * 2)
		for s in range(steps + 1):
			var t := float(s) / float(steps)
			var q := roundi(lerpf(float(a.x), float(b.x), t))
			var r := roundi(lerpf(float(a.y), float(b.y), t))
			if HexMath.in_bounds(q, r):
				grid[r * HexMath.MAP_W + q] = terrain
				if width > 0:
					for nb in HexMath.neighbors(q, r):
						if grid[nb.y * HexMath.MAP_W + nb.x] != "settlement" and _hash(nb.x, nb.y) % 3 != 0:
							grid[nb.y * HexMath.MAP_W + nb.x] = terrain

static func _carve_road(grid: PackedStringArray, q1: int, r1: int, q2: int, r2: int) -> void:
	var cur := Vector2i(q1, r1)
	var guard := 0
	while cur != Vector2i(q2, r2) and guard < 60:
		guard += 1
		var best := cur
		var best_d := 9999
		for nb in HexMath.neighbors(cur.x, cur.y):
			var d := HexMath.distance(nb.x, nb.y, q2, r2)
			if d < best_d:
				best_d = d
				best = nb
		cur = best
		if not HexMath.in_bounds(cur.x, cur.y):
			break
		var idx := cur.y * HexMath.MAP_W + cur.x
		var cur_t := grid[idx]
		if cur_t == "river":
			grid[idx] = "ford"
		elif cur_t != "settlement":
			grid[idx] = "road"

static func _hash(q: int, r: int) -> int:
	var n := (q * 374761393 + r * 668265263) ^ 0x5bd1e995
	n = ((n >> 13) ^ n) * 1274126177
	return absi((n >> 16) ^ n)

static func get_terrain(grid: PackedStringArray, q: int, r: int) -> String:
	if not HexMath.in_bounds(q, r):
		return "mountain"
	return grid[r * HexMath.MAP_W + q]

static func is_water(grid: PackedStringArray, q: int, r: int) -> bool:
	return get_terrain(grid, q, r) == "river"

static func is_flammable(grid: PackedStringArray, q: int, r: int) -> bool:
	var t := get_terrain(grid, q, r)
	return bool(TERRAIN_INFO.get(t, {}).get("flammable", false))
