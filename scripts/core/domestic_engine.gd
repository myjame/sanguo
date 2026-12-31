class_name DomesticEngine
extends RefCounted

## 内政用地建造、PK「吸收合并」(Lv.1->Lv.3)、造币厂/谷仓相邻光环、征兵/巡查/训练/兵装/输送/人事

const MERGEABLE_BUILDINGS: Array[String] = ["market", "farm", "barracks", "smithy", "stable"]

const BUILDINGS: Dictionary = {
	"market":        {"name": "市场",     "short": "市", "cost": 200, "xuns": 1, "mergeable": true,  "desc": "每月产出金钱；可吸收合并升至Lv.3，相邻造币厂×1.5"},
	"farm":          {"name": "农场",     "short": "农", "cost": 200, "xuns": 1, "mergeable": true,  "desc": "每季产出粮草；可吸收合并升至Lv.3，相邻谷仓×1.5"},
	"barracks":      {"name": "兵舍",     "short": "兵", "cost": 400, "xuns": 1, "mergeable": true,  "desc": "提升征兵效率；可吸收合并升至Lv.3"},
	"smithy":        {"name": "锻冶厂",   "short": "锻", "cost": 400, "xuns": 1, "mergeable": true,  "desc": "生产枪/戟/弩兵装；可吸收合并升至Lv.3"},
	"stable":        {"name": "厩舍",     "short": "厩", "cost": 400, "xuns": 1, "mergeable": true,  "desc": "生产军马；可吸收合并升至Lv.3"},
	"mint":          {"name": "造币厂",   "short": "币", "cost": 800, "xuns": 2, "mergeable": false, "desc": "相邻6格内全部市场金钱收入 ×1.5！"},
	"granary":       {"name": "谷仓",     "short": "仓", "cost": 800, "xuns": 2, "mergeable": false, "desc": "相邻6格内全部农场粮草收入 ×1.5！"},
	"grand_market":  {"name": "大市场",   "short": "大", "cost": 1000,"xuns": 2, "mergeable": false, "desc": "高额固定月金产出(+320)"},
	"fish_market":   {"name": "鱼市",     "short": "鱼", "cost": 600, "xuns": 1, "mergeable": false, "desc": "兼产金钱(+160/月)与粮草(+380/季)"},
	"black_market":  {"name": "黑市",     "short": "黑", "cost": 600, "xuns": 1, "mergeable": false, "desc": "城内商贸粮金兑换更划算且月增金(+140)"},
	"workshop":      {"name": "工房",     "short": "工", "cost": 800, "xuns": 2, "mergeable": false, "desc": "解锁制作冲车、井阑、投石、木兽"},
	"shipyard":      {"name": "造船厂",   "short": "船", "cost": 700, "xuns": 2, "mergeable": false, "desc": "加快水军船舰制造并增产战船"},
	"strategy_hall": {"name": "计略府",   "short": "计", "cost": 800, "xuns": 2, "mergeable": false, "desc": "周边己方部队计略成功率+12%"},
	"seal_hall":     {"name": "符节台",   "short": "符", "cost": 700, "xuns": 2, "mergeable": false, "desc": "降低城内俘虏逃跑率，加速敌将登庸"},
	"diplomacy_hall":{"name": "外交府",   "short": "交", "cost": 700, "xuns": 2, "mergeable": false, "desc": "势力外交亲善/同盟成功率大幅提升"},
	"talent_hall":   {"name": "人才府",   "short": "才", "cost": 700, "xuns": 2, "mergeable": false, "desc": "城内搜索发现在野人才与名宝概率提升"},
	"military_farm": {"name": "军屯农",   "short": "屯", "cost": 800, "xuns": 2, "mergeable": false, "desc": "每季兼产粮草(+520)并维持城内驻军补给"},
	"drill_ground":  {"name": "练兵所",   "short": "练", "cost": 600, "xuns": 1, "mergeable": false, "desc": "每次训练气力效果提高50%"},
}

static func get_merge_candidates(plot_key: String, building_kind: String, state: Dictionary) -> Array[String]:
	var out: Array[String] = []
	if not MERGEABLE_BUILDINGS.has(building_kind):
		return out
	if not state["plots"].has(plot_key):
		return out
	var plot: Dictionary = state["plots"][plot_key]
	var sid := str(plot["settlement_id"])
	for nb in HexMath.neighbors(int(plot["q"]), int(plot["r"])):
		var nk := HexMath.key(nb.x, nb.y)
		if nk == plot_key or not state["plots"].has(nk):
			continue
		var np: Dictionary = state["plots"][nk]
		if str(np["settlement_id"]) == sid and str(np["building"]) == building_kind and int(np["level"]) < 3 and int(np["build_xuns_left"]) == 0:
			out.append(nk)
	return out

static func build_or_merge(plot_key: String, building_kind: String, absorb_keys: Array, state: Dictionary, data: Dictionary, free_instant: bool = false) -> Dictionary:
	if not state["plots"].has(plot_key) or not BUILDINGS.has(building_kind):
		return {"ok": false, "msg": "无效的地块或设施。"}
	var plot: Dictionary = state["plots"][plot_key]
	var sid := str(plot["settlement_id"])
	var s: Dictionary = state["settlements"][sid]
	var fac: Dictionary = state["factions"].get(s["owner"], {})
	if s["owner"] == "":
		return {"ok": false, "msg": "无主城池无法修建。"}

	var bdef: Dictionary = BUILDINGS[building_kind]
	var cost := int(bdef["cost"])
	var is_merge := (absorb_keys.size() > 0 and MERGEABLE_BUILDINGS.has(building_kind))
	var current_same := (str(plot["building"]) == building_kind)
	if str(plot["building"]) != "" and not (current_same and is_merge):
		return {"ok": false, "msg": "该地块已有设施，请先拆除或选择同类吸收合并。"}

	var base_lv := int(plot["level"]) if current_same else 1
	var target_lv := base_lv
	var valid_absorbs: Array[String] = []
	if is_merge:
		var cands := get_merge_candidates(plot_key, building_kind, state)
		for ak in absorb_keys:
			var ks := str(ak)
			if cands.has(ks) and not valid_absorbs.has(ks):
				valid_absorbs.append(ks)
				if valid_absorbs.size() >= 2:
					break
		target_lv = mini(3, base_lv + valid_absorbs.size())

	if not free_instant:
		if int(s["gold"]) < cost:
			return {"ok": false, "msg": "城内金钱不足（需要 %d）。" % cost}
		if int(fac["ap"]) < 20:
			return {"ok": false, "msg": "行动力不足（需要 20）。"}
		s["gold"] = int(s["gold"]) - cost
		fac["ap"] = int(fac["ap"]) - 20

	# Free absorbed plots immediately (classic RTK11 PK absorption!)
	for ak in valid_absorbs:
		state["plots"][ak]["building"] = ""
		state["plots"][ak]["level"] = 0
		state["plots"][ak]["build_xuns_left"] = 0
		state["plots"][ak]["pending_building"] = ""
		state["plots"][ak]["pending_level"] = 0

	var xuns := int(bdef["xuns"])
	if free_instant:
		plot["building"] = building_kind
		plot["level"] = target_lv
		plot["build_xuns_left"] = 0
		plot["pending_building"] = ""
		plot["pending_level"] = 0
	else:
		plot["building"] = building_kind
		plot["level"] = base_lv
		plot["pending_building"] = building_kind
		plot["pending_level"] = target_lv
		plot["build_xuns_left"] = xuns

	var msg := ""
	if valid_absorbs.size() > 0:
		msg = "%s 吸收合并 %d 座相邻%s，将升至 Lv.%d！" % [s["name"], valid_absorbs.size(), bdef["name"], target_lv]
		if target_lv >= 3 and str(s["owner"]) == str(state.get("player_faction", "")):
			GameStateBuilder.emit_achievement(state, "merge_master")
	else:
		msg = "%s 动工兴建【%s】Lv.%d。" % [s["name"], bdef["name"], target_lv]
	GameStateBuilder.add_log(state, "domestic", msg)
	return {"ok": true, "msg": msg, "target_level": target_lv, "absorbed": valid_absorbs.size()}

static func demolish(plot_key: String, state: Dictionary) -> Dictionary:
	if not state["plots"].has(plot_key):
		return {"ok": false, "msg": "无效地块。"}
	var p: Dictionary = state["plots"][plot_key]
	if str(p["building"]) == "":
		return {"ok": false, "msg": "该地块已为空地。"}
	p["building"] = ""
	p["level"] = 0
	p["build_xuns_left"] = 0
	p["pending_building"] = ""
	p["pending_level"] = 0
	return {"ok": true, "msg": "已拆除设施并腾出空地。"}

static func has_adjacent_building(plot_key: String, building_kind: String, state: Dictionary) -> bool:
	if not state["plots"].has(plot_key):
		return false
	var p: Dictionary = state["plots"][plot_key]
	for nb in HexMath.neighbors(int(p["q"]), int(p["r"])):
		var nk := HexMath.key(nb.x, nb.y)
		if state["plots"].has(nk) and str(state["plots"][nk]["building"]) == building_kind and int(state["plots"][nk]["build_xuns_left"]) == 0:
			return true
	return false

static func calc_monthly_gold_income(sid: String, state: Dictionary, data: Dictionary) -> int:
	var s: Dictionary = state["settlements"][sid]
	var base := 220 if s["size"] == "large" else (150 if s["size"] == "medium" else 90)
	var sum := float(base)
	for pc in s.get("plot_coords", []):
		var pk := HexMath.key(int(pc[0]), int(pc[1]))
		if not state["plots"].has(pk):
			continue
		var p: Dictionary = state["plots"][pk]
		if int(p["build_xuns_left"]) > 0 or str(p["building"]) == "":
			continue
		var lv := int(p["level"])
		match str(p["building"]):
			"market":
				var val := 140.0 * (1.0 + 0.65 * float(lv - 1))
				if has_adjacent_building(pk, "mint", state):
					val *= 1.5
				sum += val
			"grand_market":
				sum += 320.0
			"fish_market":
				sum += 160.0
			"black_market":
				sum += 140.0
	if SkillHooks.settlement_has_skill(sid, "fuhao", state):
		sum *= 1.45
	var order_mult := 0.6 + 0.4 * (float(s["public_order"]) / 100.0)
	return int(round(sum * order_mult))

static func calc_seasonal_food_income(sid: String, state: Dictionary, data: Dictionary) -> int:
	var s: Dictionary = state["settlements"][sid]
	var base := 900 if s["size"] == "large" else (600 if s["size"] == "medium" else 350)
	var sum := float(base)
	for pc in s.get("plot_coords", []):
		var pk := HexMath.key(int(pc[0]), int(pc[1]))
		if not state["plots"].has(pk):
			continue
		var p: Dictionary = state["plots"][pk]
		if int(p["build_xuns_left"]) > 0 or str(p["building"]) == "":
			continue
		var lv := int(p["level"])
		match str(p["building"]):
			"farm":
				var val := 420.0 * (1.0 + 0.65 * float(lv - 1))
				if has_adjacent_building(pk, "granary", state):
					val *= 1.5
				sum += val
			"military_farm":
				sum += 520.0
			"fish_market":
				sum += 380.0
	if SkillHooks.settlement_has_skill(sid, "midao", state):
		sum *= 1.45
	var order_mult := 0.6 + 0.4 * (float(s["public_order"]) / 100.0)
	return int(round(sum * order_mult))

static func count_building_power(sid: String, building_kind: String, state: Dictionary) -> int:
	var s: Dictionary = state["settlements"][sid]
	var total := 0
	for pc in s.get("plot_coords", []):
		var pk := HexMath.key(int(pc[0]), int(pc[1]))
		if state["plots"].has(pk):
			var p: Dictionary = state["plots"][pk]
			if str(p["building"]) == building_kind and int(p["build_xuns_left"]) == 0:
				total += int(p["level"])
	return total

static func faction_has_building(faction_id: String, building_kind: String, state: Dictionary) -> bool:
	for sid in state.get("settlements", {}).keys():
		var s: Dictionary = state["settlements"][sid]
		if str(s.get("owner", "")) == faction_id and count_building_power(sid, building_kind, state) > 0:
			return true
	return false

static func recruit(sid: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var s: Dictionary = state["settlements"][sid]
	var fac: Dictionary = state["factions"][s["owner"]]
	if int(s["gold"]) < 300:
		return {"ok": false, "msg": "金钱不足（需 300）。"}
	if int(fac["ap"]) < 20:
		return {"ok": false, "msg": "行动力不足（需 20）。"}
	var barracks_pwr := maxi(1, count_building_power(sid, "barracks", state))
	var best_cha := _best_stat_in_city(sid, "charisma", state, data)
	var gained := int(round((700.0 + float(best_cha) * 14.0) * (1.0 + 0.25 * float(barracks_pwr - 1))))
	if SkillHooks.settlement_has_skill(sid, "mingsheng", state):
		gained = int(round(float(gained) * 1.35))
	s["gold"] = int(s["gold"]) - 300
	fac["ap"] = int(fac["ap"]) - 20
	s["troops"] = int(s["troops"]) + gained
	s["public_order"] = maxi(0, int(s["public_order"]) - 8)
	s["spirit"] = maxi(40, int(s["spirit"]) - 4)
	var msg := "%s 征募新兵 %d 人，治安降至 %d。" % [s["name"], gained, int(s["public_order"])]
	GameStateBuilder.add_log(state, "domestic", msg)
	return {"ok": true, "msg": msg, "gained": gained}

static func patrol(sid: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var s: Dictionary = state["settlements"][sid]
	var fac: Dictionary = state["factions"][s["owner"]]
	if int(s["gold"]) < 100:
		return {"ok": false, "msg": "金钱不足（需 100）。"}
	if int(fac["ap"]) < 10:
		return {"ok": false, "msg": "行动力不足（需 10）。"}
	var best_cha := _best_stat_in_city(sid, "charisma", state, data)
	var gain := clampi(8 + int(best_cha / 10), 8, 22)
	s["gold"] = int(s["gold"]) - 100
	fac["ap"] = int(fac["ap"]) - 10
	s["public_order"] = mini(100, int(s["public_order"]) + gain)
	var msg := "%s 巡查安民，治安提升 +%d（当前 %d）。" % [s["name"], gain, int(s["public_order"])]
	GameStateBuilder.add_log(state, "domestic", msg)
	return {"ok": true, "msg": msg, "gain": gain}

static func train(sid: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var s: Dictionary = state["settlements"][sid]
	var fac: Dictionary = state["factions"][s["owner"]]
	if int(fac["ap"]) < 10:
		return {"ok": false, "msg": "行动力不足（需 10）。"}
	var cap := 120 if fac.get("unlocked_techs", []).has("drill_1") else 100
	var best_lead := _best_stat_in_city(sid, "leadership", state, data)
	var gain := clampi(10 + int(best_lead / 10), 10, 22)
	if count_building_power(sid, "drill_ground", state) > 0:
		gain = int(round(float(gain) * 1.5))
	fac["ap"] = int(fac["ap"]) - 10
	s["spirit"] = mini(cap, int(s["spirit"]) + gain)
	var msg := "%s 操练三军，气力 +%d（当前 %d/%d）。" % [s["name"], gain, int(s["spirit"]), cap]
	GameStateBuilder.add_log(state, "domestic", msg)
	return {"ok": true, "msg": msg, "gain": gain}

static func produce_equipment(sid: String, eq_kind: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var s: Dictionary = state["settlements"][sid]
	var fac: Dictionary = state["factions"][s["owner"]]
	var cost := 300 if eq_kind in ["spear", "halberd", "bow", "horse"] else 800
	var has_workshop := count_building_power(sid, "workshop", state) > 0
	var has_faming := SkillHooks.settlement_has_skill(sid, "faming", state)
	var has_shipyard := count_building_power(sid, "shipyard", state) > 0
	var has_zaochuan := SkillHooks.settlement_has_skill(sid, "zaochuan", state)
	if eq_kind in ["ram", "tower", "catapult", "juggernaut"] and (has_workshop or has_faming):
		cost = int(round(float(cost) * 0.5))
	elif eq_kind == "ships" and (has_shipyard or has_zaochuan):
		cost = int(round(float(cost) * 0.5))
	if int(s["gold"]) < cost:
		return {"ok": false, "msg": "金钱不足（需 %d）。" % cost}
	if int(fac["ap"]) < 20:
		return {"ok": false, "msg": "行动力不足（需 20）。"}
	var best_pol := _best_stat_in_city(sid, "politics", state, data)
	var eq: Dictionary = s["equipment"]
	var msg := ""
	if eq_kind in ["spear", "halberd", "bow"]:
		var pwr := maxi(1, count_building_power(sid, "smithy", state))
		var amt := int(round((1500.0 + float(best_pol) * 20.0) * (1.0 + 0.25 * float(pwr - 1))))
		if SkillHooks.settlement_has_skill(sid, "nengli", state):
			amt = int(round(float(amt) * 1.35))
		eq[eq_kind] = int(eq.get(eq_kind, 0)) + amt
		msg = "%s 锻造兵装【%s】+%d。" % [s["name"], eq_kind, amt]
	elif eq_kind == "horse":
		var pwr := maxi(1, count_building_power(sid, "stable", state))
		var amt := int(round((1200.0 + float(best_pol) * 18.0) * (1.0 + 0.25 * float(pwr - 1))))
		if SkillHooks.settlement_has_skill(sid, "fanzhi", state):
			amt = int(round(float(amt) * 1.35))
		eq["horse"] = int(eq.get("horse", 0)) + amt
		msg = "%s 培育战马 +%d 匹。" % [s["name"], amt]
	elif eq_kind in ["ram", "tower", "catapult", "juggernaut"]:
		if eq_kind == "catapult" and not fac.get("unlocked_techs", []).has("invent_3"):
			return {"ok": false, "msg": "需先研发发明技巧【投石开发】。"}
		if eq_kind == "juggernaut" and not fac.get("unlocked_techs", []).has("fire_4"):
			return {"ok": false, "msg": "需先研发火攻技巧【木兽开发】。"}
		var siege_amt := 1 + (1 if has_faming else 0)
		eq[eq_kind] = int(eq.get(eq_kind, 0)) + siege_amt
		msg = "%s 工房造成攻城器械【%s】+%d。" % [s["name"], eq_kind, siege_amt]
	elif eq_kind == "ships":
		var ship_amt := 2 + (2 if has_shipyard else 0) + (1 if has_zaochuan else 0)
		eq["ships"] = int(eq.get("ships", 0)) + ship_amt
		msg = "%s 造船厂建成战船 +%d 艘。" % [s["name"], ship_amt]
	else:
		return {"ok": false, "msg": "未知兵装类型。"}
	s["gold"] = int(s["gold"]) - cost
	fac["ap"] = int(fac["ap"]) - 20
	GameStateBuilder.add_log(state, "domestic", msg)
	return {"ok": true, "msg": msg}

static func trade_food(sid: String, buy_food: bool, gold_or_food_amount: int, state: Dictionary) -> Dictionary:
	var s: Dictionary = state["settlements"][sid]
	var fac: Dictionary = state["factions"][s["owner"]]
	var has_black := count_building_power(sid, "black_market", state) > 0
	var rate := 5.5 if has_black else 4.2
	if buy_food:
		var cost := maxi(50, gold_or_food_amount)
		if int(s["gold"]) < cost:
			return {"ok": false, "msg": "金钱不足。"}
		var food_gain := int(round(float(cost) * rate))
		s["gold"] = int(s["gold"]) - cost
		s["food"] = int(s["food"]) + food_gain
		fac["ap"] = maxi(0, int(fac["ap"]) - 5)
		return {"ok": true, "msg": "%s 以 %d 金购入 %d 粮草。" % [s["name"], cost, food_gain]}
	else:
		var fcost := maxi(200, gold_or_food_amount)
		if int(s["food"]) < fcost:
			return {"ok": false, "msg": "粮草不足。"}
		var gold_gain := int(round(float(fcost) / (4.2 if has_black else 5.2)))
		s["food"] = int(s["food"]) - fcost
		s["gold"] = int(s["gold"]) + gold_gain
		fac["ap"] = maxi(0, int(fac["ap"]) - 5)
		return {"ok": true, "msg": "%s 售出 %d 粮草得 %d 金。" % [s["name"], fcost, gold_gain]}

static func dispatch_transport(from_sid: String, to_sid: String, gold: int, food: int, troops: int, state: Dictionary) -> Dictionary:
	var s: Dictionary = state["settlements"][from_sid]
	var dst: Dictionary = state["settlements"][to_sid]
	if s["owner"] == "" or s["owner"] != dst["owner"]:
		return {"ok": false, "msg": "仅可向己方据点输送物资。"}
	if int(s["gold"]) < gold or int(s["food"]) < food or int(s["troops"]) < troops:
		return {"ok": false, "msg": "源城物资不足。"}
	# Pick an available officer or free escort
	var officer_id := _pick_idle_officer(from_sid, state)
	var spawn := Vector2i(int(s["q"]), int(s["r"]))
	for nb in HexMath.neighbors(spawn.x, spawn.y):
		if not Pathfinder.is_blocked(nb.x, nb.y, str(s["owner"]), state):
			spawn = nb
			break
	s["gold"] = int(s["gold"]) - gold
	s["food"] = int(s["food"]) - food
	s["troops"] = int(s["troops"]) - troops
	var uid := "unit_%d" % int(state["next_unit_id"])
	state["next_unit_id"] = int(state["next_unit_id"]) + 1
	if officer_id != "":
		state["officers"][officer_id]["in_unit_id"] = uid
	state["units"][uid] = {
		"id": uid,
		"faction": str(s["owner"]),
		"officer_id": officer_id,
		"sub_officer_ids": [],
		"branch": "transport",
		"q": spawn.x,
		"r": spawn.y,
		"home_settlement_id": to_sid,
		"troops": maxi(500, troops),
		"max_troops": maxi(500, troops),
		"spirit": 80,
		"food": maxi(1000, int(round(float(troops) * 0.5))),
		"gold": 0,
		"moved": false,
		"acted": false,
		"status": "",
		"status_xuns": 0,
		"cargo": {"gold": gold, "food": food, "troops": troops, "target_sid": to_sid},
	}
	GameStateBuilder.add_log(state, "domestic", "%s 派出输送队前往 %s（金%d/粮%d/兵%d）。" % [s["name"], dst["name"], gold, food, troops])
	return {"ok": true, "msg": "输送队已出发！", "unit_id": uid}

static func search_city(sid: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var s: Dictionary = state["settlements"][sid]
	var fac: Dictionary = state["factions"][s["owner"]]
	if int(fac["ap"]) < 20:
		return {"ok": false, "msg": "行动力不足（需 20）。"}
	fac["ap"] = int(fac["ap"]) - 20
	var bonus := 0.18 if SkillHooks.settlement_has_skill(sid, "yanli", state) else 0.0
	if count_building_power(sid, "talent_hall", state) > 0:
		bonus += 0.22
	var roll := GameStateBuilder.rand_float(state)
	# Try discovering an unaffiliated alive officer
	if roll < 0.42 + bonus:
		for oid in state["officers"].keys():
			var off: Dictionary = state["officers"][oid]
			if bool(off["alive"]) and str(off["faction"]) == "" and str(off["captured_by"]) == "":
				off["faction"] = str(s["owner"])
				off["location_id"] = sid
				off["loyalty"] = 90
				var msg := "%s 搜索发现隐士【%s】，已礼聘入帐！" % [s["name"], off["name"]]
				GameStateBuilder.add_log(state, "domestic", msg)
				return {"ok": true, "msg": msg, "found_officer": oid}
	# Or discover gold / treasure
	if roll < 0.60 + bonus:
		var gold_found := 350 + (GameStateBuilder.next_rand(state) % 450)
		s["gold"] = int(s["gold"]) + gold_found
		var msg := "%s 搜索获赠豪族资助金钱 %d。" % [s["name"], gold_found]
		GameStateBuilder.add_log(state, "domestic", msg)
		return {"ok": true, "msg": msg}
	return {"ok": true, "msg": "%s 遍访四野，暂未发现奇才异宝。" % s["name"]}

static func reward_officer(oid: String, state: Dictionary) -> Dictionary:
	if not state["officers"].has(oid):
		return {"ok": false, "msg": "武将不存在。"}
	var off: Dictionary = state["officers"][oid]
	var sid := str(off.get("location_id", ""))
	if sid == "" or not state["settlements"].has(sid):
		return {"ok": false, "msg": "武将不在城中。"}
	var s: Dictionary = state["settlements"][sid]
	if int(s["gold"]) < 150:
		return {"ok": false, "msg": "城内金钱不足（需 150）。"}
	s["gold"] = int(s["gold"]) - 150
	off["loyalty"] = mini(100, int(off["loyalty"]) + 12)
	return {"ok": true, "msg": "赏赐【%s】后忠诚提升至 %d。" % [off["name"], int(off["loyalty"])]}

static func move_officer(oid: String, to_sid: String, state: Dictionary) -> Dictionary:
	if not state["officers"].has(oid) or not state["settlements"].has(to_sid):
		return {"ok": false, "msg": "无效的武将或城池。"}
	var off: Dictionary = state["officers"][oid]
	if str(off.get("in_unit_id", "")) != "":
		return {"ok": false, "msg": "该武将正在出征中。"}
	off["location_id"] = to_sid
	return {"ok": true, "msg": "【%s】已调任至 %s。" % [off["name"], state["settlements"][to_sid]["name"]]}

static func equip_treasure(oid: String, treasure_id: String, faction_id: String, state: Dictionary, data: Dictionary) -> Dictionary:
	if not state["officers"].has(oid) or not state["factions"].has(faction_id):
		return {"ok": false, "msg": "无效的武将或势力。"}
	if not data.get("treasures_by_id", {}).has(treasure_id):
		return {"ok": false, "msg": "未知的名宝。"}
	var off: Dictionary = state["officers"][oid]
	if str(off.get("faction", "")) != faction_id:
		return {"ok": false, "msg": "仅可赏赐麾下武将。"}
	var fac: Dictionary = state["factions"][faction_id]
	if not fac.has("treasury") or not (fac["treasury"] is Array):
		fac["treasury"] = []
	var vault: Array = fac["treasury"]
	var idx := vault.find(treasure_id)
	if idx < 0:
		return {"ok": false, "msg": "宝库中并无此名宝。"}
	vault.remove_at(idx)
	var old_tid := str(off.get("treasure_id", ""))
	if old_tid != "" and not vault.has(old_tid):
		vault.append(old_tid)
	off["treasure_id"] = treasure_id
	if faction_id == str(state.get("player_faction", "")):
		GameStateBuilder.emit_achievement(state, "treasure_lord")
	var tname := str(data["treasures_by_id"][treasure_id].get("name", treasure_id))
	var msg := "已将传世名宝【%s】赏赐予【%s】！" % [tname, off["name"]]
	GameStateBuilder.add_log(state, "domestic", msg)
	return {"ok": true, "msg": msg}

static func unequip_treasure(oid: String, state: Dictionary) -> Dictionary:
	if not state["officers"].has(oid):
		return {"ok": false, "msg": "武将不存在。"}
	var off: Dictionary = state["officers"][oid]
	var tid := str(off.get("treasure_id", ""))
	if tid == "":
		return {"ok": false, "msg": "该武将未佩带名宝。"}
	var fid := str(off.get("faction", ""))
	if fid != "" and state["factions"].has(fid):
		var fac: Dictionary = state["factions"][fid]
		if not fac.has("treasury") or not (fac["treasury"] is Array):
			fac["treasury"] = []
		if not fac["treasury"].has(tid):
			fac["treasury"].append(tid)
	off["treasure_id"] = ""
	var msg := "已收回【%s】佩带之名宝归入宝库。" % off["name"]
	GameStateBuilder.add_log(state, "domestic", msg)
	return {"ok": true, "msg": msg}

static func _best_stat_in_city(sid: String, stat_key: String, state: Dictionary, data: Dictionary) -> int:
	var best := 55
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		if str(off.get("location_id", "")) == sid and str(off.get("in_unit_id", "")) == "" and str(off.get("captured_by", "")) == "" and bool(off.get("alive", true)):
			var v := SkillHooks.get_effective_stat(off, stat_key, data)
			if v > best:
				best = v
	return best

static func _pick_idle_officer(sid: String, state: Dictionary) -> String:
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		if str(off.get("location_id", "")) == sid and str(off.get("in_unit_id", "")) == "" and str(off.get("captured_by", "")) == "" and bool(off.get("alive", true)):
			return oid
	return ""

static func employ_officer(city_sid: String, target_oid: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var settlements: Dictionary = state.get("settlements", {})
	var officers: Dictionary = state.get("officers", {})
	var factions: Dictionary = state.get("factions", {})
	if not settlements.has(city_sid) or not officers.has(target_oid):
		return {"ok": false, "success": false, "rate": 0.0, "msg": "无效的城池或目标武将。"}
	var s: Dictionary = settlements[city_sid]
	var fac_id: String = str(s.get("owner", ""))
	if fac_id == "" or not factions.has(fac_id):
		return {"ok": false, "success": false, "rate": 0.0, "msg": "无主城池无法登庸武将。"}
	var fac: Dictionary = factions[fac_id]
	var off: Dictionary = officers[target_oid]
	if not bool(off.get("alive", true)):
		return {"ok": false, "success": false, "rate": 0.0, "msg": "目标武将已不在人世。"}

	var off_fac: String = str(off.get("faction", ""))
	var cap_by: String = str(off.get("captured_by", ""))
	if cap_by != "" and cap_by != fac_id:
		return {"ok": false, "success": false, "rate": 0.0, "msg": "目标武将正被他国关押，无法登庸。"}
	if cap_by == "" and off_fac == fac_id:
		return {"ok": false, "success": false, "rate": 0.0, "msg": "该武将已在我方麾下。"}
	if cap_by == "" and off_fac != "":
		if AdvisorEngine.is_faction_leader(off, state):
			return {"ok": false, "success": false, "rate": 0.0, "msg": "一国君主岂可轻易挖角！"}
		if int(off.get("loyalty", 0)) >= 90:
			return {"ok": false, "success": false, "rate": 0.0, "msg": "【%s】忠诚高达 %d（需 <90），绝不背主。" % [str(off.get("name", target_oid)), int(off.get("loyalty", 0))]}

	if int(s["gold"]) < 100:
		return {"ok": false, "success": false, "rate": 0.0, "msg": "城内金钱不足（需 100）。"}
	if int(fac["ap"]) < 20:
		return {"ok": false, "success": false, "rate": 0.0, "msg": "行动力不足（需 20）。"}

	s["gold"] = int(s["gold"]) - 100
	fac["ap"] = int(fac["ap"]) - 20

	var rate: float = AdvisorEngine.calc_employ_rate(city_sid, target_oid, state, data)
	var success: bool = GameStateBuilder.rand_float(state) < rate
	var oname: String = str(off.get("name", target_oid))
	if success:
		if off_fac != "" and off_fac != fac_id and factions.has(off_fac):
			if str(factions[off_fac].get("advisor_id", "")) == target_oid:
				factions[off_fac]["advisor_id"] = ""
		off["faction"] = fac_id
		off["location_id"] = city_sid
		off["captured_by"] = ""
		off["in_unit_id"] = ""
		off["loyalty"] = 88
		var ok_msg: String = "%s 礼聘贤才【%s】大获成功！已归入 %s 麾下驻守 %s。" % [str(s["name"]), oname, str(fac["name"]), str(s["name"])]
		GameStateBuilder.add_log(state, "domestic", ok_msg)
		return {"ok": true, "success": true, "rate": rate, "msg": ok_msg}
	var fail_msg: String = "%s 遣使登庸【%s】未果（成功率 %d%%）。" % [str(s["name"]), oname, int(round(rate * 100.0))]
	GameStateBuilder.add_log(state, "domestic", fail_msg)
	return {"ok": true, "success": false, "rate": rate, "msg": fail_msg}

static func dispose_captive(oid: String, action: String, captor_faction: String, state: Dictionary) -> Dictionary:
	var officers: Dictionary = state.get("officers", {})
	var factions: Dictionary = state.get("factions", {})
	if not officers.has(oid):
		return {"ok": false, "msg": "武将不存在。"}
	var off: Dictionary = officers[oid]
	if captor_faction == "" or str(off.get("captured_by", "")) != captor_faction:
		return {"ok": false, "msg": "该武将并非我方关押的俘虏。"}

	var oname: String = str(off.get("name", oid))
	var orig_fac: String = str(off.get("faction", ""))
	if action == "release":
		off["captured_by"] = ""
		off["in_unit_id"] = ""
		var home_sid: String = ""
		if orig_fac != "" and factions.has(orig_fac):
			var settlements: Dictionary = state.get("settlements", {})
			for sid in settlements.keys():
				var sc: Dictionary = settlements[sid]
				if str(sc.get("owner", "")) == orig_fac:
					if str(sc.get("kind", "")) == "city":
						home_sid = str(sid)
						break
					if home_sid == "":
						home_sid = str(sid)
			off["location_id"] = home_sid
			if orig_fac != captor_faction:
				var d_rel: Dictionary = DiplomacyCorpsEngine.get_dip(captor_faction, orig_fac, state)
				d_rel["relation"] = mini(100, int(d_rel["relation"]) + 12)
		else:
			off["location_id"] = ""
		var rel_msg: String = "释放俘虏【%s】归返故主，双方友好度 +12。" % oname if (orig_fac != "" and factions.has(orig_fac)) else "释放俘虏【%s】恢复自由。" % oname
		GameStateBuilder.add_log(state, "diplomacy", rel_msg)
		return {"ok": true, "msg": rel_msg}
	elif action == "execute":
		off["alive"] = false
		off["captured_by"] = ""
		off["in_unit_id"] = ""
		off["location_id"] = ""
		if orig_fac != "" and factions.has(orig_fac):
			if str(factions[orig_fac].get("advisor_id", "")) == oid:
				factions[orig_fac]["advisor_id"] = ""
			if orig_fac != captor_faction:
				var d_ex: Dictionary = DiplomacyCorpsEngine.get_dip(captor_faction, orig_fac, state)
				d_ex["relation"] = maxi(0, int(d_ex["relation"]) - 25)
		var ex_msg: String = "已处决俘虏【%s】，其原势力深感震怒（友好度 -25）。" % oname if (orig_fac != "" and factions.has(orig_fac)) else "已处决俘虏【%s】。" % oname
		GameStateBuilder.add_log(state, "diplomacy", ex_msg)
		return {"ok": true, "msg": ex_msg}
	return {"ok": false, "msg": "未知的俘虏处置方式。"}

static func city_plot(src_sid: String, target_sid: String, plot_kind: String, second_faction_id: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var settlements: Dictionary = state.get("settlements", {})
	var factions: Dictionary = state.get("factions", {})
	if not settlements.has(src_sid) or not settlements.has(target_sid):
		return {"ok": false, "success": false, "rate": 0.0, "msg": "无效的源城或目标城池。"}
	var src: Dictionary = settlements[src_sid]
	var tgt: Dictionary = settlements[target_sid]
	var src_fac_id: String = str(src.get("owner", ""))
	var tgt_fac_id: String = str(tgt.get("owner", ""))
	if src_fac_id == "" or not factions.has(src_fac_id):
		return {"ok": false, "success": false, "rate": 0.0, "msg": "无主城池无法施展计略。"}
	if tgt_fac_id == "" or not factions.has(tgt_fac_id) or tgt_fac_id == src_fac_id:
		return {"ok": false, "success": false, "rate": 0.0, "msg": "目标必须为敌对势力城池。"}

	var gold_cost: int = 0
	match plot_kind:
		"rumor":
			gold_cost = 200
		"drive_tiger":
			gold_cost = 400
		"two_tigers":
			gold_cost = 400
			if second_faction_id == "" or not factions.has(second_faction_id) or second_faction_id == tgt_fac_id:
				return {"ok": false, "success": false, "rate": 0.0, "msg": "二虎竞食须指定另一合法第三方势力。"}
		_:
			return {"ok": false, "success": false, "rate": 0.0, "msg": "未知的都市计略类型。"}

	var fac: Dictionary = factions[src_fac_id]
	if int(src["gold"]) < gold_cost:
		return {"ok": false, "success": false, "rate": 0.0, "msg": "城内金钱不足（需 %d）。" % gold_cost}
	if int(fac["ap"]) < 20:
		return {"ok": false, "success": false, "rate": 0.0, "msg": "行动力不足（需 20）。"}

	src["gold"] = int(src["gold"]) - gold_cost
	fac["ap"] = int(fac["ap"]) - 20

	var rate: float = AdvisorEngine.calc_city_plot_rate(src_sid, target_sid, plot_kind, state, data)
	var success: bool = GameStateBuilder.rand_float(state) < rate
	var src_name: String = str(src["name"])
	var tgt_name: String = str(tgt["name"])
	if not success:
		var fail_msg: String = "%s 对 %s 施展计略【%s】被识破（成功率 %d%%）。" % [src_name, tgt_name, plot_kind, int(round(rate * 100.0))]
		GameStateBuilder.add_log(state, "diplomacy", fail_msg)
		return {"ok": true, "success": false, "rate": rate, "msg": fail_msg}

	var officers: Dictionary = state.get("officers", {})
	var msg: String = ""
	match plot_kind:
		"rumor":
			tgt["public_order"] = maxi(0, int(tgt["public_order"]) - 18)
			var affected: int = 0
			for oid in officers.keys():
				var off: Dictionary = officers[oid]
				if str(off.get("location_id", "")) == target_sid and str(off.get("faction", "")) == tgt_fac_id and str(off.get("captured_by", "")) == "" and bool(off.get("alive", true)):
					off["loyalty"] = maxi(0, int(off["loyalty"]) - 10)
					affected += 1
			msg = "【流言得手】%s 散布谣言，%s 治安 -18（现 %d），%d 名驻将忠诚 -10！" % [src_name, tgt_name, int(tgt["public_order"]), affected]
		"drive_tiger":
			var affected_dt: int = 0
			for oid in officers.keys():
				var off: Dictionary = officers[oid]
				if str(off.get("location_id", "")) == target_sid and str(off.get("faction", "")) == tgt_fac_id and str(off.get("captured_by", "")) == "" and bool(off.get("alive", true)):
					off["loyalty"] = maxi(0, int(off["loyalty"]) - 16)
					affected_dt += 1
			var lost_troops: int = int(round(float(int(tgt["troops"])) * 0.10))
			tgt["troops"] = maxi(0, int(tgt["troops"]) - lost_troops)
			tgt["spirit"] = maxi(0, int(tgt["spirit"]) - 12)
			msg = "【驱虎吞狼】%s 疑兵乱心，%s 折兵 %d、气力 -12，%d 名驻将忠诚 -16！" % [src_name, tgt_name, lost_troops, affected_dt]
		"two_tigers":
			var d: Dictionary = DiplomacyCorpsEngine.get_dip(tgt_fac_id, second_faction_id, state)
			d["relation"] = maxi(0, int(d["relation"]) - 25)
			d["truce_xuns"] = 0
			var tgt_fname: String = str(factions[tgt_fac_id]["name"])
			var sec_fname: String = str(factions[second_faction_id]["name"])
			msg = "【二虎竞食】离间奏效！%s 与 %s 友好度 -25（现 %d），停战破除！" % [tgt_fname, sec_fname, int(d["relation"])]
	GameStateBuilder.add_log(state, "diplomacy", msg)
	return {"ok": true, "success": true, "rate": rate, "msg": msg}

static func form_sworn_bond(oid_a: String, oid_b: String, bond_kind: String, state: Dictionary) -> Dictionary:
	var officers: Dictionary = state.get("officers", {})
	var factions: Dictionary = state.get("factions", {})
	if oid_a == oid_b or not officers.has(oid_a) or not officers.has(oid_b):
		return {"ok": false, "msg": "须选择两位不同的有效武将。"}
	if bond_kind != "sworn" and bond_kind != "marriage":
		return {"ok": false, "msg": "未知的羁绊类型。"}
	var off_a: Dictionary = officers[oid_a]
	var off_b: Dictionary = officers[oid_b]
	if not bool(off_a.get("alive", true)) or not bool(off_b.get("alive", true)):
		return {"ok": false, "msg": "仅可为在世武将结义或赐婚。"}
	if str(off_a.get("captured_by", "")) != "" or str(off_b.get("captured_by", "")) != "":
		return {"ok": false, "msg": "被俘武将无法结义或赐婚。"}
	var fac_id: String = str(off_a.get("faction", ""))
	if fac_id == "" or str(off_b.get("faction", "")) != fac_id or not factions.has(fac_id):
		return {"ok": false, "msg": "须为同势力麾下两将。"}
	if str(off_a.get("in_unit_id", "")) != "" or str(off_b.get("in_unit_id", "")) != "":
		return {"ok": false, "msg": "出征中的武将无法结义或赐婚。"}
	var loc_a: String = str(off_a.get("location_id", ""))
	if loc_a == "" or str(off_b.get("location_id", "")) != loc_a:
		return {"ok": false, "msg": "两将须驻守于同一城池。"}
	var fac: Dictionary = factions[fac_id]
	if int(fac["ap"]) < 20:
		return {"ok": false, "msg": "行动力不足（需 20）。"}

	fac["ap"] = int(fac["ap"]) - 20
	var name_a: String = str(off_a.get("name", oid_a))
	var name_b: String = str(off_b.get("name", oid_b))
	var msg: String = ""
	if bond_kind == "sworn":
		var gid: String = str(off_a.get("sworn_group_id", ""))
		if gid == "":
			gid = str(off_b.get("sworn_group_id", ""))
		if gid == "":
			gid = "sworn_" + oid_a
		off_a["sworn_group_id"] = gid
		off_b["sworn_group_id"] = gid
		off_a["loyalty"] = mini(100, int(off_a.get("loyalty", 0)) + 15)
		off_b["loyalty"] = mini(100, int(off_b.get("loyalty", 0)) + 15)
		msg = "【%s】与【%s】结为义兄弟！同生共死，双方忠诚 +15。" % [name_a, name_b]
	else:
		off_a["spouse_id"] = oid_b
		off_b["spouse_id"] = oid_a
		off_a["loyalty"] = mini(100, int(off_a.get("loyalty", 0)) + 20)
		off_b["loyalty"] = mini(100, int(off_b.get("loyalty", 0)) + 20)
		msg = "赐婚【%s】与【%s】喜结连理！双方忠诚 +20。" % [name_a, name_b]
	GameStateBuilder.add_log(state, "domestic", msg)
	return {"ok": true, "msg": msg}

