class_name AdvisorEngine
extends RefCounted

## 军师任命与进言、登庸成功率计算、都市计略成功率计算（纯规则内核，无 UI 依赖）

const MIN_ADVISOR_INT: int = 70

static func is_faction_leader(off: Dictionary, state: Dictionary) -> bool:
	var fid: String = str(off.get("faction", ""))
	if fid == "" or not state.get("factions", {}).has(fid):
		return false
	var fac: Dictionary = state["factions"][fid]
	var leader_name: String = str(fac.get("leader_name", ""))
	return leader_name != "" and str(off.get("name", "")) == leader_name

static func get_advisor(faction_id: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var factions: Dictionary = state.get("factions", {})
	if faction_id == "" or not factions.has(faction_id):
		return {}
	var fac: Dictionary = factions[faction_id]
	var officers: Dictionary = state.get("officers", {})
	var adv_id: String = str(fac.get("advisor_id", ""))
	if adv_id != "" and officers.has(adv_id):
		var designated: Dictionary = officers[adv_id]
		if str(designated.get("faction", "")) == faction_id \
			and bool(designated.get("alive", true)) \
			and str(designated.get("captured_by", "")) == "" \
			and SkillHooks.get_effective_stat(designated, "intellect", data) >= MIN_ADVISOR_INT:
			return designated

	# Fallback: auto-select living, uncaptured officer with highest intellect >= 70
	var best: Dictionary = {}
	var best_int: int = MIN_ADVISOR_INT - 1
	for oid in officers.keys():
		var off: Dictionary = officers[oid]
		if str(off.get("faction", "")) != faction_id:
			continue
		if not bool(off.get("alive", true)):
			continue
		if str(off.get("captured_by", "")) != "":
			continue
		var eff_int: int = SkillHooks.get_effective_stat(off, "intellect", data)
		if eff_int >= MIN_ADVISOR_INT and eff_int > best_int:
			best_int = eff_int
			best = off
	return best

static func appoint_advisor(faction_id: String, oid: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var factions: Dictionary = state.get("factions", {})
	var officers: Dictionary = state.get("officers", {})
	if faction_id == "" or not factions.has(faction_id):
		return {"ok": false, "msg": "无效的势力。"}
	if oid == "" or not officers.has(oid):
		return {"ok": false, "msg": "武将不存在。"}
	var off: Dictionary = officers[oid]
	if str(off.get("faction", "")) != faction_id:
		return {"ok": false, "msg": "仅可任命本势力麾下武将为军师。"}
	if not bool(off.get("alive", true)):
		return {"ok": false, "msg": "该武将已不在人世。"}
	if str(off.get("captured_by", "")) != "":
		return {"ok": false, "msg": "该武将正被敌军俘虏，无法任为军师。"}
	var eff_int: int = SkillHooks.get_effective_stat(off, "intellect", data)
	if eff_int < MIN_ADVISOR_INT:
		return {"ok": false, "msg": "【%s】智力不足 %d（当前 %d），难以胜任军师。" % [str(off.get("name", oid)), MIN_ADVISOR_INT, eff_int]}
	var fac: Dictionary = factions[faction_id]
	fac["advisor_id"] = oid
	var msg: String = "任命【%s】（智力 %d）为 %s 军师！" % [str(off.get("name", oid)), eff_int, str(fac.get("name", faction_id))]
	GameStateBuilder.add_log(state, "domestic", msg)
	return {"ok": true, "msg": msg}

static func advise_rate(faction_id: String, true_rate: float, action_label: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var adv: Dictionary = get_advisor(faction_id, state, data)
	var rate: float = clampf(true_rate, 0.0, 1.0)
	var est_pct: int = clampi(int(round(rate * 100.0)), 5, 99)
	var label: String = action_label if action_label != "" else "此举"
	if adv.is_empty():
		return {
			"advisor": {},
			"advisor_name": "无军师",
			"advisor_int": 0,
			"predicted_success": rate >= 0.55,
			"est_pct": est_pct,
			"quote": "当前尚未任命军师（需智力≥70武将）。",
			"accuracy": 0.0,
		}
	var adv_int: int = SkillHooks.get_effective_stat(adv, "intellect", data)
	var accuracy: float = 1.0 if adv_int >= 100 else clampf(0.55 + float(adv_int - 50) * 0.009, 0.55, 0.99)
	var predicted_success: bool = rate >= 0.55
	var quote: String = ""
	if rate >= 0.80:
		quote = "以某观之，此番%s水到渠成，必成无疑！（预估约 %d%%）" % [label, est_pct]
	elif rate >= 0.55:
		quote = "此番%s颇有胜算，主公果决行之，大有可为。（预估约 %d%%）" % [label, est_pct]
	elif rate >= 0.35:
		quote = "此番%s成败参半，还望主公三思而后行。（预估约 %d%%）" % [label, est_pct]
	else:
		quote = "眼下时机未至，此番%s恐难奏效，不如暂缓。（预估约 %d%%）" % [label, est_pct]
	return {
		"advisor": adv,
		"advisor_name": str(adv.get("name", "")),
		"advisor_int": adv_int,
		"predicted_success": predicted_success,
		"est_pct": est_pct,
		"quote": quote,
		"accuracy": accuracy,
	}

static func calc_employ_rate(city_sid: String, target_oid: String, state: Dictionary, data: Dictionary) -> float:
	var settlements: Dictionary = state.get("settlements", {})
	var officers: Dictionary = state.get("officers", {})
	var factions: Dictionary = state.get("factions", {})
	if not settlements.has(city_sid) or not officers.has(target_oid):
		return 0.05
	var s: Dictionary = settlements[city_sid]
	var fac_id: String = str(s.get("owner", ""))
	if fac_id == "" or not factions.has(fac_id):
		return 0.05
	var fac: Dictionary = factions[fac_id]
	var target: Dictionary = officers[target_oid]
	var target_fac: String = str(target.get("faction", ""))
	var cap_by: String = str(target.get("captured_by", ""))

	var base: float = 0.0
	if cap_by == fac_id:
		base = 0.52
	elif target_fac == "" and cap_by == "":
		base = 0.68
	elif target_fac != fac_id and cap_by == "":
		var loy: int = int(target.get("loyalty", 80))
		if loy >= 90:
			return 0.05
		base = 0.62 - float(loy - 50) * 0.012
	else:
		return 0.05

	# Best charisma among stationed officers in city_sid
	var best_cha: int = 55
	for oid in officers.keys():
		var off: Dictionary = officers[oid]
		if str(off.get("location_id", "")) == city_sid \
			and str(off.get("faction", "")) == fac_id \
			and str(off.get("captured_by", "")) == "" \
			and bool(off.get("alive", true)):
			var cha: int = SkillHooks.get_effective_stat(off, "charisma", data)
			if cha > best_cha:
				best_cha = cha
	base += float(best_cha - 65) * 0.005

	# Affinity distance on the 150-ring
	var a_target: int = int(target.get("affinity_value", 75))
	var a_fac: int = int(fac.get("affinity_value", 75))
	var diff: int = absi(a_target - a_fac)
	var ring_diff: int = mini(diff, 150 - diff)
	base += clampf(0.08 - float(ring_diff) * 0.003, -0.18, 0.08)

	# Seal hall bonus (符节台)
	if DomesticEngine.count_building_power(city_sid, "seal_hall", state) > 0:
		base += 0.14

	# Personal bonds with faction's living, uncaptured officers
	var has_bond: bool = false
	var has_dislike: bool = false
	var target_sworn: String = str(target.get("sworn_group_id", ""))
	var target_liked: Array = target.get("liked_ids", []) if target.get("liked_ids", null) is Array else []
	var target_disliked: Array = target.get("disliked_ids", []) if target.get("disliked_ids", null) is Array else []
	var target_spouse: String = str(target.get("spouse_id", ""))

	for oid in officers.keys():
		var o_str: String = str(oid)
		if o_str == target_oid:
			continue
		var off: Dictionary = officers[o_str]
		if str(off.get("faction", "")) != fac_id or not bool(off.get("alive", true)) or str(off.get("captured_by", "")) != "":
			continue
		var off_liked: Array = off.get("liked_ids", []) if off.get("liked_ids", null) is Array else []
		var off_disliked: Array = off.get("disliked_ids", []) if off.get("disliked_ids", null) is Array else []
		if off_liked.has(target_oid) or target_liked.has(o_str) \
			or str(off.get("spouse_id", "")) == target_oid or target_spouse == o_str \
			or (target_sworn != "" and str(off.get("sworn_group_id", "")) == target_sworn):
			has_bond = true
		if off_disliked.has(target_oid) or target_disliked.has(o_str):
			has_dislike = true

	if has_bond:
		base += 0.22
	if has_dislike:
		base -= 0.30

	return clampf(base, 0.05, 0.98)

static func calc_city_plot_rate(src_sid: String, target_sid: String, plot_kind: String, state: Dictionary, data: Dictionary) -> float:
	var settlements: Dictionary = state.get("settlements", {})
	if not settlements.has(src_sid) or not settlements.has(target_sid):
		return 0.15
	var base: float = 0.50
	match plot_kind:
		"rumor":
			base = 0.65
		"drive_tiger":
			base = 0.52
		"two_tigers":
			base = 0.55

	var src_owner: String = str(settlements[src_sid].get("owner", ""))
	var tgt_owner: String = str(settlements[target_sid].get("owner", ""))
	var src_int: int = _best_city_intellect(src_sid, src_owner, state, data)
	var tgt_int: int = _best_city_intellect(target_sid, tgt_owner, state, data)
	var rate: float = base + float(src_int - tgt_int) * 0.008
	if DomesticEngine.count_building_power(src_sid, "strategy_hall", state) > 0:
		rate += 0.12
	return clampf(rate, 0.15, 0.95)

static func _best_city_intellect(sid: String, owner_id: String, state: Dictionary, data: Dictionary) -> int:
	var best: int = 55
	var officers: Dictionary = state.get("officers", {})
	for oid in officers.keys():
		var off: Dictionary = officers[oid]
		if str(off.get("location_id", "")) == sid \
			and str(off.get("captured_by", "")) == "" \
			and bool(off.get("alive", true)):
			if owner_id != "" and str(off.get("faction", "")) != owner_id:
				continue
			var v: int = SkillHooks.get_effective_stat(off, "intellect", data)
			if v > best:
				best = v
	return best
