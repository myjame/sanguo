class_name TurnEngine
extends RefCounted

## 「旬」主循环引擎：月初金、季首粮、断粮溃散、设施/火海/建设/研究结算、AI、事件、胜负判定

static func end_xun(state: Dictionary, data: Dictionary, run_ai: bool = true) -> Dictionary:
	state["last_xun_highlights"] = []
	if str(state.get("outcome", "")) != "":
		return {"ok": false, "msg": "本局已分胜负。"}

	var prev_logs: Array = state.get("logs", [])
	var prev_top_log: Dictionary = prev_logs[0] if prev_logs.size() > 0 and prev_logs[0] is Dictionary else {}
	var has_prev_top: bool = not prev_top_log.is_empty()

	# 1. Run AI for enemy factions & delegated player corps (2..4)
	if run_ai:
		AIController.run_all_factions(state, data)

	# 2. Advance calendar
	var next_xun := int(state["xun"]) + 1
	var next_month := int(state["month"])
	var next_year := int(state["year"])
	if next_xun >= 3:
		next_xun = 0
		next_month += 1
		if next_month > 12:
			next_month = 1
			next_year += 1
	state["xun"] = next_xun
	state["month"] = next_month
	state["year"] = next_year
	state["turn"] = int(state["turn"]) + 1
	state["wind_dir"] = (int(state["wind_dir"]) + (GameStateBuilder.next_rand(state) % 2)) % 6

	# 3. Monthly gold income (every 1st xun of month) & Seasonal food income (Jan/Apr/Jul/Oct 1st xun)
	var is_month_start := (next_xun == 0)
	var is_season_start := is_month_start and (next_month in [1, 4, 7, 10])

	var bandit_count := 0
	for buid in state["units"].keys():
		if str(state["units"][buid].get("faction", "")) == "bandit":
			bandit_count += 1

	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		s["acted_this_xun"] = false
		if s["owner"] == "":
			continue
		if is_month_start and s["kind"] == "city":
			var gold_in := DomesticEngine.calc_monthly_gold_income(sid, state, data)
			s["gold"] = int(s["gold"]) + gold_in
		if is_season_start and s["kind"] == "city":
			var food_in := DomesticEngine.calc_seasonal_food_income(sid, state, data)
			if SkillHooks.settlement_has_skill(sid, "qiyuan", state) and GameStateBuilder.rand_float(state) < 0.25:
				var bonus_food := int(round(float(food_in) * 0.25))
				food_in += bonus_food
				GameStateBuilder.add_log(state, "domestic", "%s【祈愿】应验！丰年瑞兆额外丰收粮草 +%d！" % [s["name"], bonus_food])
			s["food"] = int(s["food"]) + food_in
		# Garrison upkeep food (halved by military_farm)
		if s["kind"] == "city" and int(s["troops"]) > 0:
			var upkeep := int(round(float(s["troops"]) * 0.008))
			if DomesticEngine.count_building_power(sid, "military_farm", state) > 0:
				upkeep = int(round(float(upkeep) * 0.5))
			s["food"] = maxi(0, int(s["food"]) - upkeep)
		# Passive public order / spirit stabilization & zhengshou tax
		if SkillHooks.settlement_has_skill(sid, "zhengshou", state):
			s["gold"] = int(s["gold"]) + 85
		if s["durability"] < s["max_durability"]:
			s["durability"] = mini(int(s["max_durability"]), int(s["durability"]) + 40)
		# Low public order bandit spawning
		if str(state.get("mode", "campaign")) == "campaign" and s["kind"] == "city" and int(s["public_order"]) < 40 and bandit_count < 6:
			if GameStateBuilder.rand_float(state) < 0.25:
				var bspawn := Vector2i(-1, -1)
				for nb in HexMath.neighbors(int(s["q"]), int(s["r"])):
					var bt := MapGenerator.get_terrain(state["terrain"], nb.x, nb.y)
					if bt != "mountain" and not Pathfinder.is_blocked(nb.x, nb.y, "bandit", state):
						bspawn = nb
						break
				if bspawn.x >= 0:
					GameStateBuilder._ensure_bandit_faction(state)
					var buid := "unit_%d" % int(state["next_unit_id"])
					state["next_unit_id"] = int(state["next_unit_id"]) + 1
					state["units"][buid] = {
						"id": buid,
						"faction": "bandit",
						"officer_id": "",
						"sub_officer_ids": [],
						"branch": "spear",
						"q": bspawn.x,
						"r": bspawn.y,
						"home_settlement_id": sid,
						"troops": 1800,
						"max_troops": 3000,
						"spirit": 75,
						"food": 4000,
						"gold": 0,
						"moved": false,
						"acted": false,
						"status": "",
						"status_xuns": 0,
						"cargo": {},
					}
					bandit_count += 1
					GameStateBuilder.add_log(state, "battle", "【贼乱】%s 治安废弛，周边啸聚山贼扰民！" % s["name"])

	# 4. Advance plot constructions (including PK absorbed Lv.2/Lv.3 completions!)
	for pk in state["plots"].keys():
		var p: Dictionary = state["plots"][pk]
		if int(p["build_xuns_left"]) > 0:
			p["build_xuns_left"] = int(p["build_xuns_left"]) - 1
			if int(p["build_xuns_left"]) <= 0:
				var plv := int(p["pending_level"])
				p["level"] = maxi(1, plv)
				p["building"] = str(p["pending_building"])
				p["pending_building"] = ""
				p["pending_level"] = 0
				var bname := str(DomesticEngine.BUILDINGS.get(p["building"], {}).get("name", p["building"]))
				var sname := str(state["settlements"].get(p["settlement_id"], {}).get("name", ""))
				if int(p["level"]) >= 3 and str(state["settlements"].get(p["settlement_id"], {}).get("owner", "")) == str(state.get("player_faction", "")):
					GameStateBuilder.emit_achievement(state, "merge_master")
				GameStateBuilder.add_log(state, "domestic", "%s 的【%s】Lv.%d 竣工！" % [sname, bname, int(p["level"])])

	# 5. Advance research & diplomacy timers
	var pf_ach := str(state.get("player_faction", ""))
	var pf_fac_before: Dictionary = state["factions"].get(pf_ach, {})
	var prev_tech_cnt: int = pf_fac_before.get("unlocked_techs", []).size()
	var prev_ab_cnt: int = pf_fac_before.get("unlocked_abilities", {}).size()
	GrowthEngine.process_research_xun(state, data)
	var pf_fac_after: Dictionary = state["factions"].get(pf_ach, {})
	if pf_fac_after.get("unlocked_techs", []).size() > prev_tech_cnt or pf_fac_after.get("unlocked_abilities", {}).size() > prev_ab_cnt:
		GameStateBuilder.emit_achievement(state, "tech_pioneer")
	for dk in state["diplomacy"].keys():
		var d: Dictionary = state["diplomacy"][dk]
		if int(d.get("alliance_xuns", 0)) > 0:
			d["alliance_xuns"] = int(d["alliance_xuns"]) - 1
		if int(d.get("truce_xuns", 0)) > 0:
			d["truce_xuns"] = int(d["truce_xuns"]) - 1

	# 6. Process units: reset acted/moved, status timers, ration consumption & starvation!
	var starving_dead: Array[String] = []
	for uid in state["units"].keys():
		var u: Dictionary = state["units"][uid]
		u["moved"] = false
		u["acted"] = false
		if str(u.get("status", "")) != "":
			u["status_xuns"] = int(u.get("status_xuns", 0)) - 1
			if int(u["status_xuns"]) <= 0:
				u["status"] = ""
		# Spirit regen skill (奏乐)
		var uh := SkillHooks.get_unit_hooks(u, state, data)
		if int(uh.get("spirit_regen", 0)) > 0:
			u["spirit"] = mini(120, int(u["spirit"]) + int(uh["spirit_regen"]))
		# Poison spring terrain attrition (immune with tapo / immune_trap)
		var cur_terrain := MapGenerator.get_terrain(state["terrain"], int(u["q"]), int(u["r"]))
		if cur_terrain == "poison" and not bool(uh.get("immune_trap", false)):
			var p_dmg := maxi(100, int(round(float(u["troops"]) * 0.08)))
			u["troops"] = maxi(0, int(u["troops"]) - p_dmg)
			if int(u["troops"]) <= 0:
				starving_dead.append(uid)
				continue
		# Food consumption
		var food_need := maxi(50, int(round(float(u["troops"]) * 0.08)))
		u["food"] = int(u["food"]) - food_need
		if int(u["food"]) <= 0:
			u["food"] = 0
			var desert := maxi(150, int(round(float(u["troops"]) * 0.20)))
			u["troops"] = maxi(0, int(u["troops"]) - desert)
			u["spirit"] = maxi(0, int(u["spirit"]) - 20)
			if int(u["troops"]) <= 0 and not starving_dead.has(uid):
				starving_dead.append(uid)
	for dead_id in starving_dead:
		CombatEngine._destroy_unit(dead_id, state, "", false)

	# 6b. Multi-xun automatic waypoint marching for player units (halts near enemy or on arrival)
	var wp_uids: Array = state["units"].keys().duplicate()
	for uid in wp_uids:
		if not state["units"].has(uid):
			continue
		var u: Dictionary = state["units"][uid]
		if str(u.get("faction", "")) != str(state.get("player_faction", "")):
			continue
		if not u.has("waypoint") or not (u["waypoint"] is Dictionary):
			continue
		if str(u.get("status", "")) != "" or bool(u.get("moved", false)):
			continue
		var wp: Dictionary = u["waypoint"]
		var wq: int = int(wp.get("q", -1))
		var wr: int = int(wp.get("r", -1))
		if HexMath.distance(int(u["q"]), int(u["r"]), wq, wr) <= 0:
			u.erase("waypoint")
			continue
		var near_enemy: bool = false
		for euid in state["units"].keys():
			var eu: Dictionary = state["units"][euid]
			if str(eu["faction"]) != str(u["faction"]) and int(eu["troops"]) > 0 and not Pathfinder._is_allied(str(u["faction"]), str(eu["faction"]), state):
				if HexMath.distance(int(u["q"]), int(u["r"]), int(eu["q"]), int(eu["r"])) <= 2:
					near_enemy = true
					break
		if near_enemy:
			u.erase("waypoint")
			continue
		var nxt := Pathfinder.find_step_toward(u, wq, wr, state, data)
		if nxt != Vector2i(int(u["q"]), int(u["r"])):
			CombatEngine.move_unit(str(uid), nxt.x, nxt.y, state, data)
			if state["units"].has(uid) and HexMath.distance(int(state["units"][uid]["q"]), int(state["units"][uid]["r"]), wq, wr) <= 0:
				state["units"][uid].erase("waypoint")
		else:
			u.erase("waypoint")

	# 7. Process field facilities & wind-driven fire spread
	FacilityEngine.process_facilities_xun(state, data)
	StratagemFireEngine.process_fires_xun(state, data)

	# 8. Refresh AP, passive TP & imperial ranks
	for fid in state["factions"].keys():
		var fac: Dictionary = state["factions"][fid]
		if not bool(fac.get("active", false)):
			continue
		var city_cnt := 0
		for sid in state["settlements"].keys():
			if state["settlements"][sid]["kind"] == "city" and state["settlements"][sid]["owner"] == fid:
				city_cnt += 1
		if city_cnt == 0 and str(state["mode"]) == "campaign":
			fac["active"] = false
			continue
		var ap_gain := clampi(28 + city_cnt * 6, 30, 85)
		fac["ap"] = mini(int(fac["max_ap"]), int(fac["ap"]) + ap_gain)
		fac["tp"] = int(fac["tp"]) + 10 + city_cnt * 4
		DiplomacyCorpsEngine.promote_rank_check(fid, state)

	# 9. Officer recovery & loyalty (and renzheng loyalty_regen / lifespan if enabled)
	var renzheng_cities: Dictionary = {}
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		if not bool(off["alive"]):
			continue
		if str(off.get("captured_by", "")) == "" and str(off.get("faction", "")) != "" and str(off.get("location_id", "")) != "":
			if str(off.get("skill_id", "")) == "renzheng" or off.get("extra_skills", []).has("renzheng"):
				renzheng_cities[str(off["location_id"]) + "|" + str(off["faction"])] = true
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		if not bool(off["alive"]):
			continue
		off["acted"] = false
		if str(off.get("captured_by", "")) == "" and str(off.get("faction", "")) != "" and str(off.get("location_id", "")) != "":
			if renzheng_cities.has(str(off["location_id"]) + "|" + str(off["faction"])):
				off["loyalty"] = mini(100, int(off["loyalty"]) + 2)
		if int(off["injury"]) > 0:
			var heal := 2 if str(off.get("treasure_id", "")) == "qingnang" else 1
			off["injury"] = maxi(0, int(off["injury"]) - heal)
		if not bool(state["no_lifespan"]) and not oid.begins_with("custom-") and next_xun == 0 and next_month == 1:
			if next_year > int(off["died"]) and str(off["in_unit_id"]) == "":
				off["alive"] = false
				GameStateBuilder.add_log(state, "system", "一代名臣/将领【%s】寿终正寝。" % off["name"])

	# Sync observable achievements
	if bool(state.get("cheat_used", false)):
		GameStateBuilder.emit_achievement(state, "divine_sandbox")
	if bool(state.get("active_duel", {}).get("finished", false)) and str(state["active_duel"].get("winner", "")) == "attacker":
		GameStateBuilder.emit_achievement(state, "duel_hero")
	if bool(state.get("active_debate", {}).get("finished", false)) and str(state["active_debate"].get("winner", "")) == "player":
		GameStateBuilder.emit_achievement(state, "debate_master")

	# 10. Trigger historical event occasionally on campaign
	if str(state["mode"]) == "campaign" and state["active_event"].is_empty() and state["pending_events"].size() > 0:
		if int(state["turn"]) % 5 == 0:
			var ev_title := str(state["pending_events"].pop_front())
			if data["events_by_title"].has(ev_title):
				state["active_event"] = data["events_by_title"][ev_title].duplicate(true)

	# 11. Victory / defeat / challenge checks
	_check_outcome(state, data)

	# 12. Collect up to 8 key highlights from logs added during this xun
	state["last_xun_highlights"] = _collect_xun_highlights(state, has_prev_top, prev_top_log)

	return {"ok": true, "date": GameStateBuilder.format_date(state)}

static func _collect_xun_highlights(state: Dictionary, has_prev_top: bool, prev_top_log: Dictionary) -> Array:
	var logs: Array = state.get("logs", [])
	var candidates: Array = []
	for i in range(logs.size()):
		var entry_var: Variant = logs[i]
		if not (entry_var is Dictionary):
			continue
		var entry: Dictionary = entry_var
		if has_prev_top and is_same(entry, prev_top_log):
			break
		var log_kind: String = str(entry.get("kind", ""))
		var text: String = str(entry.get("text", ""))
		var hkind: String = ""
		var prio: int = 99
		if text.contains("攻城大捷") or text.contains("攻克城池"):
			hkind = "capture"
			prio = 0
		elif text.contains("天子诏封") or text.contains("晋升"):
			hkind = "rank"
			prio = 1
		elif text.contains("祈愿"):
			hkind = "harvest"
			prio = 2
		elif text.contains("贼乱"):
			hkind = "bandit"
			prio = 2
		elif text.contains("竣工") and (text.contains("Lv.2") or text.contains("Lv.3")):
			hkind = "build"
			prio = 3
		elif (text.contains("技巧研究") and text.contains("落成")) or (text.contains("能力研究") and text.contains("解锁")):
			hkind = "tech"
			prio = 3
		elif log_kind == "battle" and (text.contains("重创敌军") or text.contains("攻打") or text.contains("会心") or text.contains("连环引爆") or text.contains("火") or text.contains("摧毁") or text.contains("破坏") or text.contains("修筑")):
			hkind = "battle"
			prio = 4
		if hkind != "":
			var coords: Vector2i = _resolve_highlight_coords(text, state)
			candidates.append({
				"prio": prio,
				"idx": i,
				"kind": hkind,
				"text": text,
				"q": coords.x,
				"r": coords.y,
			})
	candidates.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		if int(a["prio"]) != int(b["prio"]):
			return int(a["prio"]) < int(b["prio"])
		return int(a["idx"]) < int(b["idx"])
	)
	var highlights: Array = []
	var limit: int = mini(8, candidates.size())
	for j in range(limit):
		var c: Dictionary = candidates[j]
		highlights.append({
			"kind": str(c["kind"]),
			"text": str(c["text"]),
			"q": int(c["q"]),
			"r": int(c["r"]),
		})
	return highlights

static func _resolve_highlight_coords(text: String, state: Dictionary) -> Vector2i:
	# 1. Settlement name match (prefer longest name to avoid substring collisions)
	var best_len: int = 0
	var best_pos: Vector2i = Vector2i(-1, -1)
	var settlements: Dictionary = state.get("settlements", {})
	for sid in settlements.keys():
		var s: Dictionary = settlements[sid]
		var sname: String = str(s.get("name", ""))
		if sname != "" and sname.length() > best_len and text.contains(sname):
			best_len = sname.length()
			best_pos = Vector2i(int(s.get("q", -1)), int(s.get("r", -1)))
	if best_pos.x >= 0:
		return best_pos

	# 2. Live unit officer name match
	var units: Dictionary = state.get("units", {})
	var officers: Dictionary = state.get("officers", {})
	for uid in units.keys():
		var u: Dictionary = units[uid]
		var oid: String = str(u.get("officer_id", ""))
		if oid != "" and officers.has(oid):
			var oname: String = str(officers[oid].get("name", ""))
			if oname != "" and oname.length() > best_len and text.contains(oname):
				best_len = oname.length()
				best_pos = Vector2i(int(u.get("q", -1)), int(u.get("r", -1)))
	if best_pos.x >= 0:
		return best_pos

	# 3. Explicit "(q,r)" coordinate pattern in text
	var lparen: int = text.find("(")
	while lparen >= 0:
		var rparen: int = text.find(")", lparen + 1)
		if rparen < 0:
			break
		var inner: String = text.substr(lparen + 1, rparen - lparen - 1)
		var parts: PackedStringArray = inner.split(",")
		if parts.size() == 2 and parts[0].strip_edges().is_valid_int() and parts[1].strip_edges().is_valid_int():
			var cq: int = int(parts[0].strip_edges())
			var cr: int = int(parts[1].strip_edges())
			if HexMath.in_bounds(cq, cr):
				return Vector2i(cq, cr)
		lparen = text.find("(", lparen + 1)

	# 4. Officer stationed city fallback
	for oid in officers.keys():
		var off: Dictionary = officers[oid]
		var oname: String = str(off.get("name", ""))
		var loc: String = str(off.get("location_id", ""))
		if oname != "" and loc != "" and settlements.has(loc) and oname.length() > best_len and text.contains(oname):
			var ls: Dictionary = settlements[loc]
			best_len = oname.length()
			best_pos = Vector2i(int(ls.get("q", -1)), int(ls.get("r", -1)))
	if best_pos.x >= 0:
		return best_pos

	# 5. Faction name -> first owned city (e.g. imperial rank promotion)
	var factions: Dictionary = state.get("factions", {})
	for fid in factions.keys():
		var fname: String = str(factions[fid].get("name", ""))
		if fname != "" and text.contains(fname):
			for sid in settlements.keys():
				var s: Dictionary = settlements[sid]
				if str(s.get("owner", "")) == str(fid) and str(s.get("kind", "")) == "city":
					return Vector2i(int(s.get("q", -1)), int(s.get("r", -1)))

	return Vector2i(-1, -1)

static func resolve_event(choice_id: String, state: Dictionary) -> Dictionary:
	var ev: Dictionary = state.get("active_event", {})
	if ev.is_empty():
		return {"ok": false, "msg": "当前无历史事件。"}
	var pf := str(state["player_faction"])
	var home_sid := ""
	for sid in state["settlements"].keys():
		if state["settlements"][sid]["owner"] == pf and state["settlements"][sid]["kind"] == "city":
			home_sid = sid
			break
	for ch in ev.get("choices", []):
		if str(ch["id"]) == choice_id:
			if home_sid != "":
				var s: Dictionary = state["settlements"][home_sid]
				s["gold"] = maxi(0, int(s["gold"]) - int(ch.get("gold_cost", 0)))
				s["food"] = maxi(0, int(s["food"]) + int(ch.get("food_gain", 0)) - int(ch.get("food_cost", 0)))
				s["troops"] = int(s["troops"]) + int(ch.get("troops_gain", 0))
				s["public_order"] = mini(100, int(s["public_order"]) + int(ch.get("order_gain", 0)))
				s["spirit"] = mini(120, int(s["spirit"]) + int(ch.get("spirit_gain", 0)))
			state["factions"][pf]["tp"] = int(state["factions"][pf]["tp"]) + int(ch.get("tp_gain", 0))
			if int(ch.get("relation_gain", 0)) > 0:
				for dk in state["diplomacy"].keys():
					if dk.contains(pf):
						state["diplomacy"][dk]["relation"] = mini(100, int(state["diplomacy"][dk]["relation"]) + int(ch["relation_gain"]))
			GameStateBuilder.add_log(state, "system", "历史事件【%s】抉择：%s！" % [ev["title"], ch["label"]])
			break
	state["active_event"] = {}
	return {"ok": true, "msg": "已颁行抉择！"}

static func _check_outcome(state: Dictionary, data: Dictionary) -> void:
	var pf := str(state["player_faction"])
	if str(state["mode"]) == "challenge":
		var ch: Dictionary = data["challenges_by_id"].get(str(state["challenge_id"]), {})
		var enemy_fac := str(ch.get("enemy_faction", ""))
		var p_units := 0
		var e_units := 0
		for uid in state["units"].keys():
			var u: Dictionary = state["units"][uid]
			if int(u["troops"]) <= 0:
				continue
			if u["faction"] == pf:
				p_units += 1
			elif u["faction"] == enemy_fac:
				e_units += 1
		var target_sid := str(ch.get("target_settlement", ""))
		var got_target: bool = target_sid != "" and state["settlements"].has(target_sid) and state["settlements"][target_sid]["owner"] == pf
		if e_units == 0 or got_target:
			state["outcome"] = "victory"
			state["outcome_reason"] = "恭喜主公通关决战称霸【%s】！" % state["challenge_name"]
			GameStateBuilder.emit_achievement(state, "challenge_win")
		elif p_units == 0:
			state["outcome"] = "defeat"
			state["outcome_reason"] = "我军全军覆没，挑战失败。"
		elif int(state["turn"]) > int(state["challenge_limit_xuns"]):
			state["outcome"] = "defeat"
			state["outcome_reason"] = "已超出限定旬数，挑战失败。"
		return

	# Campaign mode
	var p_cities := 0
	var e_cities := 0
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if s["kind"] != "city":
			continue
		if s["owner"] == pf:
			p_cities += 1
		elif s["owner"] != "":
			e_cities += 1
	if p_cities == 0:
		state["outcome"] = "defeat"
		state["outcome_reason"] = "最后一座城池沦陷，霸业终结。"
	elif e_cities == 0:
		state["outcome"] = "victory"
		state["outcome_reason"] = "天下归心，四海一统！主公成就千秋帝业！"
		GameStateBuilder.emit_achievement(state, "unifier")
		if not bool(state.get("cheat_used", false)):
			GameStateBuilder.emit_achievement(state, "orthodox_sage")
