class_name CombatEngine
extends RefCounted

## 大地图六角格实战引擎：1主2副出征、六系兵种相克、18种战法、推格/拉近/眩晕/贯射/乱射/霹雳溅射、支援攻击、破城俘虏

const APTITUDE_MULT: Dictionary = {"C": 0.85, "B": 1.00, "A": 1.15, "S": 1.30}
const BRANCH_NAMES: Dictionary = {
	"spear": "枪兵", "halberd": "戟兵", "bow": "弩兵",
	"cavalry": "骑兵", "siege": "兵器", "navy": "水军", "transport": "输送队",
}

# 18 classic RTK11 tactics across 6 branches
const TACTICS: Dictionary = {
	# Spear
	"spear_thrust":  {"name": "突刺",   "branch": "spear",   "min_apt": "C", "spirit": 15, "range": 1, "mult": 1.25, "effect": "push1"},
	"spear_spiral":  {"name": "螺旋突", "branch": "spear",   "min_apt": "A", "spirit": 25, "range": 1, "mult": 1.35, "effect": "stun"},
	"spear_double":  {"name": "二段突", "branch": "spear",   "min_apt": "S", "spirit": 30, "range": 1, "mult": 1.55, "effect": "push2"},
	# Halberd
	"halb_pull":     {"name": "熊手",   "branch": "halberd", "min_apt": "C", "spirit": 15, "range": 1, "mult": 1.20, "effect": "pull1"},
	"halb_sweep":    {"name": "横扫",   "branch": "halberd", "min_apt": "A", "spirit": 25, "range": 1, "mult": 1.30, "effect": "cleave3"},
	"halb_whirl":    {"name": "旋风",   "branch": "halberd", "min_apt": "S", "spirit": 30, "range": 1, "mult": 1.35, "effect": "aoe6"},
	# Bow
	"bow_fire":      {"name": "火矢",   "branch": "bow",     "min_apt": "C", "spirit": 15, "range": 2, "mult": 1.22, "effect": "ignite"},
	"bow_pierce":    {"name": "贯矢",   "branch": "bow",     "min_apt": "A", "spirit": 22, "range": 2, "mult": 1.30, "effect": "pierce2"},
	"bow_volley":    {"name": "乱射",   "branch": "bow",     "min_apt": "S", "spirit": 32, "range": 2, "mult": 1.35, "effect": "volley_aoe"},
	# Cavalry
	"cav_charge":    {"name": "突击",   "branch": "cavalry", "min_apt": "C", "spirit": 15, "range": 1, "mult": 1.28, "effect": "advance"},
	"cav_break":     {"name": "突破",   "branch": "cavalry", "min_apt": "A", "spirit": 25, "range": 1, "mult": 1.40, "effect": "injure"},
	"cav_rush":      {"name": "突进",   "branch": "cavalry", "min_apt": "S", "spirit": 32, "range": 1, "mult": 1.55, "effect": "push1"},
	# Siege
	"siege_ram":     {"name": "破碎",   "branch": "siege",   "min_apt": "C", "spirit": 20, "range": 1, "mult": 1.15, "effect": "dur_heavy"},
	"siege_volley":  {"name": "放射",   "branch": "siege",   "min_apt": "A", "spirit": 25, "range": 2, "mult": 1.30, "effect": "normal"},
	"siege_stone":   {"name": "投石",   "branch": "siege",   "min_apt": "A", "spirit": 30, "range": 3, "mult": 1.45, "effect": "pili_aoe"},
	# Navy
	"navy_fire":     {"name": "水火矢", "branch": "navy",    "min_apt": "C", "spirit": 15, "range": 2, "mult": 1.25, "effect": "ignite"},
	"navy_ram":      {"name": "猛撞",   "branch": "navy",    "min_apt": "A", "spirit": 25, "range": 1, "mult": 1.35, "effect": "push1"},
	"navy_stone":    {"name": "舰投石", "branch": "navy",    "min_apt": "S", "spirit": 30, "range": 3, "mult": 1.48, "effect": "pili_aoe"},
}

static func get_branch_aptitude(unit: Dictionary, state: Dictionary) -> String:
	var branch := str(unit["branch"])
	if branch == "transport":
		return "C"
	var order := {"C": 0, "B": 1, "A": 2, "S": 3}
	var best := "C"
	for off in SkillHooks.get_unit_officers(unit, state):
		var a := str(off.get("aptitudes", {}).get(branch, "C"))
		if int(order.get(a, 0)) > int(order.get(best, 0)):
			best = a
	return best

static func get_available_tactics(unit: Dictionary, state: Dictionary) -> Array:
	var order := {"C": 0, "B": 1, "A": 2, "S": 3}
	var apt := get_branch_aptitude(unit, state)
	var branch := str(unit["branch"])
	var out: Array = []
	for tid in TACTICS.keys():
		var td: Dictionary = TACTICS[tid]
		if str(td["branch"]) == branch and int(order.get(apt, 0)) >= int(order.get(str(td["min_apt"]), 0)):
			out.append({"id": tid, "data": td})
	return out

static func get_counter_mult(atk_branch: String, def_branch: String) -> float:
	if atk_branch == "spear" and def_branch == "cavalry":
		return 1.25
	if atk_branch == "cavalry" and def_branch == "bow":
		return 1.25
	if atk_branch == "bow" and def_branch == "halberd":
		return 1.25
	if atk_branch == "halberd" and def_branch == "spear":
		return 1.25
	return 1.0

static func launch_unit(sid: String, main_oid: String, sub_oids: Array, branch: String, troops: int, food: int, gold: int, state: Dictionary, data: Dictionary) -> Dictionary:
	if not state["settlements"].has(sid) or not state["officers"].has(main_oid):
		return {"ok": false, "msg": "无效的据点或主将。"}
	var s: Dictionary = state["settlements"][sid]
	var fac_id := str(s["owner"])
	if fac_id == "":
		return {"ok": false, "msg": "无主据点无法出征。"}
	var fac: Dictionary = state["factions"][fac_id]
	var cap := GameStateBuilder.get_max_troops(fac_id, state)
	var real_troops := clampi(troops, 500, mini(int(s["troops"]), cap))
	if int(s["troops"]) < 500:
		return {"ok": false, "msg": "城内兵力不足 500。"}
	if int(s["food"]) < food:
		food = int(s["food"])
	if int(s["gold"]) < gold:
		gold = int(s["gold"])
	if int(fac["ap"]) < 10:
		return {"ok": false, "msg": "行动力不足（需 10）。"}

	# Find open spawn hex around settlement
	var spawn := Vector2i(-1, -1)
	for nb in HexMath.neighbors(int(s["q"]), int(s["r"])):
		var t := MapGenerator.get_terrain(state["terrain"], nb.x, nb.y)
		if t == "mountain":
			continue
		if not Pathfinder.is_blocked(nb.x, nb.y, fac_id, state):
			spawn = nb
			break
	if spawn.x < 0:
		return {"ok": false, "msg": "据点周围已无空位可供出征。"}

	# Check equipment consumption (lenient fallback to standard if low)
	var eq: Dictionary = s["equipment"]
	if branch == "spear" and int(eq.get("spear", 0)) >= real_troops:
		eq["spear"] = int(eq["spear"]) - real_troops
	elif branch == "halberd" and int(eq.get("halberd", 0)) >= real_troops:
		eq["halberd"] = int(eq["halberd"]) - real_troops
	elif branch == "bow" and int(eq.get("bow", 0)) >= real_troops:
		eq["bow"] = int(eq["bow"]) - real_troops
	elif branch == "cavalry" and int(eq.get("horse", 0)) >= real_troops:
		eq["horse"] = int(eq["horse"]) - real_troops

	var uid := "unit_%d" % int(state["next_unit_id"])
	state["next_unit_id"] = int(state["next_unit_id"]) + 1
	var clean_subs: Array = []
	for soid in sub_oids:
		var ss := str(soid)
		if ss != "" and ss != main_oid and state["officers"].has(ss) and str(state["officers"][ss].get("in_unit_id", "")) == "":
			clean_subs.append(ss)
			state["officers"][ss]["in_unit_id"] = uid
			if clean_subs.size() >= 2:
				break

	state["officers"][main_oid]["in_unit_id"] = uid
	s["troops"] = int(s["troops"]) - real_troops
	s["food"] = int(s["food"]) - food
	s["gold"] = int(s["gold"]) - gold
	fac["ap"] = int(fac["ap"]) - 10

	state["units"][uid] = {
		"id": uid,
		"faction": fac_id,
		"officer_id": main_oid,
		"sub_officer_ids": clean_subs,
		"branch": branch,
		"q": spawn.x,
		"r": spawn.y,
		"home_settlement_id": sid,
		"troops": real_troops,
		"max_troops": cap,
		"spirit": int(s["spirit"]),
		"food": food,
		"gold": gold,
		"moved": false,
		"acted": false,
		"status": "",
		"status_xuns": 0,
		"cargo": {},
	}
	var mname := str(state["officers"][main_oid]["name"])
	GameStateBuilder.add_log(state, "battle", "%s 率 %s %d 人自 %s 出征！" % [mname, BRANCH_NAMES.get(branch, branch), real_troops, s["name"]])
	return {"ok": true, "msg": "%s 出征成功！" % mname, "unit_id": uid}

static func move_unit(uid: String, to_q: int, to_r: int, state: Dictionary, data: Dictionary) -> Dictionary:
	if not state["units"].has(uid):
		return {"ok": false, "msg": "部队不存在。"}
	var u: Dictionary = state["units"][uid]
	if str(u.get("status", "")) != "":
		return {"ok": false, "msg": "异常状态中无法自由行动。"}
	if bool(u.get("moved", false)):
		return {"ok": false, "msg": "本旬已移动过。"}
	var reach := Pathfinder.compute_reachable(u, state, data)
	var tk := HexMath.key(to_q, to_r)
	if not reach["costs"].has(tk):
		return {"ok": false, "msg": "目标超出可达范围或受阻。"}
	u["q"] = to_q
	u["r"] = to_r
	u["moved"] = true

	# Auto switch to navy on water (and back on land if not dedicated transport)
	var t := MapGenerator.get_terrain(state["terrain"], to_q, to_r)
	if str(u["branch"]) != "transport":
		if t == "river" and str(u["branch"]) != "navy":
			u["land_branch"] = str(u["branch"])
			u["branch"] = "navy"
		elif t != "river" and str(u["branch"]) == "navy" and u.has("land_branch"):
			u["branch"] = str(u["land_branch"])

	# Deliver transport cargo when adjacent to target settlement
	if str(u["branch"]) == "transport" and u.get("cargo", {}).has("target_sid"):
		var tsid := str(u["cargo"]["target_sid"])
		if state["settlements"].has(tsid):
			var dst: Dictionary = state["settlements"][tsid]
			if HexMath.distance(to_q, to_r, int(dst["q"]), int(dst["r"])) <= 1:
				dst["gold"] = int(dst["gold"]) + int(u["cargo"].get("gold", 0))
				dst["food"] = int(dst["food"]) + int(u["cargo"].get("food", 0))
				dst["troops"] = int(dst["troops"]) + int(u["cargo"].get("troops", 0))
				_release_unit(uid, state, tsid)
				GameStateBuilder.add_log(state, "domestic", "输送队顺利抵达 %s 卸下物资！" % dst["name"])
				return {"ok": true, "msg": "输送抵达！", "delivered": true}
	return {"ok": true, "msg": "部队已移动至 (%d,%d)。" % [to_q, to_r]}

static func execute_attack(atk_uid: String, target_q: int, target_r: int, tactic_id: String, state: Dictionary, data: Dictionary) -> Dictionary:
	if not state["units"].has(atk_uid):
		return {"ok": false, "msg": "攻方部队不存在。"}
	var atk: Dictionary = state["units"][atk_uid]
	if str(atk.get("status", "")) != "":
		return {"ok": false, "msg": "处于混乱/伪报中无法攻击。"}
	if bool(atk.get("acted", false)):
		return {"ok": false, "msg": "本旬已行动完毕。"}

	var fac: Dictionary = state["factions"][atk["faction"]]
	var hooks := SkillHooks.get_unit_hooks(atk, state, data)
	var is_tactic := (tactic_id != "" and TACTICS.has(tactic_id))
	var td: Dictionary = TACTICS[tactic_id] if is_tactic else {}

	var max_range := 1
	if is_tactic:
		max_range = int(td["range"])
		if str(atk["branch"]) == "bow" and fac.get("unlocked_techs", []).has("bow_3"):
			max_range += 1
		if str(atk["branch"]) == "siege":
			max_range += int(hooks.get("siege_range_bonus", 0))
		if int(atk["spirit"]) < int(td["spirit"]):
			return {"ok": false, "msg": "气力不足施展战法【%s】（需 %d）。" % [td["name"], int(td["spirit"])]}
	else:
		if str(atk["branch"]) == "bow":
			max_range = 3 if fac.get("unlocked_techs", []).has("bow_3") else 2
		elif str(atk["branch"]) == "cavalry" and fac.get("unlocked_techs", []).has("cavalry_3"):
			max_range = 2
		elif str(atk["branch"]) == "siege":
			max_range = 2 + int(hooks.get("siege_range_bonus", 0))

	var dist := HexMath.distance(int(atk["q"]), int(atk["r"]), target_q, target_r)
	if dist < 1 or dist > max_range:
		return {"ok": false, "msg": "目标超出射程（最大 %d 格）。" % max_range}

	# Identify target (unit or settlement or facility)
	var def_uid := _find_unit_at(target_q, target_r, state)
	var def_sid := _find_settlement_at(target_q, target_r, state)
	var fac_key := HexMath.key(target_q, target_r)

	if def_uid == "" and def_sid == "" and not state["facilities"].has(fac_key):
		return {"ok": false, "msg": "目标位置没有敌军或据点。"}

	if is_tactic:
		atk["spirit"] = maxi(0, int(atk["spirit"]) - int(td["spirit"]))

	atk["acted"] = true
	atk["moved"] = true

	var events: Array = []
	var total_dmg := 0
	var is_crit := false

	if def_uid != "":
		var def: Dictionary = state["units"][def_uid]
		if def["faction"] == atk["faction"]:
			return {"ok": false, "msg": "不可攻击友军。"}
		var atk_res := _calc_and_apply_unit_damage(atk, def, is_tactic, td, state, data)
		total_dmg += int(atk_res["dmg"])
		is_crit = bool(atk_res["crit"])
		events.append(atk_res)

		# jichi: cavalry tactic 65% stun if target not immune_stun
		if is_tactic and str(atk["branch"]) == "cavalry" and int(def["troops"]) > 0 and bool(hooks.get("cavalry_stun", false)):
			var dh_stun := SkillHooks.get_unit_hooks(def, state, data)
			if not bool(dh_stun.get("immune_stun", false)) and GameStateBuilder.rand_float(state) < 0.65:
				def["status"] = "stun"
				def["status_xuns"] = maxi(int(def.get("status_xuns", 0)), 1)
				events.append({"kind": "status", "text": "%s 遭疾驰冲击陷入眩晕！" % _unit_name(def, state)})

		# Apply tactic special effects
		var eff := str(td.get("effect", "normal")) if is_tactic else "normal"
		if eff == "push1" or eff == "push2":
			var steps := 2 if eff == "push2" else 1
			_push_unit(atk, def, steps, state, data, events)
		elif eff == "pull1":
			_pull_unit(atk, def, state, events)
		elif eff == "injure":
			_try_injure_enemy_leader(atk, def, hooks, state, data, events, 0.35 if float(hooks.get("injure_bonus", 0.0)) > 0.0 else 0.20)
		elif eff == "stun":
			if int(def["troops"]) > 0 and not bool(SkillHooks.get_unit_hooks(def, state, data).get("immune_stun", false)):
				def["status"] = "stun"
				def["status_xuns"] = 2 if is_crit else 1
				events.append({"kind": "status", "text": "%s 陷入眩晕！" % _unit_name(def, state)})
		elif eff == "cleave3":
			var d_dir := HexMath.direction_from_to(int(atk["q"]), int(atk["r"]), target_q, target_r)
			for side_d in [posmod(d_dir - 1, 6), posmod(d_dir + 1, 6)]:
				var np := HexMath.neighbor_in_dir(int(atk["q"]), int(atk["r"]), side_d)
				var extra_uid := _find_unit_at(np.x, np.y, state)
				if extra_uid != "" and state["units"][extra_uid]["faction"] != atk["faction"]:
					var r2 := _calc_and_apply_unit_damage(atk, state["units"][extra_uid], true, td, state, data, 0.72)
					total_dmg += int(r2["dmg"])
					events.append(r2)
		elif eff == "aoe6" or (eff == "volley_aoe") or (eff == "pili_aoe" and fac.get("unlocked_techs", []).has("invent_4")):
			var center_q := int(atk["q"]) if eff == "aoe6" else target_q
			var center_r := int(atk["r"]) if eff == "aoe6" else target_r
			for nb in HexMath.neighbors(center_q, center_r):
				var euid := _find_unit_at(nb.x, nb.y, state)
				if euid != "" and state["units"][euid]["faction"] != atk["faction"]:
					var r2 := _calc_and_apply_unit_damage(atk, state["units"][euid], true, td, state, data, 0.70)
					total_dmg += int(r2["dmg"])
					events.append(r2)
		elif eff == "pierce2":
			for lp in HexMath.line_hexes(target_q, target_r, target_q + (target_q - int(atk["q"])), target_r + (target_r - int(atk["r"])), 1):
				var euid := _find_unit_at(lp.x, lp.y, state)
				if euid != "" and state["units"][euid]["faction"] != atk["faction"]:
					var r2 := _calc_and_apply_unit_damage(atk, state["units"][euid], true, td, state, data, 0.75)
					total_dmg += int(r2["dmg"])
					events.append(r2)
		elif eff == "ignite":
			StratagemFireEngine.ignite_hex(target_q, target_r, str(atk["faction"]), state, data)
		elif eff == "advance" and int(def["troops"]) <= 0:
			atk["q"] = target_q
			atk["r"] = target_r

		# Support attacks from adjacent liked/sworn/spouse allies
		_trigger_support_attacks(atk, def, state, data, events)

		var any_crit: bool = is_crit
		var assist_triggered: bool = false
		for ev in events:
			if ev is Dictionary:
				if bool(ev.get("crit", false)):
					any_crit = true
				if str(ev.get("kind", "")) == "assist":
					assist_triggered = true
		var cutin: Dictionary = _build_attack_cutin(atk, is_tactic, td, any_crit, assist_triggered, state, data)

		# Award TP
		var tp_gain := int(round((15.0 if is_tactic else 6.0) * float(hooks.get("tp_mult", 1.0))))
		if int(def["troops"]) <= 0:
			tp_gain += int(round(35.0 * float(hooks.get("tp_mult", 1.0))))
			atk["spirit"] = mini(120, int(atk["spirit"]) + int(hooks.get("kill_spirit", 0)))
			if str(atk["faction"]) == str(state.get("player_faction", "")):
				GameStateBuilder.emit_achievement(state, "first_blood")
		fac["tp"] = int(fac["tp"]) + tp_gain

		var banner := "【会心！】" if any_crit else ""
		var tname := str(td["name"]) if is_tactic else "普攻"
		var msg := "%s%s 施展%s 重创敌军，共造成 %d 伤亡！" % [banner, _unit_name(atk, state), tname, total_dmg]
		GameStateBuilder.add_log(state, "battle", msg)
		return {
			"ok": true,
			"msg": msg,
			"damage": total_dmg,
			"crit": any_crit,
			"assist_triggered": assist_triggered,
			"cutin_headline": str(cutin["headline"]),
			"cutin_quote": str(cutin["quote"]),
			"events": events,
			"tp_gain": tp_gain,
		}

	elif def_sid != "":
		var s: Dictionary = state["settlements"][def_sid]
		if s["owner"] == atk["faction"]:
			return {"ok": false, "msg": "不可攻击己方据点。"}
		var apt := get_branch_aptitude(atk, state)
		var lead := float(SkillHooks.get_unit_stat(atk, "leadership", state, data))
		var might := float(SkillHooks.get_unit_stat(atk, "might", state, data))
		var siege_mult := 1.0 + float(hooks.get("siege_bonus", 0.0))
		if str(atk["branch"]) == "siege":
			siege_mult *= 1.85
		if fac.get("unlocked_techs", []).has("drill_4"):
			siege_mult *= 1.25
		var troop_dmg := int(round(sqrt(float(atk["troops"])) * (lead * 0.14 + might * 0.10) * float(APTITUDE_MULT[apt]) * (float(td.get("mult", 1.0)) if is_tactic else 1.0)))
		var dur_dmg := int(round(float(troop_dmg) * 0.55 * siege_mult))
		if is_tactic and str(td.get("effect", "")) == "dur_heavy":
			dur_dmg = int(round(float(dur_dmg) * 1.9))
		s["troops"] = maxi(0, int(s["troops"]) - troop_dmg)
		s["durability"] = maxi(0, int(s["durability"]) - dur_dmg)
		var captured := false
		if int(s["troops"]) <= 0 or int(s["durability"]) <= 0:
			_capture_settlement(def_sid, str(atk["faction"]), state)
			captured = true
			fac["tp"] = int(fac["tp"]) + 100
			if str(atk["faction"]) == str(state.get("player_faction", "")):
				GameStateBuilder.emit_achievement(state, "first_blood")
		else:
			# Garrison counter-fire
			var counter_dmg := clampi(int(round(sqrt(float(s["troops"])) * 6.0)), 60, 700)
			if s["owner"] != "" and state["factions"].get(s["owner"], {}).get("unlocked_techs", []).has("defense_4"):
				counter_dmg *= 2
			atk["troops"] = maxi(0, int(atk["troops"]) - counter_dmg)
			fac["tp"] = int(fac["tp"]) + 12
			if int(atk["troops"]) <= 0:
				_destroy_unit(atk_uid, state, str(s["owner"]), false)
		var msg := "%s 攻打 %s（守军−%d / 耐久−%d）%s" % [_unit_name(atk, state), s["name"], troop_dmg, dur_dmg, "——【攻克城池！】" if captured else ""]
		GameStateBuilder.add_log(state, "battle", msg)
		var cutin_s: Dictionary = _build_attack_cutin(atk, is_tactic, td, false, false, state, data)
		return {
			"ok": true,
			"msg": msg,
			"damage": troop_dmg,
			"durability_damage": dur_dmg,
			"captured": captured,
			"crit": false,
			"assist_triggered": false,
			"cutin_headline": "攻克城池！" if captured else str(cutin_s["headline"]),
			"cutin_quote": str(cutin_s["quote"]),
		}

	else:
		# Attack field facility (including detonating enemy/own fire orbs!)
		var fac_obj: Dictionary = state["facilities"][fac_key]
		var cutin_f: Dictionary = _build_attack_cutin(atk, is_tactic, td, false, false, state, data)
		if str(fac_obj["kind"]) in ["fire_orb", "fire_seed", "inferno_orb"]:
			var blast := StratagemFireEngine.detonate_fire_orb(target_q, target_r, str(atk["faction"]), state, data)
			return {
				"ok": true,
				"msg": blast["msg"],
				"detonated": true,
				"crit": false,
				"assist_triggered": false,
				"cutin_headline": "连环引爆！" if int(blast.get("chain_count", 0)) >= 2 else "火球引爆！",
				"cutin_quote": str(cutin_f["quote"]),
			}
		fac_obj["hp"] = maxi(0, int(fac_obj["hp"]) - 220)
		if int(fac_obj["hp"]) <= 0:
			state["facilities"].erase(fac_key)
			return {
				"ok": true,
				"msg": "摧毁了敌方野外设施！",
				"crit": false,
				"assist_triggered": false,
				"cutin_headline": "破阵毁垒！",
				"cutin_quote": str(cutin_f["quote"]),
			}
		return {
			"ok": true,
			"msg": "攻击了敌方设施（剩余耐久 %d）。" % int(fac_obj["hp"]),
			"crit": false,
			"assist_triggered": false,
			"cutin_headline": str(cutin_f["headline"]),
			"cutin_quote": str(cutin_f["quote"]),
		}

static func _calc_and_apply_unit_damage(atk: Dictionary, def: Dictionary, is_tactic: bool, td: Dictionary, state: Dictionary, data: Dictionary, extra_scale: float = 1.0) -> Dictionary:
	var ah := SkillHooks.get_unit_hooks(atk, state, data)
	var dh := SkillHooks.get_unit_hooks(def, state, data)
	var a_might := SkillHooks.get_unit_stat(atk, "might", state, data)
	var d_might := SkillHooks.get_unit_stat(def, "might", state, data)
	var a_lead := SkillHooks.get_unit_stat(atk, "leadership", state, data)
	var d_lead := SkillHooks.get_unit_stat(def, "leadership", state, data)
	var apt := float(APTITUDE_MULT[get_branch_aptitude(atk, state)])

	var base := sqrt(float(atk["troops"])) * (float(a_lead) * 0.16 + float(a_might) * 0.14) * apt
	base *= (0.72 + 0.004 * float(atk["spirit"]))
	base *= get_counter_mult(str(atk["branch"]), str(def["branch"]))
	base *= (1.0 + float(ah.get("attack_bonus", 0.0)) + float(ah.get("branch_bonus", {}).get(str(atk["branch"]), 0.0)))
	if str(atk["branch"]) == "navy":
		base *= (1.0 + float(ah.get("navy_attack_bonus", 0.0)))
	if is_tactic:
		base *= float(td.get("mult", 1.25))

	# Tech branch bonuses
	var afac: Dictionary = state["factions"].get(atk["faction"], {})
	var atechs: Array = afac.get("unlocked_techs", [])
	var dfac: Dictionary = state["factions"].get(def["faction"], {})
	var dtechs: Array = dfac.get("unlocked_techs", [])
	if atechs.has(str(atk["branch"]) + "_1"):
		base *= 1.15
	if atechs.has(str(atk["branch"]) + "_4"):
		base *= 1.15

	# Flank surround bonus: +15% per extra adjacent hostile unit (tiebi / immune_flank ignores it)
	var adj_enemies := 0
	for nb in HexMath.neighbors(int(def["q"]), int(def["r"])):
		var nuid := _find_unit_at(nb.x, nb.y, state)
		if nuid != "":
			var nu: Dictionary = state["units"][nuid]
			if nu["faction"] != def["faction"] and not Pathfinder._is_allied(str(nu["faction"]), str(def["faction"]), state):
				adj_enemies += 1
	if adj_enemies > 1 and not bool(dh.get("immune_flank", false)):
		base *= (1.0 + 0.15 * float(adj_enemies - 1))

	# Defense & terrain mitigation
	var terrain := MapGenerator.get_terrain(state["terrain"], int(def["q"]), int(def["r"]))
	var def_bonus := float(MapGenerator.TERRAIN_INFO.get(terrain, {}).get("def_bonus", 0.0))
	var def_factor := clampf(1.0 + (float(d_lead) - 70.0) * 0.004 + def_bonus, 0.72, 1.50)
	base /= def_factor
	base *= float(dh.get("dmg_taken_mult", 1.0)) * float(dh.get("phys_dmg_mult", 1.0))

	# halberd_2 (矢盾: -30% vs bow) & halberd_3 (大盾: -25% vs all physical attacks)
	if str(def["branch"]) == "halberd":
		if str(atk["branch"]) == "bow" and dtechs.has("halberd_2"):
			base *= 0.70
		if dtechs.has("halberd_3"):
			base *= 0.75

	# buqu (low_troops_guard: troops < 3000 -> 55% chance to reduce damage by 60%)
	var guarded := false
	if bool(dh.get("low_troops_guard", false)) and int(def["troops"]) < 3000 and GameStateBuilder.rand_float(state) < 0.55:
		base *= 0.40
		guarded = true

	# spear_3 (奇袭: spear tactic from forest -> no counterattack + boosted crit)
	var atk_terrain := MapGenerator.get_terrain(state["terrain"], int(atk["q"]), int(atk["r"]))
	var spear_ambush: bool = is_tactic and str(atk["branch"]) == "spear" and atk_terrain == "forest" and atechs.has("spear_3")

	# Check crit conditions from 68 unique skills + spear_3
	var crit := false
	if bool(ah.get("all_crit", false)):
		crit = true
	elif bool(ah.get("crit_if_might_higher", false)) and a_might > d_might:
		crit = true
	elif not is_tactic and bool(ah.get("normal_attack_crit", false)):
		crit = true
	elif is_tactic and ah.get("crit_branches", []).has(str(atk["branch"])):
		crit = true
	elif is_tactic and ah.get("crit_branch_might", []).has(str(atk["branch"])) and a_might > d_might:
		crit = true
	elif spear_ambush and GameStateBuilder.rand_float(state) < 0.45:
		crit = true
	if crit:
		base *= 1.38

	var dmg := maxi(60, int(round(base * extra_scale)))
	# Drain spirit & lifesteal
	if int(ah.get("drain_spirit", 0)) > 0:
		def["spirit"] = maxi(0, int(def["spirit"]) - int(ah["drain_spirit"]))
	if float(ah.get("lifesteal_ratio", 0.0)) > 0.0:
		var heal := int(round(float(dmg) * float(ah["lifesteal_ratio"])))
		atk["troops"] = mini(int(atk["max_troops"]), int(atk["troops"]) + heal)

	# spear_2 (兵粮袭击: steal 18% of target's carried food)
	var stolen_food := 0
	if str(atk["branch"]) == "spear" and atechs.has("spear_2") and int(def["food"]) > 0:
		stolen_food = int(round(float(def["food"]) * 0.18))
		if stolen_food > 0:
			def["food"] = maxi(0, int(def["food"]) - stolen_food)
			atk["food"] = int(atk["food"]) + stolen_food

	def["troops"] = maxi(0, int(def["troops"]) - dmg)

	# lianji (double_attack_chance: normal attack 65% chance for extra 60% damage hit)
	var double_attack := false
	var double_dmg := 0
	if not is_tactic and extra_scale >= 0.99 and int(def["troops"]) > 0 and int(atk["troops"]) > 0:
		var da_chance := float(ah.get("double_attack_chance", 0.0))
		if da_chance > 0.0 and GameStateBuilder.rand_float(state) < da_chance:
			double_attack = true
			double_dmg = maxi(30, int(round(float(dmg) * 0.60)))
			def["troops"] = maxi(0, int(def["troops"]) - double_dmg)
			dmg += double_dmg

	var destroyed := int(def["troops"]) <= 0
	var return_fire_dmg := 0
	var d_dist := HexMath.distance(int(atk["q"]), int(atk["r"]), int(def["q"]), int(def["r"]))
	if destroyed:
		_destroy_unit(str(def["id"]), state, str(atk["faction"]), float(ah.get("capture_chance", 0.0)) >= 0.99)
	else:
		if not is_tactic and not spear_ambush and d_dist == 1 and str(def.get("status", "")) == "":
			# Melee counterattack
			var cdmg := clampi(int(round(sqrt(float(def["troops"])) * float(d_lead) * 0.09)), 40, 600)
			atk["troops"] = maxi(0, int(atk["troops"]) - cdmg)
			if int(atk["troops"]) <= 0:
				_destroy_unit(str(atk["id"]), state, str(def["faction"]), false)
		# bow_2 (应射: bow unit attacked by bow from 2-3 hexes while not stunned auto-counter-fires for 45% dmg)
		if extra_scale >= 0.99 and int(atk["troops"]) > 0 and str(def.get("status", "")) == "" \
				and str(def["branch"]) == "bow" and str(atk["branch"]) == "bow" \
				and d_dist >= 2 and d_dist <= 3 and dtechs.has("bow_2"):
			var d_apt := float(APTITUDE_MULT[get_branch_aptitude(def, state)])
			var atk_terrain_def := float(MapGenerator.TERRAIN_INFO.get(atk_terrain, {}).get("def_bonus", 0.0))
			var atk_def_fac := clampf(1.0 + (float(a_lead) - 70.0) * 0.004 + atk_terrain_def, 0.72, 1.50)
			var rf_base := sqrt(float(def["troops"])) * (float(d_lead) * 0.16 + float(d_might) * 0.14) * d_apt
			rf_base *= (0.72 + 0.004 * float(def["spirit"])) * 0.45 / atk_def_fac
			return_fire_dmg = maxi(30, int(round(rf_base)))
			atk["troops"] = maxi(0, int(atk["troops"]) - return_fire_dmg)
			if int(atk["troops"]) <= 0:
				_destroy_unit(str(atk["id"]), state, str(def["faction"]), false)

	return {
		"kind": "hit",
		"target_q": int(def["q"]),
		"target_r": int(def["r"]),
		"dmg": dmg,
		"crit": crit,
		"destroyed": destroyed,
		"guarded": guarded,
		"double_attack": double_attack,
		"double_dmg": double_dmg,
		"stolen_food": stolen_food,
		"return_fire_dmg": return_fire_dmg,
	}

static func _push_unit(atk: Dictionary, def: Dictionary, steps: int, state: Dictionary, data: Dictionary, events: Array) -> void:
	if int(def["troops"]) <= 0:
		return
	var ah := SkillHooks.get_unit_hooks(atk, state, data)
	var d := HexMath.direction_from_to(int(atk["q"]), int(atk["r"]), int(def["q"]), int(def["r"]))
	for _i in range(steps):
		var nxt := HexMath.neighbor_in_dir(int(def["q"]), int(def["r"]), d)
		if not HexMath.in_bounds(nxt.x, nxt.y) or MapGenerator.get_terrain(state["terrain"], nxt.x, nxt.y) == "mountain" or Pathfinder.is_blocked(nxt.x, nxt.y, str(def["faction"]), state, str(def["id"])):
			# Collision bonus damage!
			def["troops"] = maxi(0, int(def["troops"]) - 350)
			events.append({"kind": "collision", "text": "%s 撞障追加受损 350！" % _unit_name(def, state)})
			if int(def["troops"]) > 0 and float(ah.get("injure_bonus", 0.0)) > 0.0:
				_try_injure_enemy_leader(atk, def, ah, state, data, events, 0.35)
			if int(def["troops"]) <= 0:
				_destroy_unit(str(def["id"]), state, str(atk["faction"]), false)
			return
		def["q"] = nxt.x
		def["r"] = nxt.y

static func _try_injure_enemy_leader(_atk: Dictionary, def: Dictionary, _ah: Dictionary, state: Dictionary, data: Dictionary, events: Array, chance: float) -> void:
	if int(def["troops"]) <= 0:
		return
	var dh := SkillHooks.get_unit_hooks(def, state, data)
	if bool(dh.get("prevent_injury", false)):
		return
	if GameStateBuilder.rand_float(state) < chance:
		var def_oid := str(def.get("officer_id", ""))
		if def_oid != "" and state["officers"].has(def_oid):
			var off: Dictionary = state["officers"][def_oid]
			off["injury"] = mini(3, int(off.get("injury", 0)) + 1)
			events.append({"kind": "injury", "text": "%s 主将【%s】负伤（伤势 %d）！" % [_unit_name(def, state), off["name"], int(off["injury"])]})

static func _pull_unit(atk: Dictionary, def: Dictionary, state: Dictionary, events: Array) -> void:
	if int(def["troops"]) <= 0:
		return
	def["spirit"] = maxi(0, int(def["spirit"]) - 8)
	events.append({"kind": "pull", "text": "熊手牵制 %s！" % _unit_name(def, state)})

static func _trigger_support_attacks(atk: Dictionary, def: Dictionary, state: Dictionary, data: Dictionary, events: Array) -> void:
	if int(def["troops"]) <= 0:
		return
	var main_off: Dictionary = state["officers"].get(str(atk["officer_id"]), {})
	for uid in state["units"].keys():
		if uid == atk["id"]:
			continue
		var ally: Dictionary = state["units"][uid]
		if ally["faction"] != atk["faction"] or int(ally["troops"]) <= 0:
			continue
		if HexMath.distance(int(ally["q"]), int(ally["r"]), int(def["q"]), int(def["r"])) != 1:
			continue
		var a_oid := str(ally["officer_id"])
		var is_bond: bool = main_off.get("liked_ids", []).has(a_oid) or str(main_off.get("spouse_id", "")) == a_oid
		if not is_bond and str(main_off.get("sworn_group_id", "")) != "":
			var aoff: Dictionary = state["officers"].get(a_oid, {})
			if str(aoff.get("sworn_group_id", "")) == str(main_off["sworn_group_id"]):
				is_bond = true
		var assist_rate := float(SkillHooks.get_unit_hooks(ally, state, data).get("assist_chance", 0.0))
		if is_bond or assist_rate > 0.2:
			var r := _calc_and_apply_unit_damage(ally, def, false, {}, state, data, 0.35)
			r["kind"] = "assist"
			events.append(r)

static func _capture_settlement(sid: String, new_owner: String, state: Dictionary) -> void:
	var s: Dictionary = state["settlements"][sid]
	var old_owner := str(s["owner"])
	s["owner"] = new_owner
	s["troops"] = maxi(1500, int(s["troops"]))
	s["durability"] = int(round(float(s["max_durability"]) * 0.45))
	s["public_order"] = 60
	# Transfer officers present & unassigned in city as captives (or defect)
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		if str(off["location_id"]) == sid and str(off["faction"]) == old_owner and str(off["in_unit_id"]) == "":
			if GameStateBuilder.rand_float(state) < 0.45:
				off["captured_by"] = new_owner
			else:
				off["location_id"] = _find_fallback_city(old_owner, sid, state)
	GameStateBuilder.add_log(state, "battle", "【攻城大捷】%s 夺取了 %s！" % [str(state["factions"][new_owner]["name"]), s["name"]])

static func _destroy_unit(uid: String, state: Dictionary, captor_faction: String, force_capture: bool) -> void:
	if not state["units"].has(uid):
		return
	var u: Dictionary = state["units"][uid]
	var old_fac := str(u["faction"])
	var all_oids := SkillHooks.get_unit_officers(u, state)
	for off in all_oids:
		off["in_unit_id"] = ""
		var has_horse := str(off.get("treasure_id", "")) in ["chitu", "dilu", "jueying"]
		if not has_horse and (force_capture or (captor_faction != "" and GameStateBuilder.rand_float(state) < 0.30)):
			off["captured_by"] = captor_faction
			off["location_id"] = _find_fallback_city(captor_faction, "", state)
		else:
			off["location_id"] = _find_fallback_city(old_fac, "", state)
	state["units"].erase(uid)

static func _release_unit(uid: String, state: Dictionary, city_id: String) -> void:
	if not state["units"].has(uid):
		return
	var u: Dictionary = state["units"][uid]
	for off in SkillHooks.get_unit_officers(u, state):
		off["in_unit_id"] = ""
		off["location_id"] = city_id
	state["units"].erase(uid)

static func _find_fallback_city(fac_id: String, exclude_sid: String, state: Dictionary) -> String:
	for sid in state["settlements"].keys():
		if sid == exclude_sid:
			continue
		if str(state["settlements"][sid]["owner"]) == fac_id:
			return sid
	return ""

static func _find_unit_at(q: int, r: int, state: Dictionary) -> String:
	for uid in state["units"].keys():
		var u: Dictionary = state["units"][uid]
		if int(u["troops"]) > 0 and int(u["q"]) == q and int(u["r"]) == r:
			return uid
	return ""

static func _find_settlement_at(q: int, r: int, state: Dictionary) -> String:
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if int(s["q"]) == q and int(s["r"]) == r:
			return sid
	return ""

static func _unit_name(u: Dictionary, state: Dictionary) -> String:
	if str(u.get("faction", "")) == "bandit":
		return "山贼"
	var oid := str(u.get("officer_id", ""))
	if oid != "" and state["officers"].has(oid):
		return str(state["officers"][oid]["name"]) + "队"
	return "输送队"

static func dist_adjacent(a: Dictionary, b: Dictionary) -> bool:
	return HexMath.distance(int(a["q"]), int(a["r"]), int(b["q"]), int(b["r"])) == 1

static func set_waypoint(uid: String, q: int, r: int, state: Dictionary) -> Dictionary:
	if not state["units"].has(uid):
		return {"ok": false, "msg": "部队不存在。"}
	if not HexMath.in_bounds(q, r):
		return {"ok": false, "msg": "目标坐标越界。"}
	state["units"][uid]["waypoint"] = {"q": q, "r": r}
	return {"ok": true, "msg": "已设定远途行军目标 (%d,%d)，每旬将自动进军。" % [q, r]}

static func clear_waypoint(uid: String, state: Dictionary) -> void:
	if state["units"].has(uid):
		state["units"][uid].erase("waypoint")

static func preview_attack(atk_uid: String, target_q: int, target_r: int, tactic_id: String, state: Dictionary, data: Dictionary) -> Dictionary:
	if not state["units"].has(atk_uid):
		return {"valid": false}
	var atk: Dictionary = state["units"][atk_uid]
	var is_tactic: bool = (tactic_id != "" and TACTICS.has(tactic_id))
	var td: Dictionary = TACTICS[tactic_id] if is_tactic else {}
	var def_uid: String = _find_unit_at(target_q, target_r, state)
	var def_sid: String = _find_settlement_at(target_q, target_r, state)
	var atk_branch: String = str(atk["branch"])
	var apt: String = get_branch_aptitude(atk, state)
	var ah: Dictionary = SkillHooks.get_unit_hooks(atk, state, data)
	var a_might: int = SkillHooks.get_unit_stat(atk, "might", state, data)
	var a_lead: int = SkillHooks.get_unit_stat(atk, "leadership", state, data)
	var fac: Dictionary = state["factions"].get(str(atk["faction"]), {})
	var atechs: Array = fac.get("unlocked_techs", [])

	if def_uid != "":
		var def: Dictionary = state["units"][def_uid]
		if str(def["faction"]) == str(atk["faction"]):
			return {"valid": false}
		var def_branch: String = str(def["branch"])
		var dh: Dictionary = SkillHooks.get_unit_hooks(def, state, data)
		var d_might: int = SkillHooks.get_unit_stat(def, "might", state, data)
		var d_lead: int = SkillHooks.get_unit_stat(def, "leadership", state, data)
		var counter_mult: float = get_counter_mult(atk_branch, def_branch)
		var base: float = sqrt(float(atk["troops"])) * (float(a_lead) * 0.16 + float(a_might) * 0.14) * float(APTITUDE_MULT[apt])
		base *= (0.72 + 0.004 * float(atk["spirit"])) * counter_mult
		base *= (1.0 + float(ah.get("attack_bonus", 0.0)) + float(ah.get("branch_bonus", {}).get(atk_branch, 0.0)))
		if atk_branch == "navy":
			base *= (1.0 + float(ah.get("navy_attack_bonus", 0.0)))
		if is_tactic:
			base *= float(td.get("mult", 1.25))
		if atechs.has(atk_branch + "_1"):
			base *= 1.15
		if atechs.has(atk_branch + "_4"):
			base *= 1.15
		var terrain: String = MapGenerator.get_terrain(state["terrain"], target_q, target_r)
		var def_bonus: float = float(MapGenerator.TERRAIN_INFO.get(terrain, {}).get("def_bonus", 0.0))
		var def_factor: float = clampf(1.0 + (float(d_lead) - 70.0) * 0.004 + def_bonus, 0.72, 1.50)
		base /= def_factor
		base *= float(dh.get("dmg_taken_mult", 1.0)) * float(dh.get("phys_dmg_mult", 1.0))
		var dfac_techs: Array = state["factions"].get(str(def["faction"]), {}).get("unlocked_techs", [])
		if def_branch == "halberd" and (atk_branch == "bow" or (is_tactic and tactic_id in ["bow_fire", "bow_pierce", "bow_volley"])) and dfac_techs.has("halberd_2"):
			base *= 0.70
		if def_branch == "halberd" and dfac_techs.has("halberd_3"):
			base *= 0.75
		var crit: bool = false
		if bool(ah.get("all_crit", false)): crit = true
		elif bool(ah.get("crit_if_might_higher", false)) and a_might > d_might: crit = true
		elif not is_tactic and bool(ah.get("normal_attack_crit", false)): crit = true
		elif is_tactic and ah.get("crit_branches", []).has(atk_branch): crit = true
		elif is_tactic and ah.get("crit_branch_might", []).has(atk_branch) and a_might > d_might: crit = true
		if crit:
			base *= 1.38
		var est_dmg: int = maxi(60, int(round(base)))
		var est_counter: int = 0
		var forest_qixi: bool = (is_tactic and atk_branch == "spear" and atechs.has("spear_3") and MapGenerator.get_terrain(state["terrain"], int(atk["q"]), int(atk["r"])) == "forest")
		if not is_tactic and dist_adjacent(atk, def) and str(def.get("status", "")) == "" and not forest_qixi:
			est_counter = clampi(int(round(sqrt(float(def["troops"])) * float(d_lead) * 0.09)), 40, 600)
		elif not is_tactic and def_branch == "bow" and dfac_techs.has("bow_2") and str(def.get("status", "")) == "":
			est_counter = clampi(int(round(sqrt(float(def["troops"])) * float(d_lead) * 0.05)), 25, 320)
		var eff_note := ""
		if is_tactic:
			match str(td.get("effect", "")):
				"push1": eff_note = "击退1格·撞障增伤"
				"push2": eff_note = "击退2格·撞障增伤"
				"stun": eff_note = "高概率眩晕1~2旬"
				"pull1": eff_note = "拉近削气"
				"cleave3": eff_note = "前方3格横扫"
				"aoe6": eff_note = "周围6格旋风"
				"ignite": eff_note = "远程点火"
				"pierce2": eff_note = "直线贯穿2格"
				"volley_aoe": eff_note = "范围7格乱射"
				"advance": eff_note = "破敌进占"
				"injure": eff_note = "突破伤将"
				"pili_aoe": eff_note = "攻城投石(霹雳溅射)" if atechs.has("invent_4") else "远距攻城"
		var counter_lbl := ""
		if counter_mult > 1.01:
			counter_lbl = "%s克%s ×%.2f" % [str(BRANCH_NAMES.get(atk_branch, "")), str(BRANCH_NAMES.get(def_branch, "")), counter_mult]
		return {
			"valid": true, "target_kind": "unit",
			"attacker_name": _unit_name(atk, state), "defender_name": _unit_name(def, state),
			"tactic_name": str(td.get("name", "普通攻击")) if is_tactic else "普通攻击",
			"aptitude": apt, "est_damage": est_dmg, "est_counter": est_counter, "est_dur_damage": 0,
			"crit": crit, "counter_label": counter_lbl, "effect_note": eff_note,
		}
	elif def_sid != "":
		var s: Dictionary = state["settlements"][def_sid]
		if str(s["owner"]) == str(atk["faction"]):
			return {"valid": false}
		var siege_mult: float = 1.0 + float(ah.get("siege_bonus", 0.0))
		if atk_branch == "siege": siege_mult *= 1.85
		if atechs.has("drill_4"): siege_mult *= 1.25
		var troop_dmg: int = int(round(sqrt(float(atk["troops"])) * (float(a_lead) * 0.14 + float(a_might) * 0.10) * float(APTITUDE_MULT[apt]) * (float(td.get("mult", 1.0)) if is_tactic else 1.0)))
		var dur_dmg: int = int(round(float(troop_dmg) * 0.55 * siege_mult))
		if is_tactic and str(td.get("effect", "")) == "dur_heavy":
			dur_dmg = int(round(float(dur_dmg) * 1.9))
		var c_dmg: int = clampi(int(round(sqrt(float(s["troops"])) * 6.0)), 60, 700)
		return {
			"valid": true, "target_kind": "settlement",
			"attacker_name": _unit_name(atk, state), "defender_name": str(s["name"]),
			"tactic_name": str(td.get("name", "攻城")) if is_tactic else "攻城普攻",
			"aptitude": apt, "est_damage": troop_dmg, "est_counter": c_dmg, "est_dur_damage": dur_dmg,
			"crit": false, "counter_label": "攻城器械 ×1.85" if atk_branch == "siege" else "", "effect_note": "摧毁城防或守军即可夺城",
		}
	return {"valid": false}

const HERO_CUTIN_QUOTES: Dictionary = {
	"关羽": "青龙偃月所向，鼠辈焉敢当锋！",
	"张飞": "燕人张翼德在此，谁敢与我决一死战！",
	"吕布": "大丈夫生居天地间，岂能郁郁久居人下！",
	"赵云": "吾乃常山赵子龙，进退由我！",
	"诸葛亮": "运筹帷幄之中，决胜千里之外。",
	"周瑜": "谈笑间，樯橹灰飞烟灭！",
	"曹操": "宁教我负天下人，休教天下人负我！",
	"刘备": "惟贤惟德，能服于人，全军随我进击！",
}

static func _build_attack_cutin(atk: Dictionary, is_tactic: bool, td: Dictionary, any_crit: bool, assist_triggered: bool, state: Dictionary, data: Dictionary) -> Dictionary:
	var oid: String = str(atk.get("officer_id", ""))
	var main_off: Dictionary = state["officers"].get(oid, {}) if oid != "" else {}
	var mname: String = str(main_off.get("name", ""))
	var skill_id: String = str(main_off.get("skill_id", ""))
	var skills_by_id: Dictionary = data.get("skills_by_id", {})
	var skill_name: String = str(skills_by_id.get(skill_id, {}).get("name", "")) if skill_id != "" else ""
	var branch: String = str(atk.get("branch", "spear"))

	var headline: String = ""
	if any_crit:
		if is_tactic:
			headline = "%s · 会心！" % str(td.get("name", "战法"))
		elif skill_id == "huoshen":
			headline = "火神暴击！"
		elif skill_name != "":
			headline = "%s · 会心！" % skill_name
		else:
			headline = "会心一击！"
	elif assist_triggered:
		headline = "义兄弟支援！"
	elif is_tactic:
		headline = "%s！" % str(td.get("name", "战法"))

	var quote: String = ""
	if HERO_CUTIN_QUOTES.has(mname):
		quote = str(HERO_CUTIN_QUOTES[mname])
	elif skill_name != "":
		quote = "【%s】发动！三军听令，一举破阵！" % skill_name
	else:
		match branch:
			"spear": quote = "长枪如林，随我冲阵！"
			"halberd": quote = "铁戟横扫，寸步不让！"
			"bow": quote = "万箭齐发，蔽日穿云！"
			"cavalry": quote = "铁骑奔雷，踏破敌阵！"
			"siege": quote = "巨石轰鸣，破城就在今朝！"
			"navy": quote = "舟师顺流，纵横江表！"
			_: quote = "三军用命，一举克敌！"
	return {"headline": headline, "quote": quote}

static func enter_city(uid: String, sid: String, state: Dictionary) -> Dictionary:
	if not state["units"].has(uid):
		return {"ok": false, "msg": "部队不存在。"}
	if not state["settlements"].has(sid):
		return {"ok": false, "msg": "据点不存在。"}
	var u: Dictionary = state["units"][uid]
	var s: Dictionary = state["settlements"][sid]
	if str(s["owner"]) != str(u["faction"]):
		return {"ok": false, "msg": "仅可归入同势力据点。"}
	if HexMath.distance(int(u["q"]), int(u["r"]), int(s["q"]), int(s["r"])) > 1:
		return {"ok": false, "msg": "须紧邻据点方可入城。"}
	var uname: String = _unit_name(u, state)
	var ret_troops: int = maxi(0, int(u.get("troops", 0)))
	var ret_food: int = maxi(0, int(u.get("food", 0)))
	var ret_gold: int = maxi(0, int(u.get("gold", 0)))
	s["troops"] = int(s["troops"]) + ret_troops
	s["food"] = int(s["food"]) + ret_food
	s["gold"] = int(s["gold"]) + ret_gold
	_release_unit(uid, state, sid)
	var msg: String = "%s 归入 %s（归还兵 %d / 粮 %d / 金 %d）。" % [uname, str(s["name"]), ret_troops, ret_food, ret_gold]
	GameStateBuilder.add_log(state, "domestic", msg)
	return {"ok": true, "msg": msg}

static func resupply_unit(uid: String, sid: String, state: Dictionary) -> Dictionary:
	if not state["units"].has(uid):
		return {"ok": false, "food_added": 0, "spirit_added": 0, "msg": "部队不存在。"}
	var u: Dictionary = state["units"][uid]
	if bool(u.get("acted", false)):
		return {"ok": false, "food_added": 0, "spirit_added": 0, "msg": "本旬已行动完毕，无法补给。"}
	if not state["settlements"].has(sid):
		return {"ok": false, "food_added": 0, "spirit_added": 0, "msg": "据点不存在。"}
	var s: Dictionary = state["settlements"][sid]
	if str(s["owner"]) != str(u["faction"]):
		return {"ok": false, "food_added": 0, "spirit_added": 0, "msg": "仅可从同势力据点补给。"}
	if HexMath.distance(int(u["q"]), int(u["r"]), int(s["q"]), int(s["r"])) > 1:
		return {"ok": false, "food_added": 0, "spirit_added": 0, "msg": "须紧邻据点方可补给。"}
	var cur_food: int = int(u.get("food", 0))
	var target_food: int = mini(int(u["troops"]) * 2, cur_food + int(s["food"]))
	var food_added: int = maxi(0, target_food - cur_food)
	u["food"] = cur_food + food_added
	s["food"] = maxi(0, int(s["food"]) - food_added)

	var fac: Dictionary = state["factions"].get(str(u["faction"]), {})
	var max_spirit: int = 120 if fac.get("unlocked_techs", []).has("drill_1") else 100
	var prev_spirit: int = int(u.get("spirit", 0))
	var new_spirit: int = mini(max_spirit, prev_spirit + 15) if prev_spirit < max_spirit else prev_spirit
	var spirit_added: int = maxi(0, new_spirit - prev_spirit)
	u["spirit"] = new_spirit
	u["acted"] = true

	var msg: String = "%s 自 %s 补给完毕（粮草+%d，气力+%d）。" % [_unit_name(u, state), str(s["name"]), food_added, spirit_added]
	GameStateBuilder.add_log(state, "domestic", msg)
	return {"ok": true, "food_added": food_added, "spirit_added": spirit_added, "msg": msg}

static func destroy_facility(uid: String, q: int, r: int, state: Dictionary, _data: Dictionary) -> Dictionary:
	if not state["units"].has(uid):
		return {"ok": false, "destroyed": false, "dmg": 0, "msg": "部队不存在。"}
	var u: Dictionary = state["units"][uid]
	if bool(u.get("acted", false)):
		return {"ok": false, "destroyed": false, "dmg": 0, "msg": "本旬已行动完毕。"}
	var fk: String = HexMath.key(q, r)
	if not state["facilities"].has(fk):
		return {"ok": false, "destroyed": false, "dmg": 0, "msg": "目标位置没有野外设施。"}
	var branch: String = str(u.get("branch", ""))
	var max_range: int = 2 if branch in ["bow", "siege"] else 1
	var dist: int = HexMath.distance(int(u["q"]), int(u["r"]), q, r)
	if dist > max_range:
		return {"ok": false, "destroyed": false, "dmg": 0, "msg": "目标超出破坏距离（最大 %d 格）。" % max_range}

	var dmg: int = maxi(160, int(round(sqrt(float(u["troops"])) * 4.5)))
	if branch == "siege":
		dmg = int(round(float(dmg) * 1.6))

	var fac_obj: Dictionary = state["facilities"][fk]
	var fname: String = str(FacilityEngine.FACILITIES.get(str(fac_obj.get("kind", "")), {}).get("name", "设施"))
	var new_hp: int = maxi(0, int(fac_obj.get("hp", 0)) - dmg)
	fac_obj["hp"] = new_hp
	u["acted"] = true
	u["moved"] = true

	var destroyed: bool = (new_hp <= 0)
	var msg: String = ""
	if destroyed:
		state["facilities"].erase(fk)
		if state["factions"].has(str(u["faction"])):
			var fac: Dictionary = state["factions"][str(u["faction"])]
			fac["tp"] = int(fac["tp"]) + 15
		msg = "%s 摧毁【%s】（造成 %d 伤害，技巧P+15）！" % [_unit_name(u, state), fname, dmg]
	else:
		msg = "%s 破坏【%s】（造成 %d 伤害，剩余耐久 %d）。" % [_unit_name(u, state), fname, dmg, new_hp]
	GameStateBuilder.add_log(state, "battle", msg)
	return {"ok": true, "destroyed": destroyed, "dmg": dmg, "msg": msg}
