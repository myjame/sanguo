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
