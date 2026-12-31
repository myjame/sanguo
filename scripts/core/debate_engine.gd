class_name DebateEngine
extends RefCounted

## 交互式文臣舌战状态机（3类话题×大中小牌、4张特殊牌大喝/诡辩/无视/镇静、愤怒狂暴3回合）

const TOPICS: Array[String] = ["道理", "时事", "故事"]
const SPECIALS: Dictionary = {
	"shout":  {"name": "大喝", "desc": "强行压制敌方普通牌并重击"},
	"sophist":{"name": "诡辩", "desc": "点数反转，小牌克大牌"},
	"ignore": {"name": "无视", "desc": "本回合免除一切损伤"},
	"calm":   {"name": "镇静", "desc": "熄灭敌方狂怒并回复心神"},
}

static func start_debate(player_oid: String, enemy_oid: String, context: String, target_faction: String, state: Dictionary, data: Dictionary) -> Dictionary:
	var po: Dictionary = state["officers"].get(player_oid, {"name": "使者", "stats": {"intellect": 75}})
	var eo: Dictionary = state["officers"].get(enemy_oid, {"name": "谋士", "stats": {"intellect": 72}})
	var p_int := SkillHooks.get_effective_stat(po, "intellect", data)
	var e_int := SkillHooks.get_effective_stat(eo, "intellect", data)
	var debate := {
		"player_oid": player_oid,
		"player_name": str(po["name"]),
		"player_int": p_int,
		"enemy_oid": enemy_oid,
		"enemy_name": str(eo["name"]),
		"enemy_int": e_int,
		"context": context, # "alliance" | "truce" | "employ"
		"target_faction": target_faction,
		"player_hp": 100,
		"enemy_hp": 100,
		"player_rage": 0,
		"enemy_rage": 0,
		"topic": TOPICS[0],
		"hand": _draw_hand(state),
		"round": 1,
		"finished": false,
		"winner": "",
		"log": ["【舌战群儒】%s（智%d）舌战 %s（智%d）！" % [po["name"], p_int, eo["name"], e_int]],
	}
	state["active_debate"] = debate
	return {"ok": true, "debate": debate}

static func play_card(card_index: int, state: Dictionary) -> Dictionary:
	var d: Dictionary = state.get("active_debate", {})
	if d.is_empty() or bool(d.get("finished", false)):
		return {"ok": false, "msg": "无进行中的舌战。"}
	var hand: Array = d["hand"]
	if card_index < 0 or card_index >= hand.size():
		return {"ok": false, "msg": "无效的牌。"}
	var card: Dictionary = hand[card_index]
	var enemy_power := 1 + (GameStateBuilder.next_rand(state) % 3) # 1..3
	var enemy_topic := TOPICS[GameStateBuilder.next_rand(state) % 3]
	var topic := str(d["topic"])

	var p_score := float(card.get("power", 2)) * 12.0 + float(d["player_int"]) * 0.25
	var e_score := float(enemy_power) * 12.0 + float(d["enemy_int"]) * 0.25
	if str(card.get("topic", "")) == topic:
		p_score *= 1.35
	if enemy_topic == topic:
		e_score *= 1.35
	if int(d["player_rage"]) >= 3:
		p_score *= 1.5
		d["player_rage"] = 0
	if int(d["enemy_rage"]) >= 3:
		e_score *= 1.5
		d["enemy_rage"] = 0

	var p_sp := str(card.get("special", ""))
	var log_line := ""
	if p_sp == "ignore":
		log_line = "第%d合：%s 淡然【无视】，化解敌方攻势！" % [int(d["round"]), d["player_name"]]
		d["player_rage"] = mini(3, int(d["player_rage"]) + 1)
	elif p_sp == "calm":
		d["enemy_rage"] = 0
		d["player_hp"] = mini(100, int(d["player_hp"]) + 14)
		log_line = "第%d合：%s 施展【镇静】，恢复心神+14！" % [int(d["round"]), d["player_name"]]
	elif p_sp == "shout":
		var dmg := maxi(16, int(round(p_score * 0.65)))
		d["enemy_hp"] = maxi(0, int(d["enemy_hp"]) - dmg)
		log_line = "第%d合：%s 厉声【大喝】！敌方心神 −%d！" % [int(d["round"]), d["player_name"], dmg]
	elif p_sp == "sophist":
		var dmg := maxi(18, int(round(absf(p_score - e_score) * 0.9 + 15.0)))
		d["enemy_hp"] = maxi(0, int(d["enemy_hp"]) - dmg)
		log_line = "第%d合：%s 妙用【诡辩】反客为主！敌方心神 −%d！" % [int(d["round"]), d["player_name"], dmg]
	else:
		if p_score >= e_score:
			var dmg := maxi(12, int(round((p_score - e_score) * 0.65 + 14.0)))
			d["enemy_hp"] = maxi(0, int(d["enemy_hp"]) - dmg)
			d["enemy_rage"] = mini(3, int(d["enemy_rage"]) + 1)
			log_line = "第%d合：%s [%s·%s] 压制敌论！敌−%d" % [int(d["round"]), d["player_name"], card["topic"], card["label"], dmg]
		else:
			var dmg := maxi(10, int(round((e_score - p_score) * 0.65 + 12.0)))
			d["player_hp"] = maxi(0, int(d["player_hp"]) - dmg)
			d["player_rage"] = mini(3, int(d["player_rage"]) + 1)
			log_line = "第%d合：敌方 [%s] 占优！我−%d" % [int(d["round"]), enemy_topic, dmg]

	d["log"].append(log_line)
	d["round"] = int(d["round"]) + 1
	d["topic"] = TOPICS[GameStateBuilder.next_rand(state) % 3]
	d["hand"] = _draw_hand(state)

	if int(d["enemy_hp"]) <= 0:
		_finish_debate("player", state)
	elif int(d["player_hp"]) <= 0:
		_finish_debate("enemy", state)

	return {"ok": true, "debate": d}

static func _finish_debate(winner: String, state: Dictionary) -> void:
	var d: Dictionary = state["active_debate"]
	d["finished"] = true
	d["winner"] = winner
	var pf := str(state["player_faction"])
	var tf := str(d["target_faction"])
	if winner == "player":
		d["log"].append("【舌战大捷！】%s 折服群儒！" % d["player_name"])
		if str(d["context"]) == "alliance" and tf != "":
			DiplomacyCorpsEngine.set_alliance(pf, tf, 24, state)
		elif str(d["context"]) == "truce" and tf != "":
			DiplomacyCorpsEngine.set_truce(pf, tf, 18, state)
		state["factions"][pf]["tp"] = int(state["factions"][pf]["tp"]) + 80
		GameStateBuilder.add_log(state, "diplomacy", "【舌战建功】%s 以三寸不烂之舌赢得交锋！" % d["player_name"])
	else:
		d["log"].append("【舌战惜败】未能说服对方。")

static func _draw_hand(state: Dictionary) -> Array:
	var out: Array = []
	var labels := ["小", "中", "大"]
	for i in range(4):
		var tp := TOPICS[GameStateBuilder.next_rand(state) % 3]
		var pw := 1 + (GameStateBuilder.next_rand(state) % 3)
		out.append({"topic": tp, "power": pw, "label": labels[pw - 1], "special": ""})
	var sp_keys := SPECIALS.keys()
	var spk := str(sp_keys[GameStateBuilder.next_rand(state) % sp_keys.size()])
	out.append({"topic": "奇", "power": 3, "label": SPECIALS[spk]["name"], "special": spk})
	return out
