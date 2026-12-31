class_name AIController
extends RefCounted

## 三档难度（easy/standard/super）大地图战略/城政/战棋 AI 与军团 AI

static func run_all_factions(state: Dictionary, data: Dictionary) -> void:
	var pf := str(state["player_faction"])
	var diff := str(state.get("difficulty", "standard"))

	# 1. Run enemy AI factions
	for fid in state["factions"].keys():
		if fid == pf:
			continue
		if not bool(state["factions"][fid].get("active", false)):
			continue
		_run_faction(fid, diff, state, data, 1)

	# 2. Run player's delegated corps (corps_id 2..4)
	for ck in state.get("corps", {}).keys():
		var corps: Dictionary = state["corps"][ck]
		if str(corps["faction"]) == pf:
			_run_faction(pf, "standard", state, data, int(corps["id"]))

	# 3. Run bandit units
	var bandit_uids: Array[String] = []
	for uid in state["units"].keys():
		if str(state["units"][uid].get("faction", "")) == "bandit":
			bandit_uids.append(uid)
	for buid in bandit_uids:
		if not state["units"].has(buid):
			continue
		var bu: Dictionary = state["units"][buid]
		if bool(bu.get("acted", false)) or str(bu.get("status", "")) != "":
			continue
		_ai_step_unit(bu, state, data)

static func _run_faction(fid: String, diff: String, state: Dictionary, data: Dictionary, only_corps: int) -> void:
	var is_player_corps := (fid == str(state["player_faction"]) and only_corps >= 2)
	var corps_info: Dictionary = state.get("corps", {}).get(str(only_corps), {}) if is_player_corps else {}
	var corps_policy := str(corps_info.get("policy", "attack")) if is_player_corps else "attack"
	var corps_target_sid := str(corps_info.get("target_sid", "")) if is_player_corps else ""

	# A. Domestic: build / merge plots, patrol, recruit, launch attack/supply waves
	var cities: Array = []
	var corps_city_ids: Dictionary = {}
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if s["owner"] == fid and s["kind"] == "city":
			if is_player_corps and int(s.get("corps_id", 1)) != only_corps:
				continue
			cities.append(s)
			corps_city_ids[sid] = true

	var actions_cap := 1 if diff == "easy" else (2 if diff == "standard" else 3)
	for s in cities:
		var sid := str(s["id"])
		# Patrol if low order
		if int(s["public_order"]) < 70 and int(s["gold"]) >= 120:
			s["gold"] = int(s["gold"]) - 100
			s["public_order"] = mini(100, int(s["public_order"]) + 12)
		# Build or absorb-merge plot (PK behavior!)
		if int(s["gold"]) >= 450 and GameStateBuilder.rand_float(state) < 0.65:
			_ai_build_or_merge(sid, state, data)
		# Recruit troops if below threshold
		var troop_goal := 14000 if diff != "super" else 20000
		if int(s["troops"]) < troop_goal and int(s["gold"]) >= 350 and int(s["food"]) >= 3000:
			s["gold"] = int(s["gold"]) - 300
			s["troops"] = int(s["troops"]) + (1200 if diff == "super" else 900)
			s["public_order"] = maxi(40, int(s["public_order"]) - 5)

		# Corps policy: "supply" dispatches transport convoys to Corps 1 frontline city
		if is_player_corps and corps_policy == "supply":
			if _count_transports(fid, state) < 3 and (int(s["food"]) >= 10000 or int(s["gold"]) >= 1200 or int(s["troops"]) >= 10000):
				var front_sid := _find_corps1_frontline_city(fid, state)
				if front_sid != "" and front_sid != sid:
					var sg := mini(600, maxi(0, int(s["gold"]) - 600))
					var sf := mini(4000, maxi(0, int(s["food"]) - 5000))
					var st := mini(2000, maxi(0, int(s["troops"]) - 6000))
					if sg > 0 or sf > 0 or st >= 500:
						DomesticEngine.dispatch_transport(sid, front_sid, sg, sf, maxi(500, st), state)
			continue

		# Corps policy: "develop" stays defensive & focuses on interior growth
		if is_player_corps and corps_policy == "develop":
			continue

		# Launch attack wave if strong enough & enemy nearby
		var fac_unit_count := _count_units(fid, state)
		if fac_unit_count < (2 + cities.size()) and int(s["troops"]) >= 11000 and int(s["food"]) >= 8000 and actions_cap > 0:
			var target_sid := corps_target_sid
			if target_sid == "" or not state["settlements"].has(target_sid) or str(state["settlements"][target_sid]["owner"]) == fid:
				target_sid = _find_nearest_enemy_settlement(int(s["q"]), int(s["r"]), fid, state)
			if target_sid != "":
				var idle_oid := DomesticEngine._pick_idle_officer(sid, state)
				if idle_oid != "":
					var br: String = ["spear", "halberd", "bow", "cavalry"][GameStateBuilder.next_rand(state) % 4]
					var send_tr := mini(int(s["troops"]) - 5000, GameStateBuilder.get_max_troops(fid, state))
					if send_tr >= 3000:
						CombatEngine.launch_unit(sid, idle_oid, [], br, send_tr, send_tr * 2, 200, state, data)
						actions_cap -= 1

	# B. Tech research for non-corps AI
	if not is_player_corps and state["factions"][fid].get("active_tech", {}).is_empty():
		for t in data["techs"]:
			var tid := str(t["id"])
			var prereq := str(t.get("prerequisite_id", ""))
			if not state["factions"][fid]["unlocked_techs"].has(tid) and (prereq == "" or state["factions"][fid]["unlocked_techs"].has(prereq)):
				if int(state["factions"][fid]["tp"]) >= int(t["tp_cost"]):
					GrowthEngine.start_tech(fid, tid, state, data)
					break

	# C. Tactical movement & combat for units
	var my_uids: Array[String] = []
	for uid in state["units"].keys():
		var u_cand: Dictionary = state["units"][uid]
		if str(u_cand["faction"]) != fid:
			continue
		if is_player_corps:
			var is_corps_unit := corps_city_ids.has(str(u_cand.get("home_settlement_id", "")))
			var is_corps_transport := (str(u_cand.get("branch", "")) == "transport" and corps_policy == "supply")
			if not (is_corps_unit or is_corps_transport):
				continue
		my_uids.append(uid)
	for uid in my_uids:
		if not state["units"].has(uid):
			continue
		var u: Dictionary = state["units"][uid]
		if bool(u.get("acted", false)) or str(u.get("status", "")) != "":
			continue
		_ai_step_unit(u, state, data, corps_target_sid)

static func _ai_build_or_merge(sid: String, state: Dictionary, data: Dictionary) -> void:
	var s: Dictionary = state["settlements"][sid]
	var empty_keys: Array[String] = []
	for pc in s.get("plot_coords", []):
		var pk := HexMath.key(int(pc[0]), int(pc[1]))
		if state["plots"].has(pk) and str(state["plots"][pk]["building"]) == "":
			empty_keys.append(pk)
	if empty_keys.is_empty():
		return
	var pk := empty_keys[GameStateBuilder.next_rand(state) % empty_keys.size()]
	var kind: String = ["market", "farm", "barracks", "smithy"][GameStateBuilder.next_rand(state) % 4]
	var cands := DomesticEngine.get_merge_candidates(pk, kind, state)
	DomesticEngine.build_or_merge(pk, kind, cands, state, data, false)

static func _ai_step_unit(u: Dictionary, state: Dictionary, data: Dictionary, preferred_sid: String = "") -> void:
	var fid := str(u["faction"])
	var uid := str(u["id"])

	# Transport convoys march directly to target settlement
	if str(u.get("branch", "")) == "transport" and u.get("cargo", {}).has("target_sid"):
		var tsid := str(u["cargo"]["target_sid"])
		if state["settlements"].has(tsid):
			var dst: Dictionary = state["settlements"][tsid]
			if str(dst["owner"]) == fid:
				var step := Pathfinder.find_step_toward(u, int(dst["q"]), int(dst["r"]), state, data)
				if step != Vector2i(int(u["q"]), int(u["r"])):
					CombatEngine.move_unit(uid, step.x, step.y, state, data)
		return

	# Retreat if starving or heavily depleted (non-bandit only)
	if fid != "bandit" and (int(u["food"]) < 800 or int(u["troops"]) < 900):
		var home := str(u.get("home_settlement_id", ""))
		if state["settlements"].has(home):
			var hs: Dictionary = state["settlements"][home]
			var step := Pathfinder.find_step_toward(u, int(hs["q"]), int(hs["r"]), state, data)
			if step != Vector2i(int(u["q"]), int(u["r"])):
				CombatEngine.move_unit(uid, step.x, step.y, state, data)
			if state["units"].has(uid) and HexMath.distance(int(u["q"]), int(u["r"]), int(hs["q"]), int(hs["r"])) <= 1 and hs["owner"] == fid:
				hs["troops"] = int(hs["troops"]) + int(u["troops"])
				hs["food"] = int(hs["food"]) + int(u["food"])
				CombatEngine._release_unit(uid, state, home)
		return

	# Identify target (respect preferred_sid for attack corps if valid)
	var enemy_u := _find_nearest_enemy_unit(int(u["q"]), int(u["r"]), fid, state)
	var enemy_s := preferred_sid if (preferred_sid != "" and state["settlements"].has(preferred_sid) and str(state["settlements"][preferred_sid]["owner"]) != fid) else _find_nearest_enemy_settlement(int(u["q"]), int(u["r"]), fid, state)
	var target_pos := Vector2i(-1, -1)
	if enemy_u != "":
		var eu: Dictionary = state["units"][enemy_u]
		target_pos = Vector2i(int(eu["q"]), int(eu["r"]))
	elif enemy_s != "":
		var es: Dictionary = state["settlements"][enemy_s]
		target_pos = Vector2i(int(es["q"]), int(es["r"]))
	if target_pos.x < 0:
		return

	var dist := HexMath.distance(int(u["q"]), int(u["r"]), target_pos.x, target_pos.y)
	if dist > 1:
		var step := Pathfinder.find_step_toward(u, target_pos.x, target_pos.y, state, data)
		if step != Vector2i(int(u["q"]), int(u["r"])):
			CombatEngine.move_unit(uid, step.x, step.y, state, data)
		if not state["units"].has(uid):
			return
		dist = HexMath.distance(int(u["q"]), int(u["r"]), target_pos.x, target_pos.y)

	if bool(u.get("acted", false)):
		return

	# High-intellect AI stratagems: detonate enemy-adjacent fire orbs or cast fire/stun
	if fid != "bandit" and int(u["spirit"]) >= 15:
		var my_int := SkillHooks.get_unit_stat(u, "intellect", state, data)
		if my_int >= 75:
			# Priority 1: detonate fire orb/seed next to an enemy
			for fk in state.get("facilities", {}).keys():
				var fo: Dictionary = state["facilities"][fk]
				if str(fo.get("kind", "")) in ["fire_orb", "fire_seed", "inferno_orb"]:
					var fq := int(fo["q"])
					var fr := int(fo["r"])
					if HexMath.distance(int(u["q"]), int(u["r"]), fq, fr) <= 2:
						for euid in state["units"].keys():
							var eu_check: Dictionary = state["units"][euid]
							if str(eu_check["faction"]) != fid and not Pathfinder._is_allied(fid, str(eu_check["faction"]), state):
								if HexMath.distance(fq, fr, int(eu_check["q"]), int(eu_check["r"])) <= 1:
									StratagemFireEngine.cast(uid, "fire", fq, fr, state, data)
									return
			# Priority 2: cast fire or stun on nearby enemy unit
			if enemy_u != "" and state["units"].has(enemy_u):
				var eu2: Dictionary = state["units"][enemy_u]
				if HexMath.distance(int(u["q"]), int(u["r"]), int(eu2["q"]), int(eu2["r"])) <= 2 and str(eu2.get("status", "")) == "":
					if GameStateBuilder.rand_float(state) < 0.35:
						var uh := SkillHooks.get_unit_hooks(u, state, data)
						var st_id := "fire" if (bool(uh.get("fire_sure", false)) or float(uh.get("fire_dmg_bonus", 0.0)) > 0.0 or MapGenerator.is_flammable(state["terrain"], int(eu2["q"]), int(eu2["r"]))) else "stun"
						StratagemFireEngine.cast(uid, st_id, int(eu2["q"]), int(eu2["r"]), state, data)
						return

	# Field facility construction when carrying gold >= 200 at range 2-3 from enemy
	if fid != "bandit" and int(u["gold"]) >= 200 and dist >= 2 and dist <= 3 and GameStateBuilder.rand_float(state) < 0.22:
		var fkind := ""
		if int(u["gold"]) >= 400 and int(u["spirit"]) < 65:
			fkind = "drum_band"
		elif int(u["gold"]) >= 300:
			fkind = "arrow_tower"
		else:
			fkind = "fire_orb"
		for nb in HexMath.neighbors(int(u["q"]), int(u["r"])):
			var nk := HexMath.key(nb.x, nb.y)
			if not state["facilities"].has(nk) and CombatEngine._find_unit_at(nb.x, nb.y, state) == "" and CombatEngine._find_settlement_at(nb.x, nb.y, state) == "":
				var bres := FacilityEngine.build_facility(uid, fkind, nb.x, nb.y, state)
				if bool(bres.get("ok", false)):
					return

	# Try attack or tactic
	var atk_rng := 2 if str(u["branch"]) in ["bow", "siege"] else 1
	if dist <= atk_rng and not bool(u.get("acted", false)):
		var tactics := CombatEngine.get_available_tactics(u, state)
		var use_tac := ""
		if tactics.size() > 0 and int(u["spirit"]) >= 25:
			use_tac = str(tactics[0]["id"])
		CombatEngine.execute_attack(uid, target_pos.x, target_pos.y, use_tac, state, data)

static func _count_transports(fid: String, state: Dictionary) -> int:
	var n := 0
	for uid in state["units"].keys():
		var u: Dictionary = state["units"][uid]
		if str(u["faction"]) == fid and str(u.get("branch", "")) == "transport":
			n += 1
	return n

static func _find_corps1_frontline_city(fid: String, state: Dictionary) -> String:
	var best := ""
	var best_d := 9999
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if str(s["owner"]) == fid and str(s["kind"]) == "city" and int(s.get("corps_id", 1)) == 1:
			var es := _find_nearest_enemy_settlement(int(s["q"]), int(s["r"]), fid, state)
			var d := 500
			if es != "":
				var es_d: Dictionary = state["settlements"][es]
				d = HexMath.distance(int(s["q"]), int(s["r"]), int(es_d["q"]), int(es_d["r"]))
			if d < best_d:
				best_d = d
				best = sid
	return best

static func _count_units(fid: String, state: Dictionary) -> int:
	var n := 0
	for uid in state["units"].keys():
		if state["units"][uid]["faction"] == fid:
			n += 1
	return n

static func _find_nearest_enemy_unit(q: int, r: int, fid: String, state: Dictionary) -> String:
	var best := ""
	var best_d := 9999
	for uid in state["units"].keys():
		var u: Dictionary = state["units"][uid]
		if u["faction"] == fid or int(u["troops"]) <= 0:
			continue
		if Pathfinder._is_allied(fid, str(u["faction"]), state):
			continue
		var d := HexMath.distance(q, r, int(u["q"]), int(u["r"]))
		if d < best_d:
			best_d = d
			best = uid
	return best

static func _find_nearest_enemy_settlement(q: int, r: int, fid: String, state: Dictionary) -> String:
	var best := ""
	var best_d := 9999
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if s["owner"] == fid or s["owner"] == "":
			continue
		if Pathfinder._is_allied(fid, str(s["owner"]), state):
			continue
		var d := HexMath.distance(q, r, int(s["q"]), int(s["r"]))
		if d < best_d:
			best_d = d
			best = sid
	return best
