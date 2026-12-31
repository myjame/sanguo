class_name GameStateBuilder
extends RefCounted

## 状态构造器（支持 9 大史实剧本与 8 关 PK「决战称霸」独立开局，纯字典可序列化）

const IMPERIAL_RANKS: Array = [
	{"id": "prefect",   "name": "太守",       "min_cities": 1,  "min_tp": 0,    "max_troops": 6000,  "max_ap": 120},
	{"id": "governor",  "name": "州牧",       "min_cities": 3,  "min_tp": 400,  "max_troops": 8000,  "max_ap": 150},
	{"id": "general",   "name": "大将军",     "min_cities": 6,  "min_tp": 900,  "max_troops": 10000, "max_ap": 180},
	{"id": "duke",      "name": "国公",       "min_cities": 10, "min_tp": 1600, "max_troops": 12000, "max_ap": 210},
	{"id": "prince",    "name": "诸侯王",     "min_cities": 16, "min_tp": 2600, "max_troops": 14000, "max_ap": 235},
	{"id": "emperor",   "name": "九五至尊",   "min_cities": 25, "min_tp": 4000, "max_troops": 15000, "max_ap": 255},
]

const SEASON_NAMES: Array[String] = ["春", "夏", "秋", "冬"]
const XUN_NAMES: Array[String] = ["上旬", "中旬", "下旬"]

static func get_season(month: int) -> int:
	if month >= 3 and month <= 5:
		return 0
	if month >= 6 and month <= 8:
		return 1
	if month >= 9 and month <= 11:
		return 2
	return 3

static func format_date(state: Dictionary) -> String:
	return "%d年 %d月 %s" % [int(state["year"]), int(state["month"]), XUN_NAMES[clampi(int(state["xun"]), 0, 2)]]

static func get_rank_info(rank_id: String) -> Dictionary:
	for r in IMPERIAL_RANKS:
		if r["id"] == rank_id:
			return r
	return IMPERIAL_RANKS[0]

static func get_max_troops(faction_id: String, state: Dictionary) -> int:
	var fac: Dictionary = state["factions"].get(faction_id, {})
	var rank := get_rank_info(str(fac.get("imperial_rank", "prefect")))
	var cap := int(rank["max_troops"])
	if fac.get("unlocked_techs", []).has("drill_3"):
		cap += 3000
	return cap

static func new_campaign(scenario_id: String, player_faction: String, difficulty: String, data: Dictionary, custom_officers: Array = []) -> Dictionary:
	var sc: Dictionary = data["scenarios_by_id"].get(scenario_id, data["scenarios"][0])
	var terrain := MapGenerator.generate_terrain(data["settlements"])
	var year := int(sc["year"])
	var no_lifespan := bool(sc.get("no_lifespan", false))

	var state: Dictionary = {
		"mode": "campaign",
		"scenario_id": str(sc["id"]),
		"scenario_name": str(sc["name"]),
		"challenge_id": "",
		"challenge_name": "",
		"challenge_limit_xuns": 0,
		"challenge_objective": str(sc.get("objective", "")),
		"bounds": {},
		"year": year,
		"month": 1,
		"xun": 0,
		"turn": 1,
		"wind_dir": 0,
		"difficulty": difficulty,
		"player_faction": player_faction,
		"no_lifespan": no_lifespan,
		"rng_seed": 20261231 + year * 17,
		"next_unit_id": 1,
		"terrain": terrain,
		"factions": {},
		"settlements": {},
		"plots": {},
		"officers": {},
		"units": {},
		"facilities": {},
		"fires": {},
		"corps": {},
		"diplomacy": {},
		"logs": [],
		"pending_events": sc.get("events", []).duplicate(),
		"active_event": {},
		"active_duel": {},
		"active_debate": {},
		"cheat_used": false,
		"pending_achievements": [],
		"outcome": "",
		"outcome_reason": "",
		"undo_stack": [],
	}

	# 1. Initialize factions
	var active_factions: Array = sc.get("active_factions", [])
	for fdef in data["factions"]:
		var fid := str(fdef["id"])
		var leader_name := str(sc.get("leaders", {}).get(fid, fdef["leader"]))
		state["factions"][fid] = {
			"id": fid,
			"name": str(fdef["name"]),
			"color": str(fdef["color"]),
			"leader_name": leader_name,
			"affinity_value": int(fdef["affinity_value"]),
			"temperament": str(fdef["temperament"]),
			"active": active_factions.has(fid),
			"ap": 100,
			"max_ap": 120,
			"tp": 300 if fid == player_faction else 200,
			"imperial_rank": "prefect",
			"unlocked_techs": [],
			"active_tech": {},
			"unlocked_abilities": {},
			"active_ability": {},
			"treasury": [],
			"advisor_id": "",
		}
	# Seed legendary treasures in major faction vaults
	if state["factions"].has("cao-wei"):
		state["factions"]["cao-wei"]["treasury"] = ["yitian", "qinggang", "mengde"]
	if state["factions"].has("shu-han"):
		state["factions"]["shu-han"]["treasury"] = ["qinglong", "zhangba", "dilu"]
	if state["factions"].has("sun-wu"):
		state["factions"]["sun-wu"]["treasury"] = ["sunzi"]
	if state["factions"].has("lu-bu"):
		state["factions"]["lu-bu"]["treasury"] = ["fangtian", "chitu"]
	# Hidden/hostile bandit faction for low public order rebellions
	_ensure_bandit_faction(state)

	# 2. Initialize diplomacy matrix (affinity-based initial relation)
	for i in range(active_factions.size()):
		for j in range(i + 1, active_factions.size()):
			var f1 := str(active_factions[i])
			var f2 := str(active_factions[j])
			var a1 := int(state["factions"][f1]["affinity_value"])
			var a2 := int(state["factions"][f2]["affinity_value"])
			var diff := absi(a1 - a2)
			var ring_diff := mini(diff, 150 - diff)
			var rel := clampi(75 - ring_diff, 10, 80)
			var k := (f1 + "|" + f2) if f1 < f2 else (f2 + "|" + f1)
			state["diplomacy"][k] = {"relation": rel, "alliance_xuns": 0, "truce_xuns": 0}

	# 3. Initialize settlements & plots
	var owner_map: Dictionary = {}
	for fid in sc.get("holdings", {}).keys():
		for cid in sc["holdings"][fid]:
			owner_map[str(cid)] = str(fid)
	for sid in sc.get("minor_holdings", {}).keys():
		owner_map[str(sid)] = str(sc["minor_holdings"][sid])

	var diff_mult := 1.0
	if difficulty == "easy":
		diff_mult = 0.85
	elif difficulty == "super":
		diff_mult = 1.25

	for sdef in data["settlements"]:
		var sid := str(sdef["id"])
		var owner := str(owner_map.get(sid, ""))
		var is_ai := (owner != "" and owner != player_faction)
		var troops_mult := diff_mult if is_ai else 1.0
		var gold := int(round(float(sdef["base_gold"]) * troops_mult))
		var food := int(round(float(sdef["base_food"]) * troops_mult))
		var troops := int(round(float(sdef["base_troops"]) * troops_mult))
		var plot_coords: Array = sdef.get("plot_coords", [])
		state["settlements"][sid] = {
			"id": sid,
			"name": str(sdef["name"]),
			"region": str(sdef["region"]),
			"kind": str(sdef["kind"]),
			"q": int(sdef["q"]),
			"r": int(sdef["r"]),
			"terrain": str(sdef["terrain"]),
			"size": str(sdef["size"]),
			"owner": owner,
			"corps_id": 1,
			"gold": gold,
			"food": food,
			"troops": troops,
			"spirit": 85,
			"public_order": 85,
			"durability": int(sdef["max_durability"]),
			"max_durability": int(sdef["max_durability"]),
			"equipment": {
				"spear": 6000 if sdef["kind"] == "city" else 2000,
				"halberd": 4000 if sdef["kind"] == "city" else 1000,
				"bow": 5000 if sdef["kind"] == "city" else 1500,
				"horse": 3500 if sdef["kind"] == "city" else 500,
				"ram": 1,
				"tower": 1,
				"catapult": 0,
				"juggernaut": 0,
				"ships": 2 if sdef["terrain"] in ["river", "coast"] or sdef["kind"] == "port" else 0,
			},
			"plot_coords": plot_coords.duplicate(true),
			"acted_this_xun": false,
			"landmark_seal": str(sdef.get("landmark_seal", "")),
			"landmark_verse": str(sdef.get("landmark_verse", "")),
		}
		# Pre-seed starter buildings on city plots so cities feel alive immediately
		if str(sdef["kind"]) == "city":
			var starter := ["market", "farm", "barracks", "smithy", "stable"]
			for i in range(plot_coords.size()):
				var pc: Array = plot_coords[i]
				var pk := HexMath.key(int(pc[0]), int(pc[1]))
				var bkind := ""
				var lv := 0
				if owner != "" and i < starter.size():
					bkind = starter[i]
					lv = 1
				state["plots"][pk] = {
					"settlement_id": sid,
					"q": int(pc[0]),
					"r": int(pc[1]),
					"building": bkind,
					"level": lv,
					"build_xuns_left": 0,
					"pending_building": "",
					"pending_level": 0,
				}

	# 4. Initialize officers (respecting scenario overrides and lifespan)
	var overrides: Dictionary = sc.get("officer_overrides", {})
	var faction_cities: Dictionary = {}
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if s["kind"] == "city" and s["owner"] != "":
			if not faction_cities.has(s["owner"]):
				faction_cities[s["owner"]] = []
			faction_cities[s["owner"]].append(sid)

	var all_defs: Array = data["officers"].duplicate()
	for co in custom_officers:
		all_defs.append(co)

	var city_rr: Dictionary = {}
	for odef in all_defs:
		var oid := str(odef["id"])
		var name := str(odef["name"])
		var born := int(odef.get("born", 170))
		var died := int(odef.get("died", 250))
		var alive := true
		if not no_lifespan and not oid.begins_with("custom-"):
			if year > died or year < born + 12:
				alive = false
		var fac_id := str(overrides.get(name, odef.get("default_faction", "unaffiliated")))
		if fac_id == "unaffiliated" or not active_factions.has(fac_id):
			fac_id = ""
		var loc_id := ""
		if fac_id != "" and alive and faction_cities.has(fac_id):
			var cids: Array = faction_cities[fac_id]
			var idx := int(city_rr.get(fac_id, 0))
			loc_id = str(cids[idx % cids.size()])
			city_rr[fac_id] = idx + 1
		state["officers"][oid] = {
			"id": oid,
			"name": name,
			"courtesy_name": str(odef.get("courtesy_name", "")),
			"born": born,
			"died": died,
			"affinity_value": int(odef.get("affinity_value", 75)),
			"stats": odef.get("stats", {"leadership": 60, "might": 60, "intellect": 60, "politics": 60, "charisma": 60}).duplicate(),
			"aptitudes": odef.get("aptitudes", {"spear":"C","halberd":"C","bow":"C","cavalry":"C","siege":"C","navy":"C"}).duplicate(),
			"skill_id": str(odef.get("skill_id", "")) if odef.get("skill_id", null) != null else "",
			"extra_skills": [],
			"personality": str(odef.get("personality", "calm")),
			"loyalty_affinity": str(odef.get("loyalty_affinity", "normal")),
			"liked_ids": odef.get("liked_ids", []).duplicate(),
			"disliked_ids": odef.get("disliked_ids", []).duplicate(),
			"sworn_group_id": str(odef.get("sworn_group_id", "")),
			"spouse_id": str(odef.get("spouse_id", "")),
			"faction": fac_id if alive else "",
			"location_id": loc_id if alive else "",
			"in_unit_id": "",
			"captured_by": "",
			"loyalty": 95 if fac_id != "" else 0,
			"injury": 0,
			"alive": alive,
			"acted": false,
			"treasure_id": "",
		}

	# Ensure player_faction is valid and has at least one city
	if not faction_cities.has(player_faction) and active_factions.size() > 0:
		state["player_faction"] = str(active_factions[0])

	# Assign default advisor (highest intellect >= 70) for each active faction
	for afid in active_factions:
		var fid_s: String = str(afid)
		if state["factions"].has(fid_s):
			var adv: Dictionary = AdvisorEngine.get_advisor(fid_s, state, data)
			if not adv.is_empty():
				state["factions"][fid_s]["advisor_id"] = str(adv["id"])

	add_log(state, "system", "【%s】开局！主公率领 %s 逐鹿天下。" % [str(sc["name"]), str(state["factions"][state["player_faction"]]["name"])])
	return state

static func new_challenge(challenge_id: String, data: Dictionary) -> Dictionary:
	var ch: Dictionary = data["challenges_by_id"].get(challenge_id, data["challenges"][0])
	var state := new_campaign("red-cliffs-208", str(ch["player_faction"]), "standard", data, [])
	state["mode"] = "challenge"
	state["challenge_id"] = str(ch["id"])
	state["challenge_name"] = str(ch["name"])
	state["scenario_name"] = "决战称霸 · " + str(ch["name"])
	state["challenge_limit_xuns"] = int(ch["limit_xuns"])
	state["challenge_objective"] = str(ch["objective"])
	state["year"] = int(ch["year"])
	state["bounds"] = ch["bounds"].duplicate()
	state["units"] = {}
	state["facilities"] = {}
	state["fires"] = {}
	state["pending_events"] = []

	# Reset officer unit links
	for oid in state["officers"].keys():
		state["officers"][oid]["in_unit_id"] = ""

	# Ensure player & enemy factions are active
	for fid in [str(ch["player_faction"]), str(ch["enemy_faction"])]:
		if state["factions"].has(fid):
			state["factions"][fid]["active"] = true
			state["factions"][fid]["ap"] = 180
			state["factions"][fid]["tp"] = 600
	# Unlock fire & drill tech perks so challenge tactics shine
	state["factions"][str(ch["player_faction"])]["unlocked_techs"] = ["drill_1", "fire_1", "fire_2", "invent_3"]

	# Spawn challenge units
	var by_name: Dictionary = {}
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		by_name[str(off["name"])] = oid

	var spawn_list := func(defs: Array, fac_id: String):
		for ud in defs:
			var main_id := str(by_name.get(str(ud["officer"]), ""))
			if main_id == "":
				continue
			var subs: Array = []
			for sn in ud.get("subs", []):
				var sid := str(by_name.get(str(sn), ""))
				if sid != "":
					subs.append(sid)
			var uid := "unit_%d" % int(state["next_unit_id"])
			state["next_unit_id"] = int(state["next_unit_id"]) + 1
			state["officers"][main_id]["faction"] = fac_id
			state["officers"][main_id]["alive"] = true
			state["officers"][main_id]["in_unit_id"] = uid
			for s_oid in subs:
				state["officers"][s_oid]["faction"] = fac_id
				state["officers"][s_oid]["alive"] = true
				state["officers"][s_oid]["in_unit_id"] = uid
			var home_sid := _nearest_settlement(int(ud["q"]), int(ud["r"]), state)
			state["units"][uid] = {
				"id": uid,
				"faction": fac_id,
				"officer_id": main_id,
				"sub_officer_ids": subs,
				"branch": str(ud["branch"]),
				"q": int(ud["q"]),
				"r": int(ud["r"]),
				"home_settlement_id": home_sid,
				"troops": int(ud["troops"]),
				"max_troops": maxi(int(ud["troops"]), 12000),
				"spirit": int(ud["spirit"]),
				"food": int(ud["food"]),
				"gold": 1000,
				"moved": false,
				"acted": false,
				"status": "", # "", "stun", "misinfo"
				"status_xuns": 0,
				"cargo": {},
			}
			# Ensure unit tile is passable
			var t_grid: PackedStringArray = state["terrain"]
			var uq := int(ud["q"])
			var ur := int(ud["r"])
			if str(ud["branch"]) != "navy" and t_grid[ur * HexMath.MAP_W + uq] == "mountain":
				t_grid[ur * HexMath.MAP_W + uq] = "grass"

	spawn_list.call(ch.get("player_units", []), str(ch["player_faction"]))
	spawn_list.call(ch.get("enemy_units", []), str(ch["enemy_faction"]))

	for fd in ch.get("facilities", []):
		var fk := HexMath.key(int(fd["q"]), int(fd["r"]))
		state["facilities"][fk] = {
			"kind": str(fd["kind"]),
			"owner": str(fd["owner"]),
			"q": int(fd["q"]),
			"r": int(fd["r"]),
			"hp": 400,
			"max_hp": 400,
		}
	for fi in ch.get("fires", []):
		var fk := HexMath.key(int(fi["q"]), int(fi["r"]))
		state["fires"][fk] = {"q": int(fi["q"]), "r": int(fi["r"]), "turns": int(fi["turns"]), "owner": str(ch["player_faction"])}

	# Refresh default advisors for challenge player & enemy factions
	for ch_fid in [str(ch["player_faction"]), str(ch["enemy_faction"])]:
		if state["factions"].has(ch_fid):
			var ch_adv: Dictionary = AdvisorEngine.get_advisor(ch_fid, state, data)
			state["factions"][ch_fid]["advisor_id"] = str(ch_adv["id"]) if not ch_adv.is_empty() else ""

	state["logs"] = []
	add_log(state, "system", "【决战称霸·%s】%s" % [str(ch["name"]), str(ch["objective"])])
	return state

static func _nearest_settlement(q: int, r: int, state: Dictionary) -> String:
	var best := ""
	var best_d := 9999
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		var d := HexMath.distance(q, r, int(s["q"]), int(s["r"]))
		if d < best_d:
			best_d = d
			best = sid
	return best

static func emit_achievement(state: Dictionary, ach_id: String) -> void:
	if ach_id == "":
		return
	if not state.has("pending_achievements") or not (state["pending_achievements"] is Array):
		state["pending_achievements"] = []
	var arr: Array = state["pending_achievements"]
	if not arr.has(ach_id):
		arr.append(ach_id)

static func _ensure_bandit_faction(state: Dictionary) -> void:
	if not state.has("factions") or not (state["factions"] is Dictionary):
		return
	if not state["factions"].has("bandit"):
		state["factions"]["bandit"] = {
			"id": "bandit",
			"name": "山贼",
			"color": "#4f463c",
			"leader_name": "贼首",
			"affinity_value": 999,
			"temperament": "reckless",
			"active": false,
			"ap": 0,
			"max_ap": 100,
			"tp": 0,
			"imperial_rank": "prefect",
			"unlocked_techs": [],
			"active_tech": {},
			"unlocked_abilities": {},
			"active_ability": {},
			"treasury": [],
			"advisor_id": "",
		}

static func add_log(state: Dictionary, kind: String, text: String) -> void:
	var logs: Array = state.get("logs", [])
	logs.push_front({
		"turn": int(state.get("turn", 1)),
		"date": format_date(state),
		"kind": kind,
		"text": text,
	})
	if logs.size() > 160:
		logs.resize(160)
	state["logs"] = logs

static func push_undo(state: Dictionary) -> void:
	var snap := serialize_for_save(state)
	var stack: Array = state.get("undo_stack", [])
	stack.append(snap)
	if stack.size() > 16:
		stack.remove_at(0)
	state["undo_stack"] = stack

static func pop_undo(state: Dictionary) -> Dictionary:
	var stack: Array = state.get("undo_stack", [])
	if stack.is_empty():
		return {}
	var snap: Dictionary = stack.pop_back()
	var restored := restore_from_save(snap)
	restored["undo_stack"] = stack
	return restored

static func serialize_for_save(state: Dictionary) -> Dictionary:
	var out: Dictionary = {}
	for k in state.keys():
		if k == "undo_stack":
			continue
		if k == "terrain":
			out["terrain"] = Array(state["terrain"])
		elif state[k] is Dictionary or state[k] is Array:
			out[k] = state[k].duplicate(true)
		else:
			out[k] = state[k]
	return out

static func restore_from_save(saved: Dictionary) -> Dictionary:
	var out: Dictionary = {}
	for k in saved.keys():
		if k == "terrain":
			var arr: Array = saved["terrain"]
			var psa := PackedStringArray()
			psa.resize(arr.size())
			for i in range(arr.size()):
				psa[i] = str(arr[i])
			out["terrain"] = psa
		elif saved[k] is Dictionary or saved[k] is Array:
			out[k] = saved[k].duplicate(true)
		else:
			out[k] = saved[k]
	out["undo_stack"] = []
	if not out.has("pending_achievements") or not (out["pending_achievements"] is Array):
		out["pending_achievements"] = []
	if out.has("factions") and out["factions"] is Dictionary:
		for fid in out["factions"].keys():
			if out["factions"][fid] is Dictionary and not out["factions"][fid].has("advisor_id"):
				out["factions"][fid]["advisor_id"] = ""
	_ensure_bandit_faction(out)
	return out

static func next_rand(state: Dictionary) -> int:
	var s := int(state.get("rng_seed", 123456))
	s = (s * 1103515245 + 12345) & 0x7fffffff
	state["rng_seed"] = s
	return s

static func rand_float(state: Dictionary) -> float:
	return float(next_rand(state)) / float(0x7fffffff)
