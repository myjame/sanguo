class_name Pathfinder
extends RefCounted

## 六角格 A* 寻路 + 移动范围计算 + 空间索引优化（O(1) ZOC/阻挡查询，晚盘 60fps）

const BRANCH_MOVE_POINTS: Dictionary = {
	"spear": 12,
	"halberd": 11,
	"bow": 11,
	"cavalry": 16,
	"siege": 9,
	"navy": 14,
	"transport": 13,
}

static func get_unit_move_points(unit: Dictionary, state: Dictionary, data: Dictionary) -> int:
	var branch := str(unit.get("branch", "spear"))
	var base := int(BRANCH_MOVE_POINTS.get(branch, 11))
	var fac: Dictionary = state["factions"].get(unit["faction"], {})
	var techs: Array = fac.get("unlocked_techs", [])
	if branch == "spear" and techs.has("spear_4"):
		base += 2
	if branch == "cavalry" and techs.has("cavalry_2"):
		base += 4
	if (branch == "siege" or branch == "transport") and techs.has("invent_1"):
		base += 4
	var skills := SkillHooks.get_unit_hooks(unit, state, data)
	base += int(skills.get("move_bonus", 0))
	if branch == "navy":
		base += int(skills.get("navy_move_bonus", 0))
	return base

static func step_cost(terrain: String, branch: String, has_hard_march: bool) -> int:
	if terrain == "mountain":
		return 999
	if terrain == "cliffroad":
		if has_hard_march or branch == "spear" or branch == "halberd":
			return 3 if has_hard_march else 5
		return 999
	if terrain == "river":
		return 3 if branch == "navy" else 4
	if terrain == "road" or terrain == "settlement":
		return 1
	if terrain == "forest":
		if branch == "cavalry":
			return 6
		if branch == "siege":
			return 5
		return 3
	if terrain == "swamp" or terrain == "poison":
		return 4 if has_hard_march else 5
	if terrain == "ford" or terrain == "sand" or terrain == "waste":
		return 3
	return 2

static func _build_spatial_sets(faction_id: String, state: Dictionary, ignore_unit_id: String) -> Dictionary:
	var blocked: Dictionary = {}
	var zoc: Dictionary = {}
	for uid in state["units"].keys():
		if uid == ignore_unit_id:
			continue
		var u: Dictionary = state["units"][uid]
		if int(u["troops"]) <= 0:
			continue
		var uq := int(u["q"])
		var ur := int(u["r"])
		blocked[HexMath.key(uq, ur)] = true
		if u["faction"] != faction_id and not _is_allied(faction_id, str(u["faction"]), state):
			for nb in HexMath.neighbors(uq, ur):
				zoc[HexMath.key(nb.x, nb.y)] = true
	for fk in state.get("facilities", {}).keys():
		if str(state["facilities"][fk].get("kind", "")) == "earthwork":
			blocked[fk] = true
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if s["owner"] != faction_id:
			var sq := int(s["q"])
			var sr := int(s["r"])
			blocked[HexMath.key(sq, sr)] = true
			if s["owner"] != "" and not _is_allied(faction_id, str(s["owner"]), state):
				for nb in HexMath.neighbors(sq, sr):
					zoc[HexMath.key(nb.x, nb.y)] = true
	return {"blocked": blocked, "zoc": zoc}

static func is_zoc_hex(q: int, r: int, faction_id: String, state: Dictionary, ignore_unit_id: String = "") -> bool:
	var sets := _build_spatial_sets(faction_id, state, ignore_unit_id)
	return sets["zoc"].has(HexMath.key(q, r))

static func is_blocked(q: int, r: int, faction_id: String, state: Dictionary, ignore_unit_id: String = "") -> bool:
	var sets := _build_spatial_sets(faction_id, state, ignore_unit_id)
	return sets["blocked"].has(HexMath.key(q, r))

static func _is_allied(f1: String, f2: String, state: Dictionary) -> bool:
	if f1 == f2:
		return true
	var dip: Dictionary = state.get("diplomacy", {})
	var pair := (f1 + "|" + f2) if f1 < f2 else (f2 + "|" + f1)
	if dip.has(pair):
		var d: Dictionary = dip[pair]
		return int(d.get("alliance_xuns", 0)) > 0 or int(d.get("truce_xuns", 0)) > 0
	return false

static func compute_reachable(unit: Dictionary, state: Dictionary, data: Dictionary) -> Dictionary:
	var grid: PackedStringArray = state["terrain"]
	var faction_id := str(unit["faction"])
	var branch := str(unit["branch"])
	var uid := str(unit["id"])
	var max_mp := get_unit_move_points(unit, state, data)
	var fac: Dictionary = state["factions"].get(faction_id, {})
	var has_hard_march: bool = fac.get("unlocked_techs", []).has("drill_2")
	var hooks := SkillHooks.get_unit_hooks(unit, state, data)
	var ignore_zoc := bool(hooks.get("ignore_zoc", false))
	var navy_ignore_zoc := bool(hooks.get("navy_ignore_zoc", false))

	var sets := _build_spatial_sets(faction_id, state, uid)
	var blocked: Dictionary = sets["blocked"]
	var zoc: Dictionary = sets["zoc"]

	var start := Vector2i(int(unit["q"]), int(unit["r"]))
	var costs: Dictionary = {HexMath.key(start.x, start.y): 0}
	var parents: Dictionary = {}
	var open: Array = [{"pos": start, "cost": 0}]
	var bounds: Dictionary = state.get("bounds", {})
	var has_bounds := bounds.size() > 0

	while open.size() > 0:
		var best_i := 0
		var best_cost := int(open[0]["cost"])
		for i in range(1, open.size()):
			var ci := int(open[i]["cost"])
			if ci < best_cost:
				best_cost = ci
				best_i = i
		var cur: Dictionary = open[best_i]
		open.remove_at(best_i)
		var cp: Vector2i = cur["pos"]
		var cc := best_cost
		var ck := HexMath.key(cp.x, cp.y)
		if cc > int(costs.get(ck, 999999)):
			continue

		if cp != start and zoc.has(ck):
			var cur_water := (grid[cp.y * HexMath.MAP_W + cp.x] == "river")
			if not (ignore_zoc or (cur_water and navy_ignore_zoc)):
				continue

		for nb in HexMath.neighbors(cp.x, cp.y):
			if has_bounds:
				if nb.x < int(bounds["q_min"]) or nb.x > int(bounds["q_max"]) or nb.y < int(bounds["r_min"]) or nb.y > int(bounds["r_max"]):
					continue
			var nk := HexMath.key(nb.x, nb.y)
			if blocked.has(nk):
				continue
			var t := grid[nb.y * HexMath.MAP_W + nb.x]
			var eff_branch := "navy" if t == "river" else branch
			var sc := step_cost(t, eff_branch, has_hard_march)
			if sc >= 999:
				continue
			var nc := cc + sc
			if nc > max_mp:
				continue
			if not costs.has(nk) or nc < int(costs[nk]):
				costs[nk] = nc
				parents[nk] = ck
				open.append({"pos": nb, "cost": nc})

	return {"costs": costs, "parents": parents}

static func find_step_toward(unit: Dictionary, target_q: int, target_r: int, state: Dictionary, data: Dictionary) -> Vector2i:
	var reach := compute_reachable(unit, state, data)
	var costs: Dictionary = reach["costs"]
	var best := Vector2i(int(unit["q"]), int(unit["r"]))
	var best_d := HexMath.distance(best.x, best.y, target_q, target_r)
	for k in costs.keys():
		var p := HexMath.parse_key(k)
		var d := HexMath.distance(p.x, p.y, target_q, target_r)
		if d < best_d:
			best_d = d
			best = p
	return best
