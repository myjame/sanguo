class_name DuelEngine
extends RefCounted

## 交互式武将单挑状态机（3格斗志槽、4种架势、必杀技、主副将最多3人车轮换人）

const STANCES: Dictionary = {
	"attack":  {"name": "重视攻击", "desc": "高伤害但防御略降"},
	"defense": {"name": "重视防御", "desc": "稳守减伤并蓄斗志"},
	"spirit":  {"name": "重视斗志", "desc": "快速积蓄斗志槽"},
	"special": {"name": "必杀一击", "desc": "消耗1格斗志发动必杀"},
}

static func start_duel(atk_uid: String, def_uid: String, state: Dictionary, data: Dictionary) -> Dictionary:
	if not state["units"].has(atk_uid) or not state["units"].has(def_uid):
		return {"ok": false, "msg": "无效的部队。"}
	var au: Dictionary = state["units"][atk_uid]
	var du: Dictionary = state["units"][def_uid]
	var a_team := _build_team(au, state, data)
	var d_team := _build_team(du, state, data)
	var duel := {
		"atk_uid": atk_uid,
		"def_uid": def_uid,
		"atk_team": a_team,
		"def_team": d_team,
		"atk_idx": 0,
		"def_idx": 0,
		"atk_hp": 100,
		"def_hp": 100,
		"atk_spirit": 1,
		"def_spirit": 1,
		"round": 1,
		"finished": false,
		"winner": "", # "attacker" | "defender"
		"log": ["【阵前单挑】%s 纵马出阵，喝战 %s！" % [a_team[0]["name"], d_team[0]["name"]]],
	}
	state["active_duel"] = duel
	return {"ok": true, "duel": duel}

static func play_round(player_stance: String, state: Dictionary) -> Dictionary:
	var d: Dictionary = state.get("active_duel", {})
	if d.is_empty() or bool(d.get("finished", false)):
		return {"ok": false, "msg": "当前无进行中的单挑。"}
	var ai_choices := ["attack", "defense", "spirit"]
	if int(d["def_spirit"]) >= 1:
		ai_choices.append("special")
	var ai_stance := str(ai_choices[GameStateBuilder.next_rand(state) % ai_choices.size()])

	var ps := player_stance
	if ps == "special" and int(d["atk_spirit"]) < 1:
		ps = "attack"
	if ps == "special":
		d["atk_spirit"] = maxi(0, int(d["atk_spirit"]) - 1)
	if ai_stance == "special":
		d["def_spirit"] = maxi(0, int(d["def_spirit"]) - 1)

	var af: Dictionary = d["atk_team"][int(d["atk_idx"])]
	var df: Dictionary = d["def_team"][int(d["def_idx"])]
	var am := float(af["might"])
	var dm := float(df["might"])

	var atk_dmg := 0.0
	var def_dmg := 0.0

	match ps:
		"attack":
			atk_dmg = 16.0 + maxf(0.0, (am - dm) * 0.45)
			if ai_stance == "spirit":
				atk_dmg *= 1.35
		"defense":
			atk_dmg = 7.0
			d["atk_spirit"] = mini(3, int(d["atk_spirit"]) + 1)
		"spirit":
			atk_dmg = 5.0
			d["atk_spirit"] = mini(3, int(d["atk_spirit"]) + 2)
		"special":
			atk_dmg = 34.0 + maxf(0.0, (am - dm) * 0.55)

	match ai_stance:
		"attack":
			def_dmg = 16.0 + maxf(0.0, (dm - am) * 0.45)
			if ps == "spirit":
				def_dmg *= 1.35
		"defense":
			def_dmg = 7.0
			d["def_spirit"] = mini(3, int(d["def_spirit"]) + 1)
		"spirit":
			def_dmg = 5.0
			d["def_spirit"] = mini(3, int(d["def_spirit"]) + 2)
		"special":
			def_dmg = 32.0 + maxf(0.0, (dm - am) * 0.55)

	if ai_stance == "defense":
		atk_dmg *= 0.55
	if ps == "defense":
		def_dmg *= 0.55

	var i_ad := maxi(3, int(round(atk_dmg)))
	var i_dd := maxi(3, int(round(def_dmg)))
	d["def_hp"] = maxi(0, int(d["def_hp"]) - i_ad)
	d["atk_hp"] = maxi(0, int(d["atk_hp"]) - i_dd)

	var rlog := "第%d合：%s[%s] 对 %s[%s] → 敌−%d / 我−%d" % [
		int(d["round"]), af["name"], STANCES[ps]["name"], df["name"], STANCES[ai_stance]["name"], i_ad, i_dd
	]
	d["log"].append(rlog)
	d["round"] = int(d["round"]) + 1

	# Check knockout & relay
	if int(d["def_hp"]) <= 0:
		if int(d["def_idx"]) + 1 < d["def_team"].size():
			d["def_idx"] = int(d["def_idx"]) + 1
			d["def_hp"] = 100
			d["def_spirit"] = 1
			d["log"].append("敌将落马！副将 %s 策马补上！" % d["def_team"][int(d["def_idx"])]["name"])
		else:
			_finish_duel("attacker", state)
	elif int(d["atk_hp"]) <= 0:
		if int(d["atk_idx"]) + 1 < d["atk_team"].size():
			d["atk_idx"] = int(d["atk_idx"]) + 1
			d["atk_hp"] = 100
			d["atk_spirit"] = 1
			d["log"].append("我方退阵！副将 %s 接战！" % d["atk_team"][int(d["atk_idx"])]["name"])
		else:
			_finish_duel("defender", state)

	return {"ok": true, "duel": d}

static func switch_fighter(state: Dictionary) -> Dictionary:
	var d: Dictionary = state.get("active_duel", {})
	if d.is_empty() or bool(d.get("finished", false)):
		return {"ok": false, "msg": "无进行中的单挑。"}
	if int(d["atk_idx"]) + 1 >= d["atk_team"].size():
		return {"ok": false, "msg": "已无后备副将可换。"}
	d["atk_idx"] = int(d["atk_idx"]) + 1
	d["atk_hp"] = mini(100, int(d["atk_hp"]) + 35)
	d["log"].append("换将！%s 接替上阵！" % d["atk_team"][int(d["atk_idx"])]["name"])
	return {"ok": true, "duel": d}

static func _finish_duel(winner: String, state: Dictionary) -> void:
	var d: Dictionary = state["active_duel"]
	d["finished"] = true
	d["winner"] = winner
	var au: Dictionary = state["units"].get(str(d["atk_uid"]), {})
	var du: Dictionary = state["units"].get(str(d["def_uid"]), {})
	if winner == "attacker":
		d["log"].append("【单挑大捷！】敌军主将溃败，士气暴跌！")
		if not du.is_empty():
			du["spirit"] = maxi(0, int(du["spirit"]) - 40)
			du["troops"] = maxi(0, int(round(float(du["troops"]) * 0.65)))
			if int(du["troops"]) <= 0:
				CombatEngine._destroy_unit(str(du["id"]), state, str(au.get("faction", "")), true)
		if not au.is_empty():
			au["spirit"] = mini(120, int(au["spirit"]) + 20)
			state["factions"][au["faction"]]["tp"] = int(state["factions"][au["faction"]]["tp"]) + 60
		GameStateBuilder.add_log(state, "battle", "阵前单挑获胜！%s 大破敌将！" % d["atk_team"][0]["name"])
	else:
		d["log"].append("【单挑失利！】我军士气受损。")
		if not au.is_empty():
			au["spirit"] = maxi(0, int(au["spirit"]) - 35)
			au["troops"] = maxi(100, int(round(float(au["troops"]) * 0.78)))

static func _build_team(u: Dictionary, state: Dictionary, data: Dictionary) -> Array:
	var team: Array = []
	for off in SkillHooks.get_unit_officers(u, state):
		team.append({
			"id": str(off["id"]),
			"name": str(off["name"]),
			"might": SkillHooks.get_effective_stat(off, "might", data),
		})
	if team.is_empty():
		team.append({"id": "", "name": "校尉", "might": 60})
	return team
