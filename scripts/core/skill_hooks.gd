class_name SkillHooks
extends RefCounted

## 68 种 RTK11 PK 唯一特技钩子汇总（支持 1 主将 + 最多 2 副将特技完美叠加）

static func get_unit_officers(unit: Dictionary, state: Dictionary) -> Array:
	var out: Array = []
	var main_id := str(unit.get("officer_id", ""))
	if main_id != "" and state["officers"].has(main_id):
		out.append(state["officers"][main_id])
	for sid in unit.get("sub_officer_ids", []):
		if str(sid) != "" and state["officers"].has(sid):
			out.append(state["officers"][sid])
	return out

static func get_effective_stat(officer: Dictionary, stat_key: String, data: Dictionary) -> int:
	var base := int(officer.get("stats", {}).get(stat_key, 50))
	var bonus := 0
	var tid := str(officer.get("treasure_id", ""))
	if tid != "" and data.get("treasures_by_id", {}).has(tid):
		bonus += int(data["treasures_by_id"][tid].get("stats", {}).get(stat_key, 0))
	var injured := int(officer.get("injury", 0))
	var penalty := injured * 6
	return clampi(base + bonus - penalty, 1, 120)

static func get_unit_stat(unit: Dictionary, stat_key: String, state: Dictionary, data: Dictionary) -> int:
	var best := 1
	for off in get_unit_officers(unit, state):
		var v := get_effective_stat(off, stat_key, data)
		if v > best:
			best = v
	return best

static func get_unit_skill_ids(unit: Dictionary, state: Dictionary) -> Array[String]:
	var ids: Array[String] = []
	for off in get_unit_officers(unit, state):
		var sid := str(off.get("skill_id", ""))
		if sid != "" and not ids.has(sid):
			ids.append(sid)
		for extra_sid in off.get("extra_skills", []):
			var es := str(extra_sid)
			if es != "" and not ids.has(es):
				ids.append(es)
	return ids

static func get_unit_hooks(unit: Dictionary, state: Dictionary, data: Dictionary) -> Dictionary:
	var merged: Dictionary = {
		"ignore_zoc": false,
		"navy_ignore_zoc": false,
		"move_bonus": 0,
		"navy_move_bonus": 0,
		"all_crit": false,
		"crit_if_might_higher": false,
		"crit_branches": [],
		"crit_branch_might": [],
		"attack_bonus": 0.0,
		"navy_attack_bonus": 0.0,
		"siege_bonus": 0.0,
		"siege_range_bonus": 0,
		"branch_bonus": {},
		"double_attack_chance": 0.0,
		"drain_spirit": 0,
		"normal_attack_crit": false,
		"kill_spirit": 0,
		"cavalry_stun": false,
		"injure_bonus": 0.0,
		"tp_mult": 1.0,
		"phys_dmg_mult": 1.0,
		"fire_dmg_mult": 1.0,
		"dmg_taken_mult": 1.0,
		"immune_flank": false,
		"low_troops_guard": false,
		"immune_trap": false,
		"strat_sure_if_int_higher": false,
		"immune_strat": false,
		"strat_crit": false,
		"strat_crit_bonus": 0.0,
		"strat_vs_high_int": 0.0,
		"counter_if_int_higher": false,
		"fire_dmg_bonus": 0.0,
		"fire_rate_bonus": 0.0,
		"immune_fire": false,
		"fire_sure": false,
		"unlock_sorcery": false,
		"strat_spirit_cost": 10,
		"strat_chain": false,
		"reflect_strat": false,
		"strat_rate_bonus": 0.0,
		"immune_misinfo": false,
		"immune_stun": false,
		"assist_chance": 0.0,
		"prevent_injury": false,
		"spirit_regen": 0,
		"drum_bonus": 0,
		"capture_chance": 0.0,
		"lifesteal_ratio": 0.0,
	}
	var skills_by_id: Dictionary = data.get("skills_by_id", {})
	for sid in get_unit_skill_ids(unit, state):
		if not skills_by_id.has(sid):
			continue
		var hooks: Dictionary = skills_by_id[sid].get("hooks", {})
		for k in hooks.keys():
			var v: Variant = hooks[k]
			match k:
				"ignore_zoc", "navy_ignore_zoc", "all_crit", "crit_if_might_higher", "normal_attack_crit", \
				"cavalry_stun", "immune_flank", "low_troops_guard", "immune_trap", "strat_sure_if_int_higher", \
				"immune_strat", "strat_crit", "counter_if_int_higher", "immune_fire", "fire_sure", \
				"unlock_sorcery", "strat_chain", "reflect_strat", "immune_misinfo", "immune_stun", "prevent_injury":
					if bool(v):
						merged[k] = true
				"move_bonus", "navy_move_bonus", "siege_range_bonus", "drain_spirit", "kill_spirit", "spirit_regen", "drum_bonus":
					merged[k] = maxi(int(merged[k]), int(v))
				"attack_bonus", "navy_attack_bonus", "siege_bonus", "double_attack_chance", "injure_bonus", \
				"strat_crit_bonus", "strat_vs_high_int", "fire_dmg_bonus", "fire_rate_bonus", "strat_rate_bonus", \
				"assist_chance", "capture_chance", "lifesteal_ratio":
					merged[k] = float(merged[k]) + float(v)
				"tp_mult":
					merged[k] = maxf(float(merged[k]), float(v))
				"phys_dmg_mult", "fire_dmg_mult", "dmg_taken_mult":
					merged[k] = float(merged[k]) * float(v)
				"strat_spirit_cost":
					merged[k] = mini(int(merged[k]), int(v))
				"crit_branches":
					for b in v:
						if not merged["crit_branches"].has(b):
							merged["crit_branches"].append(b)
				"crit_branch_might":
					if not merged["crit_branch_might"].has(v):
						merged["crit_branch_might"].append(v)
				"branch_bonus":
					var bb: Dictionary = merged["branch_bonus"]
					for bk in v.keys():
						bb[bk] = float(bb.get(bk, 0.0)) + float(v[bk])
	return merged

static func settlement_has_skill(sid: String, skill_id: String, state: Dictionary) -> bool:
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		if str(off.get("location_id", "")) == sid and str(off.get("faction", "")) != "":
			if int(off.get("captured_by_len", 0)) == 0 and str(off.get("captured_by", "")) == "":
				if str(off.get("skill_id", "")) == skill_id or off.get("extra_skills", []).has(skill_id):
					return true
	return false
