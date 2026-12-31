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

static func _run_faction(fid: String, diff: String, state: Dictionary, data: Dictionary, only_corps: int) -> void:
	var is_player_corps := (fid == str(state["player_faction"]) and only_corps >= 2)
	# A. Domestic: build / merge plots, patrol, recruit, launch attack units
	var cities: Array = []
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if s["owner"] == fid and s["kind"] == "city":
			if is_player_corps and int(s.get("corps_id", 1)) != only_corps:
				continue
			cities.append(s)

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
		# Launch attack wave if strong enough & enemy nearby
		var fac_unit_count := _count_units(fid, state)
		if fac_unit_count < (2 + cities.size()) and int(s["troops"]) >= 11000 and int(s["food"]) >= 8000 and actions_cap > 0:
			var target_sid := _find_nearest_enemy_settlement(int(s["q"]), int(s["r"]), fid, state)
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

	# C. Tactical movement & combat for all units of this faction
	if is_player_corps:
		return
	var my_uids: Array[String] = []
	for uid in state["units"].keys():
		if state["units"][uid]["faction"] == fid:
			my_uids.append(uid)
	for uid in my_uids:
		if not state["units"].has(uid):
			continue
		var u: Dictionary = state["units"][uid]
		if bool(u.get("acted", false)) or str(u.get("status", "")) != "":
			continue
		_ai_step_unit(u, state, data)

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

static func _ai_step_unit(u: Dictionary, state: Dictionary, data: Dictionary) -> void:
	var fid := str(u["faction"])
	var uid := str(u["id"])
	# Retreat if starving or heavily depleted
	if int(u["food"]) < 800 or int(u["troops"]) < 900:
		var home := str(u.get("home_settlement_id", ""))
		if state["settlements"].has(home):
			var hs: Dictionary = state["settlements"][home]
			var step := Pathfinder.find_step_toward(u, int(hs["q"]), int(hs["r"]), state, data)
			if step != Vector2i(int(u["q"]), int(u["r"])):
				CombatEngine.move_unit(uid, step.x, step.y, state, data)
			if HexMath.distance(int(u["q"]), int(u["r"]), int(hs["q"]), int(hs["r"])) <= 1 and hs["owner"] == fid:
				hs["troops"] = int(hs["troops"]) + int(u["troops"])
				hs["food"] = int(hs["food"]) + int(u["food"])
				CombatEngine._release_unit(uid, state, home)
		return

	# Check immediate attack opportunity first
	var enemy_u := _find_nearest_enemy_unit(int(u["q"]), int(u["r"]), fid, state)
	var enemy_s := _find_nearest_enemy_settlement(int(u["q"]), int(u["r"]), fid, state)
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
		dist = HexMath.distance(int(u["q"]), int(u["r"]), target_pos.x, target_pos.y)

	# Try attack or tactic
	var atk_rng := 2 if str(u["branch"]) in ["bow", "siege"] else 1
	if dist <= atk_rng and not bool(u.get("acted", false)):
		var tactics := CombatEngine.get_available_tactics(u, state)
		var use_tac := ""
		if tactics.size() > 0 and int(u["spirit"]) >= 25:
			use_tac = str(tactics[0]["id"])
		CombatEngine.execute_attack(uid, target_pos.x, target_pos.y, use_tac, state, data)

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
