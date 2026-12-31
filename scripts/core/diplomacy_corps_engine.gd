class_name DiplomacyCorpsEngine
extends RefCounted

## 外交（亲善/24月同盟/停战/破弃/劝降/赎俘）、官爵晋升、军团委任管理

static func dip_key(a: String, b: String) -> String:
	return (a + "|" + b) if a < b else (b + "|" + a)

static func get_dip(f1: String, f2: String, state: Dictionary) -> Dictionary:
	var k := dip_key(f1, f2)
	if not state["diplomacy"].has(k):
		state["diplomacy"][k] = {"relation": 45, "alliance_xuns": 0, "truce_xuns": 0}
	return state["diplomacy"][k]

static func improve_relation(f1: String, f2: String, state: Dictionary) -> Dictionary:
	if f1 == f2:
		return {"ok": false, "msg": "不能对自己亲善。"}
	var fac: Dictionary = state["factions"][f1]
	if int(fac["ap"]) < 20:
		return {"ok": false, "msg": "行动力不足（需 20）。"}
	if not GrowthEngine._spend_faction_gold(f1, 400, state):
		return {"ok": false, "msg": "金钱不足（需 400）。"}
	fac["ap"] = int(fac["ap"]) - 20
	var d := get_dip(f1, f2, state)
	var gain := 18 + (6 if DomesticEngine.faction_has_building(f1, "diplomacy_hall", state) else 0)
	d["relation"] = mini(100, int(d["relation"]) + gain)
	var msg := "%s 遣使亲善 %s，友好度升至 %d。" % [fac["name"], state["factions"][f2]["name"], int(d["relation"])]
	GameStateBuilder.add_log(state, "diplomacy", msg)
	return {"ok": true, "msg": msg}

static func set_alliance(f1: String, f2: String, months: int, state: Dictionary) -> void:
	var d := get_dip(f1, f2, state)
	d["alliance_xuns"] = months * 3
	d["relation"] = mini(100, int(d["relation"]) + 20)
	GameStateBuilder.add_log(state, "diplomacy", "%s 与 %s 缔结 %d 个月同盟！" % [state["factions"][f1]["name"], state["factions"][f2]["name"], months])

static func set_truce(f1: String, f2: String, months: int, state: Dictionary) -> void:
	var d := get_dip(f1, f2, state)
	d["truce_xuns"] = months * 3
	GameStateBuilder.add_log(state, "diplomacy", "%s 与 %s 达成 %d 个月停战！" % [state["factions"][f1]["name"], state["factions"][f2]["name"], months])

static func propose_alliance(f1: String, f2: String, state: Dictionary) -> Dictionary:
	var d := get_dip(f1, f2, state)
	var req := 50 if DomesticEngine.faction_has_building(f1, "diplomacy_hall", state) else 60
	if int(d["relation"]) < req:
		return {"ok": false, "msg": "友好度低于 %d，对方拒不结盟（可先亲善或舌战）。" % req}
	set_alliance(f1, f2, 24, state)
	return {"ok": true, "msg": "成功缔结 24 个月同盟！"}

static func propose_truce(f1: String, f2: String, state: Dictionary) -> Dictionary:
	if f1 == f2 or not state["factions"].has(f1) or not state["factions"].has(f2):
		return {"ok": false, "msg": "无效的外交对象。"}
	var d := get_dip(f1, f2, state)
	var req := 30 if DomesticEngine.faction_has_building(f1, "diplomacy_hall", state) else 40
	if int(d["relation"]) < req:
		return {"ok": false, "msg": "友好度低于 %d，对方拒不停战。" % req}
	set_truce(f1, f2, 18, state)
	return {"ok": true, "msg": "成功缔结 18 个月停战！"}

static func demand_surrender(f1: String, f2: String, state: Dictionary) -> Dictionary:
	if f1 == f2 or not state["factions"].has(f1) or not state["factions"].has(f2):
		return {"ok": false, "msg": "无效的外交对象。"}
	var f2_cities := 0
	var f1_troops := 0
	var f2_troops := 0
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if str(s["owner"]) == f1:
			f1_troops += int(s["troops"])
		elif str(s["owner"]) == f2:
			f2_troops += int(s["troops"])
			if str(s["kind"]) == "city":
				f2_cities += 1
	for uid in state["units"].keys():
		var u: Dictionary = state["units"][uid]
		if str(u["faction"]) == f1:
			f1_troops += int(u["troops"])
		elif str(u["faction"]) == f2:
			f2_troops += int(u["troops"])
	if f2_cities <= 0:
		return {"ok": false, "msg": "目标势力已无城池。"}
	if f2_cities > 2:
		return {"ok": false, "msg": "对方尚存 %d 座城池（需 ≤2 座方可劝降）。" % f2_cities}
	if float(f1_troops) < float(maxi(1, f2_troops)) * 2.5:
		return {"ok": false, "msg": "我方总兵力需达对方 2.5 倍以上（%d vs %d）。" % [f1_troops, f2_troops]}
	var d := get_dip(f1, f2, state)
	if int(d["relation"]) < 25:
		return {"ok": false, "msg": "友好度不足 25，对方誓死不降。"}

	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if str(s["owner"]) == f2:
			s["owner"] = f1
			s["corps_id"] = 1
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		if str(off["faction"]) == f2:
			off["faction"] = f1
			if str(off["captured_by"]) == f1:
				off["captured_by"] = ""
			off["loyalty"] = maxi(75, int(off["loyalty"]))
	for uid in state["units"].keys():
		var u: Dictionary = state["units"][uid]
		if str(u["faction"]) == f2:
			u["faction"] = f1
	state["factions"][f2]["active"] = false
	var msg := "【劝降大成！】%s 望风归附，全部据点与将领悉数收归麾下！" % state["factions"][f2]["name"]
	GameStateBuilder.add_log(state, "diplomacy", msg)
	return {"ok": true, "msg": msg}

static func request_reinforcements(f1: String, ally_f2: String, state: Dictionary) -> Dictionary:
	if f1 == ally_f2 or not state["factions"].has(f1) or not state["factions"].has(ally_f2):
		return {"ok": false, "msg": "无效的盟友。"}
	var d := get_dip(f1, ally_f2, state)
	if int(d.get("alliance_xuns", 0)) <= 0:
		return {"ok": false, "msg": "双方尚未缔结同盟，无法请援。"}
	var fac: Dictionary = state["factions"][f1]
	if int(fac["ap"]) < 20:
		return {"ok": false, "msg": "行动力不足（需 20）。"}
	var first_sid := ""
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if str(s["owner"]) == f1 and str(s["kind"]) == "city":
			first_sid = sid
			break
	if first_sid == "":
		return {"ok": false, "msg": "我方已无据点可接收援资。"}
	fac["ap"] = int(fac["ap"]) - 20
	var city: Dictionary = state["settlements"][first_sid]
	city["gold"] = int(city["gold"]) + 1500
	city["food"] = int(city["food"]) + 4000
	var msg := "盟友 %s 驰援 %s，赠予金钱 1500、粮草 4000！" % [state["factions"][ally_f2]["name"], city["name"]]
	GameStateBuilder.add_log(state, "diplomacy", msg)
	return {"ok": true, "msg": msg}

static func break_alliance(f1: String, f2: String, state: Dictionary) -> Dictionary:
	var d := get_dip(f1, f2, state)
	d["alliance_xuns"] = 0
	d["truce_xuns"] = 0
	d["relation"] = maxi(0, int(d["relation"]) - 35)
	return {"ok": true, "msg": "已破弃同盟，友好度大幅下降。"}

static func ransom_captive(oid: String, payer_faction: String, state: Dictionary) -> Dictionary:
	if not state["officers"].has(oid):
		return {"ok": false, "msg": "武将不存在。"}
	var off: Dictionary = state["officers"][oid]
	var captor := str(off.get("captured_by", ""))
	if captor == "":
		return {"ok": false, "msg": "该武将未被俘虏。"}
	var fee := 300 if DomesticEngine.faction_has_building(payer_faction, "seal_hall", state) else 500
	if not GrowthEngine._spend_faction_gold(payer_faction, fee, state):
		return {"ok": false, "msg": "资金不足（需 %d）。" % fee}
	off["captured_by"] = ""
	off["faction"] = payer_faction
	off["loyalty"] = 90
	for sid in state["settlements"].keys():
		if state["settlements"][sid]["owner"] == payer_faction:
			off["location_id"] = sid
			break
	var msg := "耗资 %d 金成功赎回【%s】！" % [fee, off["name"]]
	GameStateBuilder.add_log(state, "diplomacy", msg)
	return {"ok": true, "msg": msg}

static func promote_rank_check(faction_id: String, state: Dictionary) -> String:
	var fac: Dictionary = state["factions"].get(faction_id, {})
	var city_count := 0
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if s["kind"] == "city" and s["owner"] == faction_id:
			city_count += 1
	var tp := int(fac.get("tp", 0))
	var best_rank := "prefect"
	for r in GameStateBuilder.IMPERIAL_RANKS:
		if city_count >= int(r["min_cities"]) and tp >= int(r["min_tp"]):
			best_rank = str(r["id"])
	if best_rank != str(fac.get("imperial_rank", "prefect")):
		fac["imperial_rank"] = best_rank
		var rinfo := GameStateBuilder.get_rank_info(best_rank)
		fac["max_ap"] = int(rinfo["max_ap"])
		if faction_id == str(state.get("player_faction", "")) and best_rank in ["duke", "prince", "emperor"]:
			GameStateBuilder.emit_achievement(state, "imperial_rank")
		GameStateBuilder.add_log(state, "system", "天子诏封！%s 晋升【%s】（带兵上限 %d）！" % [fac["name"], rinfo["name"], int(rinfo["max_troops"])])
		return best_rank
	return ""

static func create_corps(corps_id: int, faction_id: String, policy: String, target_sid: String, city_ids: Array, state: Dictionary) -> Dictionary:
	if corps_id < 2 or corps_id > 4:
		return {"ok": false, "msg": "仅可设立第 2~4 军团。"}
	var clean_policy := policy if policy in ["develop", "supply", "attack"] else "develop"
	var k := str(corps_id)
	state["corps"][k] = {
		"id": corps_id,
		"faction": faction_id,
		"policy": clean_policy, # "attack" | "supply" | "develop"
		"target_sid": target_sid,
	}
	for sid in city_ids:
		if state["settlements"].has(sid) and state["settlements"][sid]["owner"] == faction_id:
			state["settlements"][sid]["corps_id"] = corps_id
	if faction_id == str(state.get("player_faction", "")):
		GameStateBuilder.emit_achievement(state, "corps_lord")
	GameStateBuilder.add_log(state, "system", "设立第 %d 军团（方针：%s），共托管 %d 座城池。" % [corps_id, clean_policy, city_ids.size()])
	return {"ok": true, "msg": "第 %d 军团已设立并自动托管。" % corps_id}

static func disband_corps(corps_id: int, faction_id: String, state: Dictionary) -> void:
	for sid in state["settlements"].keys():
		if state["settlements"][sid]["owner"] == faction_id and int(state["settlements"][sid]["corps_id"]) == corps_id:
			state["settlements"][sid]["corps_id"] = 1
	state["corps"].erase(str(corps_id))
