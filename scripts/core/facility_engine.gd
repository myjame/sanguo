class_name FacilityEngine
extends RefCounted

## 野外军事设施修建与每旬自动结算（阵/砦/箭楼/连弩楼/军乐台/太鼓台/土垒/石兵八阵/火球/业火种）

const FACILITIES: Dictionary = {
	"camp":          {"name": "阵",       "short": "阵", "cost": 200, "hp": 400, "range": 2, "desc": "2格内友军减伤15%且省气"},
	"arrow_tower":   {"name": "箭楼",     "short": "箭", "cost": 300, "hp": 400, "range": 2, "desc": "每旬自动齐射2格内敌军"},
	"drum_band":     {"name": "军乐台",   "short": "乐", "cost": 400, "hp": 350, "range": 2, "desc": "每旬为2格内友军回复+15气力"},
	"war_drum":      {"name": "太鼓台",   "short": "鼓", "cost": 350, "hp": 350, "range": 1, "desc": "相邻友军攻击提升且易触发单挑"},
	"earthwork":     {"name": "土垒",     "short": "垒", "cost": 150, "hp": 500, "range": 0, "desc": "彻底阻断通行，改变敌军进军路线"},
	"stone_maze":    {"name": "石兵八阵", "short": "阵", "cost": 500, "hp": 550, "range": 1, "desc": "令相邻敌军高概率陷入眩晕"},
	"fire_orb":      {"name": "火球",     "short": "火", "cost": 150, "hp": 100, "range": 1, "desc": "攻击或火计引爆，灼烧周围1格"},
	"fire_seed":     {"name": "火焰种",   "short": "焰", "cost": 200, "hp": 100, "range": 1, "desc": "连锁引爆相邻火球形成火海"},
	"inferno_orb":   {"name": "业火球",   "short": "业", "cost": 350, "hp": 120, "range": 2, "desc": "【爆药】2格大范围毁灭级连环爆破"},
}

static func build_facility(uid: String, kind: String, target_q: int, target_r: int, state: Dictionary) -> Dictionary:
	if not state["units"].has(uid) or not FACILITIES.has(kind):
		return {"ok": false, "msg": "无效的部队或设施。"}
	var u: Dictionary = state["units"][uid]
	if bool(u.get("acted", false)):
		return {"ok": false, "msg": "本旬已行动。"}
	if HexMath.distance(int(u["q"]), int(u["r"]), target_q, target_r) != 1:
		return {"ok": false, "msg": "仅可在相邻空地修建野外设施。"}
	var k := HexMath.key(target_q, target_r)
	if state["facilities"].has(k) or CombatEngine._find_unit_at(target_q, target_r, state) != "" or CombatEngine._find_settlement_at(target_q, target_r, state) != "":
		return {"ok": false, "msg": "目标地块已被占用。"}
	var fac: Dictionary = state["factions"][u["faction"]]
	if kind == "stone_maze" and not fac.get("unlocked_techs", []).has("invent_2"):
		return {"ok": false, "msg": "需先研发发明技巧【石造建筑】。"}
	if kind == "inferno_orb" and not fac.get("unlocked_techs", []).has("fire_2"):
		return {"ok": false, "msg": "需先研发火攻技巧【爆药炼成】。"}
	var fd: Dictionary = FACILITIES[kind]
	var cost := int(fd["cost"])
	if int(u["gold"]) < cost:
		return {"ok": false, "msg": "随军资金不足（需 %d）。" % cost}
	u["gold"] = int(u["gold"]) - cost
	u["acted"] = true
	u["moved"] = true
	var hp := int(fd["hp"])
	if fac.get("unlocked_techs", []).has("defense_1"):
		hp = int(round(float(hp) * 1.4))
	state["facilities"][k] = {
		"kind": kind,
		"owner": str(u["faction"]),
		"q": target_q,
		"r": target_r,
		"hp": hp,
		"max_hp": hp,
	}
	GameStateBuilder.add_log(state, "battle", "%s 在 (%d,%d) 修筑【%s】！" % [CombatEngine._unit_name(u, state), target_q, target_r, fd["name"]])
	return {"ok": true, "msg": "已修筑【%s】！" % fd["name"]}

static func process_facilities_xun(state: Dictionary, data: Dictionary) -> void:
	for k in state["facilities"].keys():
		var f: Dictionary = state["facilities"][k]
		var kind := str(f["kind"])
		var owner := str(f["owner"])
		var fq := int(f["q"])
		var fr := int(f["r"])
		var has_def2: bool = state["factions"].has(owner) and state["factions"][owner].get("unlocked_techs", []).has("defense_2")
		if kind == "arrow_tower":
			var rng := 3 if has_def2 else 2
			var dmg := 480 if has_def2 else 320
			for uid in state["units"].keys():
				var u: Dictionary = state["units"][uid]
				if u["faction"] != owner and int(u["troops"]) > 0 and HexMath.distance(fq, fr, int(u["q"]), int(u["r"])) <= rng:
					u["troops"] = maxi(0, int(u["troops"]) - dmg)
					if int(u["troops"]) <= 0:
						CombatEngine._destroy_unit(uid, state, owner, false)
					break
		elif kind == "drum_band":
			for uid in state["units"].keys():
				var u: Dictionary = state["units"][uid]
				if u["faction"] == owner and int(u["troops"]) > 0 and HexMath.distance(fq, fr, int(u["q"]), int(u["r"])) <= 2:
					var cap := 120 if state["factions"][owner].get("unlocked_techs", []).has("drill_1") else 100
					var bonus := int(SkillHooks.get_unit_hooks(u, state, data).get("drum_bonus", 0))
					u["spirit"] = mini(cap, int(u["spirit"]) + 15 + bonus)
		elif kind == "stone_maze":
			for uid in state["units"].keys():
				var u: Dictionary = state["units"][uid]
				if u["faction"] != owner and int(u["troops"]) > 0 and HexMath.distance(fq, fr, int(u["q"]), int(u["r"])) == 1:
					var uh := SkillHooks.get_unit_hooks(u, state, data)
					if not bool(uh.get("immune_stun", false)) and GameStateBuilder.rand_float(state) < 0.55:
						u["status"] = "stun"
						u["status_xuns"] = 1
