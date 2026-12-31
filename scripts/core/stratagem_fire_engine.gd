class_name StratagemFireEngine
extends RefCounted

## 8 大计略 + 风向火海蔓延 + 火球/火焰种/业火种链式爆破引擎

const STRATAGEMS: Dictionary = {
	"fire":     {"name": "火计", "spirit": 10, "range": 2, "desc": "点燃目标格并灼伤敌军，可引爆火球/火种"},
	"extinguish":{"name": "灭火", "spirit": 10, "range": 2, "desc": "扑灭目标及相邻格火焰"},
	"misinfo":  {"name": "伪报", "spirit": 15, "range": 2, "desc": "令敌军失控撤退2旬"},
	"stun":     {"name": "扰乱", "spirit": 15, "range": 2, "desc": "令敌军眩晕无法行动与反击"},
	"calm":     {"name": "镇静", "spirit": 10, "range": 2, "desc": "解除友军眩晕与伪报状态"},
	"ambush":   {"name": "伏兵", "spirit": 15, "range": 2, "desc": "对森林/草地敌军发动奇袭并概率混乱"},
	"discord":  {"name": "内讧", "spirit": 20, "range": 2, "desc": "挑动敌军自相残杀造成兵力损失"},
	"lightning":{"name": "落雷", "spirit": 30, "range": 3, "desc": "【鬼门】引天雷重创目标与周边敌军"},
}

static func cast(caster_uid: String, strat_id: String, target_q: int, target_r: int, state: Dictionary, data: Dictionary) -> Dictionary:
	if not state["units"].has(caster_uid) or not STRATAGEMS.has(strat_id):
		return {"ok": false, "msg": "无效的计略。"}
	var u: Dictionary = state["units"][caster_uid]
	if bool(u.get("acted", false)):
		return {"ok": false, "msg": "本旬已行动完毕。"}
	var sd: Dictionary = STRATAGEMS[strat_id]
	var hooks := SkillHooks.get_unit_hooks(u, state, data)
	if strat_id == "lightning" and not bool(hooks.get("unlock_sorcery", false)):
		return {"ok": false, "msg": "施展【落雷】需拥有特技「鬼门」。"}

	var fac: Dictionary = state["factions"][u["faction"]]
	var max_r := int(sd["range"])
	if strat_id == "fire" and fac.get("unlocked_techs", []).has("fire_3"):
		max_r += 1
	if HexMath.distance(int(u["q"]), int(u["r"]), target_q, target_r) > max_r:
		return {"ok": false, "msg": "目标超出计略射程（%d 格）。" % max_r}

	var sp_cost := mini(int(sd["spirit"]), int(hooks.get("strat_spirit_cost", 10)))
	if int(u["spirit"]) < sp_cost:
		return {"ok": false, "msg": "气力不足（需 %d）。" % sp_cost}

	u["spirit"] = maxi(0, int(u["spirit"]) - sp_cost)
	u["acted"] = true
	u["moved"] = true

	if strat_id == "extinguish":
		var erased := 0
		for h in HexMath.hexes_in_range(target_q, target_r, 1, true):
			var k := HexMath.key(h.x, h.y)
			if state["fires"].has(k):
				state["fires"].erase(k)
				erased += 1
		return {"ok": true, "msg": "扑灭 %d 处烈焰。" % erased}

	var target_uid := CombatEngine._find_unit_at(target_q, target_r, state)
	var target_k := HexMath.key(target_q, target_r)

	if strat_id == "calm":
		if target_uid != "":
			var tu: Dictionary = state["units"][target_uid]
			tu["status"] = ""
			tu["status_xuns"] = 0
			return {"ok": true, "msg": "镇静安抚，%s 已恢复清明！" % CombatEngine._unit_name(tu, state)}
		return {"ok": false, "msg": "目标处没有己方部队。"}

	if strat_id == "fire":
		var fire_bonus := float(hooks.get("fire_dmg_bonus", 0.0))
		var is_orb: bool = state["facilities"].has(target_k) and str(state["facilities"][target_k]["kind"]) in ["fire_orb", "fire_seed", "inferno_orb"]
		if not is_orb and target_uid != "" and state["units"][target_uid]["faction"] != u["faction"]:
			var fdef: Dictionary = state["units"][target_uid]
			var fdh := SkillHooks.get_unit_hooks(fdef, state, data)
			var f_my_int := SkillHooks.get_unit_stat(u, "intellect", state, data)
			var f_def_int := SkillHooks.get_unit_stat(fdef, "intellect", state, data)
			if bool(fdh.get("immune_strat", false)):
				return {"ok": true, "msg": "%s 洞悉天机，火计被完全免疫！" % CombatEngine._unit_name(fdef, state), "resisted": true}
			var f_rate := 0.68 + float(f_my_int - f_def_int) * 0.015 + float(hooks.get("fire_rate_bonus", 0.0)) + float(hooks.get("strat_rate_bonus", 0.0))
			if f_def_int > f_my_int:
				f_rate += float(hooks.get("strat_vs_high_int", 0.0))
			if _has_strategy_hall_aura(int(u["q"]), int(u["r"]), str(u["faction"]), state):
				f_rate += 0.12
			if bool(hooks.get("fire_sure", false)) and f_my_int > f_def_int:
				f_rate = 1.0
			if GameStateBuilder.rand_float(state) > clampf(f_rate, 0.25, 1.0):
				return {"ok": true, "msg": "计略【火计】未能得手。", "resisted": true}
		var res := ignite_hex(target_q, target_r, str(u["faction"]), state, data, fire_bonus)
		if fac.get("unlocked_techs", []).has("fire_3"):
			for nb in HexMath.neighbors(target_q, target_r):
				if MapGenerator.is_flammable(state["terrain"], nb.x, nb.y):
					ignite_hex(nb.x, nb.y, str(u["faction"]), state, data, fire_bonus)
		fac["tp"] = int(fac["tp"]) + 20
		return res

	# Unit-targeted hostile stratagems
	if target_uid == "":
		return {"ok": false, "msg": "目标格无敌方部队。"}
	var def: Dictionary = state["units"][target_uid]
	if def["faction"] == u["faction"]:
		return {"ok": false, "msg": "不可对友军施展攻击计略。"}
	var dh := SkillHooks.get_unit_hooks(def, state, data)
	var my_int := SkillHooks.get_unit_stat(u, "intellect", state, data)
	var def_int := SkillHooks.get_unit_stat(def, "intellect", state, data)

	if bool(dh.get("immune_strat", false)):
		return {"ok": true, "msg": "%s 洞悉天机，计略被完全免疫！" % CombatEngine._unit_name(def, state), "resisted": true}
	if bool(dh.get("counter_if_int_higher", false)) and def_int > my_int:
		if bool(dh.get("reflect_strat", false)):
			u["status"] = "stun"
			u["status_xuns"] = 1
			return {"ok": true, "msg": "%s 反计成功！施法者反陷眩晕！" % CombatEngine._unit_name(def, state), "reflected": true}
		return {"ok": true, "msg": "%s 看破了我方计略！" % CombatEngine._unit_name(def, state), "resisted": true}

	var rate := 0.55 + float(my_int - def_int) * 0.015 + float(hooks.get("strat_rate_bonus", 0.0))
	if def_int > my_int:
		rate += float(hooks.get("strat_vs_high_int", 0.0))
	if _has_strategy_hall_aura(int(u["q"]), int(u["r"]), str(u["faction"]), state):
		rate += 0.12
	if my_int > def_int and bool(hooks.get("strat_sure_if_int_higher", false)):
		rate = 1.0
	if GameStateBuilder.rand_float(state) > clampf(rate, 0.25, 1.0):
		return {"ok": true, "msg": "计略【%s】未能得手。" % sd["name"], "resisted": true}

	var crit := bool(hooks.get("strat_crit", false)) or (my_int > def_int and GameStateBuilder.rand_float(state) < 0.25 + float(hooks.get("strat_crit_bonus", 0.0)))
	var dur := 2 if crit else 1
	var msg := ""

	match strat_id:
		"misinfo":
			if not bool(dh.get("immune_misinfo", false)):
				def["status"] = "misinfo"
				def["status_xuns"] = dur
				msg = "%s 伪报成功！敌军陷入混乱回撤！" % ("【神算暴击】" if crit else "")
			else:
				msg = "敌军纪律严明，免疫伪报。"
		"stun":
			if not bool(dh.get("immune_stun", false)):
				def["status"] = "stun"
				def["status_xuns"] = dur
				msg = "%s 扰乱成功！敌军眩晕 %d 旬！" % ["【神算暴击】" if crit else "", dur]
			else:
				msg = "敌军沉着冷静，免疫扰乱。"
		"ambush":
			var dmg := int(round((550.0 + float(my_int) * 8.0) * (1.35 if crit else 1.0)))
			def["troops"] = maxi(0, int(def["troops"]) - dmg)
			if not bool(dh.get("immune_stun", false)):
				def["status"] = "stun"
				def["status_xuns"] = 1
			msg = "伏兵奇袭！敌军损失 %d 人并动摇！" % dmg
		"discord":
			var dmg := int(round(float(def["troops"]) * (0.20 if crit else 0.14)))
			def["troops"] = maxi(0, int(def["troops"]) - dmg)
			def["spirit"] = maxi(0, int(def["spirit"]) - 15)
			msg = "内讧计成！敌军自损 %d 人！" % dmg
		"lightning":
			var dmg := int(round(1400.0 + float(my_int) * 14.0))
			def["troops"] = maxi(0, int(def["troops"]) - dmg)
			for nb in HexMath.neighbors(target_q, target_r):
				var euid := CombatEngine._find_unit_at(nb.x, nb.y, state)
				if euid != "" and state["units"][euid]["faction"] != u["faction"]:
					state["units"][euid]["troops"] = maxi(0, int(state["units"][euid]["troops"]) - int(dmg / 2))
			msg = "【鬼门落雷】天降神罚，主目标损失 %d 人！" % dmg

	if int(def["troops"]) <= 0:
		CombatEngine._destroy_unit(target_uid, state, str(u["faction"]), false)

	# Chain skill (连环)
	if bool(hooks.get("strat_chain", false)):
		for nb in HexMath.neighbors(target_q, target_r):
			var euid := CombatEngine._find_unit_at(nb.x, nb.y, state)
			if euid != "" and state["units"][euid]["faction"] != u["faction"] and str(state["units"][euid].get("status", "")) == "":
				state["units"][euid]["status"] = "stun"
				state["units"][euid]["status_xuns"] = 1
				msg += "【连环】波及邻队！"
				break

	fac["tp"] = int(fac["tp"]) + 25
	GameStateBuilder.add_log(state, "battle", msg)
	return {"ok": true, "msg": msg, "crit": crit}

static func _has_strategy_hall_aura(q: int, r: int, faction_id: String, state: Dictionary) -> bool:
	for pk in state.get("plots", {}).keys():
		var p: Dictionary = state["plots"][pk]
		if str(p.get("building", "")) != "strategy_hall" or int(p.get("build_xuns_left", 0)) > 0:
			continue
		var sid := str(p.get("settlement_id", ""))
		if not state["settlements"].has(sid) or str(state["settlements"][sid]["owner"]) != faction_id:
			continue
		if HexMath.distance(q, r, int(p["q"]), int(p["r"])) <= 5:
			return true
	return false

static func ignite_hex(q: int, r: int, owner_fac: String, state: Dictionary, data: Dictionary, extra_dmg_bonus: float = 0.0) -> Dictionary:
	var k := HexMath.key(q, r)
	# If tile holds a fire orb / fire seed / inferno orb -> CHAIN DETONATION!
	if state["facilities"].has(k) and str(state["facilities"][k]["kind"]) in ["fire_orb", "fire_seed", "inferno_orb"]:
		return detonate_fire_orb(q, r, owner_fac, state, data, extra_dmg_bonus)

	var dmg_mult := 1.0
	if state["factions"].has(owner_fac) and state["factions"][owner_fac].get("unlocked_techs", []).has("fire_1"):
		dmg_mult *= 1.35
	dmg_mult *= (1.0 + extra_dmg_bonus)
	state["fires"][k] = {"q": q, "r": r, "turns": 3, "owner": owner_fac}
	var uid := CombatEngine._find_unit_at(q, r, state)
	var dmg := 0
	if uid != "":
		var u: Dictionary = state["units"][uid]
		var uh := SkillHooks.get_unit_hooks(u, state, data)
		if not bool(uh.get("immune_fire", false)):
			dmg = int(round(520.0 * dmg_mult * float(uh.get("fire_dmg_mult", 1.0))))
			u["troops"] = maxi(0, int(u["troops"]) - dmg)
			u["spirit"] = maxi(0, int(u["spirit"]) - 8)
			if int(u["troops"]) <= 0:
				CombatEngine._destroy_unit(uid, state, owner_fac, false)
	var msg := "烈火点燃 (%d,%d)！%s" % [q, r, "灼伤敌军 %d！" % dmg if dmg > 0 else ""]
	return {"ok": true, "msg": msg, "damage": dmg}

static func detonate_fire_orb(start_q: int, start_r: int, owner_fac: String, state: Dictionary, data: Dictionary, extra_dmg_bonus: float = 0.0) -> Dictionary:
	var queue: Array[Vector2i] = [Vector2i(start_q, start_r)]
	var detonated: Dictionary = {}
	var total_dmg := 0
	var chain_count := 0

	while queue.size() > 0:
		var pos: Vector2i = queue.pop_front()
		var pk := HexMath.key(pos.x, pos.y)
		if detonated.has(pk):
			continue
		detonated[pk] = true
		var kind := "fire_orb"
		if state["facilities"].has(pk):
			kind = str(state["facilities"][pk]["kind"])
			state["facilities"].erase(pk)
		chain_count += 1
		var radius := 2 if kind == "inferno_orb" else 1
		var base_dmg := 1450.0 if kind == "inferno_orb" else 980.0
		if state["factions"].has(owner_fac) and state["factions"][owner_fac].get("unlocked_techs", []).has("fire_1"):
			base_dmg *= 1.35
		base_dmg *= (1.0 + extra_dmg_bonus)

		for h in HexMath.hexes_in_range(pos.x, pos.y, radius, true):
			var hk := HexMath.key(h.x, h.y)
			state["fires"][hk] = {"q": h.x, "r": h.y, "turns": 3, "owner": owner_fac}
			if state["facilities"].has(hk) and str(state["facilities"][hk]["kind"]) in ["fire_orb", "fire_seed", "inferno_orb"] and not detonated.has(hk):
				queue.append(h)
			var uid := CombatEngine._find_unit_at(h.x, h.y, state)
			if uid != "":
				var u: Dictionary = state["units"][uid]
				var uh := SkillHooks.get_unit_hooks(u, state, data)
				if not bool(uh.get("immune_fire", false)):
					var d := int(round(base_dmg * float(uh.get("fire_dmg_mult", 1.0))))
					u["troops"] = maxi(0, int(u["troops"]) - d)
					u["spirit"] = maxi(0, int(u["spirit"]) - 15)
					total_dmg += d
					if int(u["troops"]) <= 0:
						CombatEngine._destroy_unit(uid, state, owner_fac, false)

	if state["factions"].has(owner_fac):
		state["factions"][owner_fac]["tp"] = int(state["factions"][owner_fac]["tp"]) + 45 * chain_count
	if owner_fac == str(state.get("player_faction", "")):
		GameStateBuilder.emit_achievement(state, "inferno")
	var msg := "【连环火海！】引爆 %d 枚火种/业火球，累计烈焰杀伤 %d 人！" % [chain_count, total_dmg]
	GameStateBuilder.add_log(state, "battle", msg)
	return {"ok": true, "msg": msg, "chain_count": chain_count, "damage": total_dmg}

static func process_fires_xun(state: Dictionary, data: Dictionary) -> void:
	var wind := int(state.get("wind_dir", 0))
	var to_ignite: Array[Dictionary] = []
	var to_erase: Array[String] = []
	for k in state["fires"].keys():
		var fi: Dictionary = state["fires"][k]
		var q := int(fi["q"])
		var r := int(fi["r"])
		var owner := str(fi.get("owner", ""))
		# Burn unit standing on tile
		var uid := CombatEngine._find_unit_at(q, r, state)
		if uid != "":
			var u: Dictionary = state["units"][uid]
			var uh := SkillHooks.get_unit_hooks(u, state, data)
			if not bool(uh.get("immune_fire", false)) and not bool(uh.get("immune_trap", false)):
				var dmg := int(round(360.0 * float(uh.get("fire_dmg_mult", 1.0))))
				u["troops"] = maxi(0, int(u["troops"]) - dmg)
				if int(u["troops"]) <= 0:
					CombatEngine._destroy_unit(uid, state, owner, false)
		# Wind spread chance to downwind flammable neighbor
		var dw := HexMath.neighbor_in_dir(q, r, wind)
		if HexMath.in_bounds(dw.x, dw.y) and MapGenerator.is_flammable(state["terrain"], dw.x, dw.y):
			var dwk := HexMath.key(dw.x, dw.y)
			if not state["fires"].has(dwk) and GameStateBuilder.rand_float(state) < 0.30:
				to_ignite.append({"q": dw.x, "r": dw.y, "owner": owner})
		fi["turns"] = int(fi["turns"]) - 1
		if int(fi["turns"]) <= 0:
			to_erase.append(k)
	for ek in to_erase:
		state["fires"].erase(ek)
	for ni in to_ignite:
		state["fires"][HexMath.key(int(ni["q"]), int(ni["r"]))] = {"q": ni["q"], "r": ni["r"], "turns": 2, "owner": ni["owner"]}
