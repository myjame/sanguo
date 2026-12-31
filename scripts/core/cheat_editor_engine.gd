class_name CheatEditorEngine
extends RefCounted

## 三层神策作弊体系 + PK 内置全能编辑器 API（所有修改均保证严格存档校验通过）

static func mark_cheat(state: Dictionary) -> void:
	state["cheat_used"] = true

static func add_all_cities_resources(gold: int, food: int, troops: int, state: Dictionary) -> String:
	mark_cheat(state)
	var pf := str(state["player_faction"])
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if s["owner"] == pf:
			s["gold"] = mini(9999999, int(s["gold"]) + gold)
			s["food"] = mini(9999999, int(s["food"]) + food)
			s["troops"] = mini(999999, int(s["troops"]) + troops)
			s["spirit"] = 120
			s["public_order"] = 100
			var eq: Dictionary = s["equipment"]
			for k in ["spear", "halberd", "bow", "horse"]:
				eq[k] = mini(999999, int(eq.get(k, 0)) + 20000)
			for k in ["ram", "tower", "catapult", "juggernaut", "ships"]:
				eq[k] = mini(999, int(eq.get(k, 0)) + 10)
	return "全境已补充金 +%d、粮 +%d、兵 +%d 与全套兵装！" % [gold, food, troops]

static func refill_ap_tp(tp_add: int, state: Dictionary) -> String:
	mark_cheat(state)
	var fac: Dictionary = state["factions"][state["player_faction"]]
	fac["ap"] = int(fac["max_ap"])
	fac["tp"] = mini(999999, int(fac["tp"]) + tp_add)
	return "行动力已回满，技巧P +%d！" % tp_add

static func unlock_all_techs(state: Dictionary, data: Dictionary) -> String:
	mark_cheat(state)
	var fac: Dictionary = state["factions"][state["player_faction"]]
	var arr: Array = []
	for t in data["techs"]:
		arr.append(str(t["id"]))
	fac["unlocked_techs"] = arr
	fac["active_tech"] = {}
	return "已解锁全部 8 系 32 级技巧！"

static func unlock_all_abilities(state: Dictionary, data: Dictionary) -> String:
	mark_cheat(state)
	var fac: Dictionary = state["factions"][state["player_faction"]]
	for a in data["ability_research"]:
		fac["unlocked_abilities"][str(a["id"])] = int(a.get("max_grants", 1))
	fac["active_ability"] = {}
	return "已解锁全部 60 项 PK 能力研究（名额全满）！"

static func max_city_plots(sid: String, state: Dictionary) -> String:
	mark_cheat(state)
	if not state["settlements"].has(sid):
		return "无效城池。"
	var s: Dictionary = state["settlements"][sid]
	for pc in s.get("plot_coords", []):
		var pk := HexMath.key(int(pc[0]), int(pc[1]))
		if state["plots"].has(pk) and str(state["plots"][pk]["building"]) != "":
			state["plots"][pk]["level"] = 3
			state["plots"][pk]["build_xuns_left"] = 0
	return "%s 全部已有建筑直达 Lv.3！" % s["name"]

static func capture_city(sid: String, state: Dictionary) -> String:
	mark_cheat(state)
	if not state["settlements"].has(sid):
		return "未找到据点：%s" % sid
	CombatEngine._capture_settlement(sid, str(state["player_faction"]), state)
	return "神策已接管 %s！" % state["settlements"][sid]["name"]

static func spawn_god_hero(hero_name: String, state: Dictionary) -> String:
	mark_cheat(state)
	var pf := str(state["player_faction"])
	var home := ""
	for sid in state["settlements"].keys():
		if state["settlements"][sid]["owner"] == pf and state["settlements"][sid]["kind"] == "city":
			home = sid
			break
	var oid := "custom-god-%d" % GameStateBuilder.next_rand(state)
	state["officers"][oid] = {
		"id": oid,
		"name": hero_name if hero_name != "" else "紫微星",
		"courtesy_name": "天枢",
		"born": 150,
		"died": 400,
		"affinity_value": int(state["factions"][pf]["affinity_value"]),
		"stats": {"leadership": 100, "might": 100, "intellect": 100, "politics": 100, "charisma": 100},
		"aptitudes": {"spear":"S","halberd":"S","bow":"S","cavalry":"S","siege":"S","navy":"S"},
		"skill_id": "bawang",
		"extra_skills": ["shensuan", "feijiang"],
		"personality": "bold",
		"loyalty_affinity": "high",
		"liked_ids": [],
		"disliked_ids": [],
		"sworn_group_id": "",
		"spouse_id": "",
		"faction": pf,
		"location_id": home,
		"in_unit_id": "",
		"captured_by": "",
		"loyalty": 100,
		"injury": 0,
		"alive": true,
		"acted": false,
		"treasure_id": "",
	}
	return "天降神将【%s】已投效帐下（五维全100/全S/霸王+神算+飞将）！" % state["officers"][oid]["name"]

static func buff_unit(uid: String, mode: String, state: Dictionary) -> String:
	mark_cheat(state)
	if not state["units"].has(uid):
		return "请先选中部队。"
	var u: Dictionary = state["units"][uid]
	match mode:
		"spirit":
			u["spirit"] = 120
			return "气力已满 120！"
		"troops":
			u["troops"] = mini(int(u["max_troops"]) + 5000, int(u["troops"]) + 5000)
			u["max_troops"] = maxi(int(u["max_troops"]), int(u["troops"]))
			return "神兵援护 +5000！"
		"food":
			u["food"] = int(u["food"]) + 30000
			return "军粮补足 +30000！"
		"calm":
			u["status"] = ""
			u["status_xuns"] = 0
			u["moved"] = false
			u["acted"] = false
			return "已解除异常并重置行动力！"
		"crush":
			if u["faction"] != state["player_faction"]:
				CombatEngine._destroy_unit(uid, state, str(state["player_faction"]), true)
				return "神策破敌！选中敌军已溃灭！"
			return "仅可对敌军使用一键溃灭。"
		"stun":
			u["status"] = "stun"
			u["status_xuns"] = 3
			return "敌军已陷入 3 旬眩晕！"
	return "未知神策。"

static func pacify_all(state: Dictionary) -> String:
	mark_cheat(state)
	var pf := str(state["player_faction"])
	for fid in state["factions"].keys():
		if fid != pf and bool(state["factions"][fid].get("active", false)):
			DiplomacyCorpsEngine.set_alliance(pf, fid, 36, state)
	return "四海盟好！已与全部存续势力缔结 36 月同盟。"

static func win_immediately(state: Dictionary) -> String:
	mark_cheat(state)
	state["outcome"] = "victory"
	state["outcome_reason"] = "神策推演：天下归心，一统九州！"
	return "已达成一统天下！"

# --- PK Built-in Editor setters ---
static func edit_officer(oid: String, updates: Dictionary, state: Dictionary) -> bool:
	if not state["officers"].has(oid):
		return false
	mark_cheat(state)
	var off: Dictionary = state["officers"][oid]
	for k in ["leadership", "might", "intellect", "politics", "charisma"]:
		if updates.has(k):
			off["stats"][k] = clampi(int(updates[k]), 1, 100)
	if updates.has("skill_id"):
		off["skill_id"] = str(updates["skill_id"])
	if updates.has("loyalty"):
		off["loyalty"] = clampi(int(updates["loyalty"]), 0, 100)
	if updates.has("faction"):
		off["faction"] = str(updates["faction"])
	return true

static func edit_settlement(sid: String, updates: Dictionary, state: Dictionary) -> bool:
	if not state["settlements"].has(sid):
		return false
	mark_cheat(state)
	var s: Dictionary = state["settlements"][sid]
	for k in ["gold", "food", "troops", "durability", "public_order", "spirit"]:
		if updates.has(k):
			s[k] = maxi(0, int(updates[k]))
	return true

# --- Command console parser (3rd layer cheat) ---
static func run_console_command(raw_cmd: String, state: Dictionary, data: Dictionary) -> String:
	var cmd := raw_cmd.strip_edges()
	if cmd == "":
		return "请输入命令（输入 help 查看全部命令）。"
	var parts := cmd.split(" ", false)
	var verb := parts[0].to_lower()
	var arg := parts[1] if parts.size() > 1 else ""
	match verb:
		"help":
			return "可用命令: gold <n> | food <n> | troops <n> | tp <n> | ap | unlock_techs | unlock_abilities | spawn_hero <名> | capture <城id> | pacify | win"
		"gold":
			return add_all_cities_resources(int(arg) if arg != "" else 50000, 0, 0, state)
		"food":
			return add_all_cities_resources(0, int(arg) if arg != "" else 100000, 0, state)
		"troops":
			return add_all_cities_resources(0, 0, int(arg) if arg != "" else 50000, state)
		"tp":
			return refill_ap_tp(int(arg) if arg != "" else 5000, state)
		"ap":
			return refill_ap_tp(0, state)
		"unlock_techs":
			return unlock_all_techs(state, data)
		"unlock_abilities":
			return unlock_all_abilities(state, data)
		"spawn_hero":
			return spawn_god_hero(arg if arg != "" else "紫微星", state)
		"capture":
			return capture_city(arg, state)
		"pacify":
			return pacify_all(state)
		"win":
			return win_immediately(state)
		_:
			return "未知命令：%s（输入 help 查看帮助）" % verb
