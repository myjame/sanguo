class_name GrowthEngine
extends RefCounted

## 8系32级技巧研究 & PK 4系60节点锁链能力研究与武将授印引擎

static func start_tech(faction_id: String, tech_id: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var fac: Dictionary = state["factions"].get(faction_id, {})
	if not data["techs_by_id"].has(tech_id):
		return {"ok": false, "msg": "未知技巧。"}
	if fac.get("unlocked_techs", []).has(tech_id):
		return {"ok": false, "msg": "该技巧已研究完毕。"}
	if fac.get("active_tech", {}).size() > 0:
		return {"ok": false, "msg": "已有正在进行的技巧研究。"}
	var td: Dictionary = data["techs_by_id"][tech_id]
	var prereq := str(td.get("prerequisite_id", ""))
	if prereq != "" and not fac.get("unlocked_techs", []).has(prereq):
		return {"ok": false, "msg": "需先完成前置技巧。"}
	var tp_cost := int(td["tp_cost"])
	var gold_cost := int(td["gold_cost"])
	if int(fac["tp"]) < tp_cost:
		return {"ok": false, "msg": "技巧P不足（需 %d）。" % tp_cost}
	if not _spend_faction_gold(faction_id, gold_cost, state):
		return {"ok": false, "msg": "势力资金不足（需 %d）。" % gold_cost}
	fac["tp"] = int(fac["tp"]) - tp_cost
	fac["active_tech"] = {"id": tech_id, "xuns_left": int(td["duration_xuns"])}
	GameStateBuilder.add_log(state, "system", "%s 开始研究技巧【%s】。" % [fac["name"], td["name"]])
	return {"ok": true, "msg": "开始研究【%s】（%d 旬）。" % [td["name"], int(td["duration_xuns"])]}

static func start_ability(faction_id: String, ability_id: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var fac: Dictionary = state["factions"].get(faction_id, {})
	if not data["ability_by_id"].has(ability_id):
		return {"ok": false, "msg": "未知能力研究节点。"}
	if fac.get("unlocked_abilities", {}).has(ability_id):
		return {"ok": false, "msg": "该能力已研究完成。"}
	if fac.get("active_ability", {}).size() > 0:
		return {"ok": false, "msg": "已有正在进行的能力研究。"}
	var ad: Dictionary = data["ability_by_id"][ability_id]
	var req := str(ad.get("requires", ""))
	if req != "" and not fac.get("unlocked_abilities", {}).has(req):
		return {"ok": false, "msg": "需先完成前置节点。"}
	var tp_cost := int(ad["tp_cost"])
	var gold_cost := int(ad["gold_cost"])
	if int(fac["tp"]) < tp_cost:
		return {"ok": false, "msg": "技巧P不足（需 %d）。" % tp_cost}
	if not _spend_faction_gold(faction_id, gold_cost, state):
		return {"ok": false, "msg": "势力资金不足（需 %d）。" % gold_cost}
	fac["tp"] = int(fac["tp"]) - tp_cost
	fac["active_ability"] = {"id": ability_id, "xuns_left": int(ad["duration_xuns"])}
	GameStateBuilder.add_log(state, "system", "%s 开始PK能力研究【%s】。" % [fac["name"], ad["name"]])
	return {"ok": true, "msg": "开始研究【%s】（%d 旬）。" % [ad["name"], int(ad["duration_xuns"])]}

static func grant_ability_to_officer(faction_id: String, ability_id: String, oid: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var fac: Dictionary = state["factions"].get(faction_id, {})
	var unlocked: Dictionary = fac.get("unlocked_abilities", {})
	if not unlocked.has(ability_id):
		return {"ok": false, "msg": "尚未研究完成该能力。"}
	var left := int(unlocked[ability_id])
	if left <= 0:
		return {"ok": false, "msg": "该能力的授印名额已用尽。"}
	if not state["officers"].has(oid):
		return {"ok": false, "msg": "武将不存在。"}
	var off: Dictionary = state["officers"][oid]
	if str(off["faction"]) != faction_id:
		return {"ok": false, "msg": "仅可授予麾下武将。"}
	var ad: Dictionary = data["ability_by_id"][ability_id]
	var rw: Dictionary = ad["reward"]
	match str(rw["kind"]):
		"stat":
			var st := str(rw["stat"])
			off["stats"][st] = mini(100, int(off["stats"][st]) + int(rw["amount"]))
		"aptitude":
			var br := str(rw["branch"])
			var order := ["C", "B", "A", "S"]
			var cur_i := order.find(str(off["aptitudes"].get(br, "C")))
			if cur_i < 3:
				off["aptitudes"][br] = order[cur_i + 1]
		"skill":
			var sk_id := str(rw["skill_id"])
			if str(off["skill_id"]) == "":
				off["skill_id"] = sk_id
			elif not off["extra_skills"].has(sk_id):
				off["extra_skills"].append(sk_id)
	unlocked[ability_id] = left - 1
	GameStateBuilder.add_log(state, "system", "【%s】获授【%s】！" % [off["name"], ad["name"]])
	return {"ok": true, "msg": "【%s】已获得【%s】！" % [off["name"], ad["name"]]}

static func process_research_xun(state: Dictionary, data: Dictionary) -> void:
	for fid in state["factions"].keys():
		var fac: Dictionary = state["factions"][fid]
		if not bool(fac.get("active", false)):
			continue
		var at: Dictionary = fac.get("active_tech", {})
		if at.size() > 0:
			at["xuns_left"] = int(at["xuns_left"]) - 1
			if int(at["xuns_left"]) <= 0:
				var tid := str(at["id"])
				if not fac["unlocked_techs"].has(tid):
					fac["unlocked_techs"].append(tid)
				# Apply immediate wall boost if defense_3
				if tid == "defense_3":
					for sid in state["settlements"].keys():
						if state["settlements"][sid]["owner"] == fid:
							state["settlements"][sid]["max_durability"] = int(state["settlements"][sid]["max_durability"]) + 1500
							state["settlements"][sid]["durability"] = int(state["settlements"][sid]["durability"]) + 1500
				fac["active_tech"] = {}
				var tname := str(data["techs_by_id"].get(tid, {}).get("name", tid))
				GameStateBuilder.add_log(state, "system", "%s 技巧研究【%s】落成！" % [fac["name"], tname])

		var aa: Dictionary = fac.get("active_ability", {})
		if aa.size() > 0:
			aa["xuns_left"] = int(aa["xuns_left"]) - 1
			if int(aa["xuns_left"]) <= 0:
				var aid := str(aa["id"])
				var ad: Dictionary = data["ability_by_id"].get(aid, {})
				fac["unlocked_abilities"][aid] = int(ad.get("max_grants", 1))
				fac["active_ability"] = {}
				GameStateBuilder.add_log(state, "system", "%s PK能力研究【%s】解锁！可前往授印。" % [fac["name"], ad.get("name", aid)])

static func _spend_faction_gold(fid: String, amount: int, state: Dictionary) -> bool:
	var total := 0
	var cities: Array = []
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if s["owner"] == fid:
			total += int(s["gold"])
			cities.append(s)
	if total < amount:
		return false
	cities.sort_custom(func(a, b): return int(a["gold"]) > int(b["gold"]))
	var remain := amount
	for s in cities:
		var take := mini(int(s["gold"]), remain)
		s["gold"] = int(s["gold"]) - take
		remain -= take
		if remain <= 0:
			break
	return true
