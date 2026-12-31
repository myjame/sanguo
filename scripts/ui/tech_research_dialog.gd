class_name TechResearchDialog
extends DialogBase

## 8系32级技巧研究 & PK 4系60节点锁链能力研究与武将授印面板

signal state_changed

var state: Dictionary
var data: Dictionary
var _status: Label

func _init(p_state: Dictionary, p_data: Dictionary) -> void:
	state = p_state
	data = p_data
	var fac: Dictionary = state["factions"][state["player_faction"]]
	super._init("技巧研究与 PK 能力研究（当前技巧P：%d）" % int(fac["tp"]), 960.0, 640.0)
	_build()

func _build() -> void:
	for c in body_vbox.get_children():
		c.queue_free()
	var fid := str(state["player_faction"])
	var fac: Dictionary = state["factions"][fid]
	_status = DialogBase.add_info(body_vbox, "当前技巧P：%d  |  正在研究技巧：%s  |  正在研究能力：%s" % [
		int(fac["tp"]),
		str(data["techs_by_id"].get(str(fac.get("active_tech", {}).get("id", "")), {}).get("name", "无")),
		str(data["ability_by_id"].get(str(fac.get("active_ability", {}).get("id", "")), {}).get("name", "无")),
	], InkTheme.CINNABAR, 15)

	var tabs := TabContainer.new()
	tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	tabs.custom_minimum_size = Vector2(0, 500)
	body_vbox.add_child(tabs)

	# Tab 1: 8-Branch Tech Tree (32 techs)
	var tech_scroll := ScrollContainer.new()
	tech_scroll.name = "8系技巧树 (32项)"
	tabs.add_child(tech_scroll)
	var tv := VBoxContainer.new()
	tv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tv.add_theme_constant_override("separation", 8)
	tech_scroll.add_child(tv)

	for br in ["spear", "halberd", "bow", "cavalry", "drill", "invent", "defense", "fire"]:
		var items: Array = data["techs_by_branch"].get(br, [])
		if items.is_empty():
			continue
		DialogBase.add_info(tv, "【%s】" % str(items[0]["branch_name"]), InkTheme.INK_DEEP, 16)
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		tv.add_child(row)
		for t in items:
			var tid := str(t["id"])
			var unlocked: bool = fac["unlocked_techs"].has(tid)
			var prereq := str(t.get("prerequisite_id", ""))
			var can_start: bool = (not unlocked) and (prereq == "" or fac["unlocked_techs"].has(prereq)) and fac.get("active_tech", {}).is_empty()
			var b := Button.new()
			b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			b.custom_minimum_size = Vector2(0, 62)
			b.text = "%s Lv.%d\n%s\n%s" % [t["name"], int(t["level"]), "已解锁" if unlocked else ("%d金 / %dP" % [int(t["gold_cost"]), int(t["tp_cost"])]), t["summary"]]
			b.disabled = not can_start
			if unlocked:
				InkTheme.style_jade_button(b)
			b.pressed.connect(func():
				var r := GrowthEngine.start_tech(fid, tid, state, data)
				SoundEngine.play("seal" if bool(r["ok"]) else "click")
				state_changed.emit()
				_build()
				_status.text = str(r["msg"])
			)
			row.add_child(b)

	# Tab 2: PK Ability Research (60 chained nodes) & Grant
	var ab_scroll := ScrollContainer.new()
	ab_scroll.name = "PK能力研究与授印 (60项)"
	tabs.add_child(ab_scroll)
	var av := VBoxContainer.new()
	av.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	av.add_theme_constant_override("separation", 6)
	ab_scroll.add_child(av)

	var officer_opt := OptionButton.new()
	var my_offs: Array = []
	for oid in state["officers"].keys():
		var o: Dictionary = state["officers"][oid]
		if str(o["faction"]) == fid and bool(o["alive"]):
			my_offs.append(o)
	for i in range(my_offs.size()):
		officer_opt.add_item(str(my_offs[i]["name"]), i)
		officer_opt.set_item_metadata(i, str(my_offs[i]["id"]))
	var grant_bar := HBoxContainer.new()
	grant_bar.add_child(_mk_lbl("授印目标武将："))
	grant_bar.add_child(officer_opt)
	av.add_child(grant_bar)

	var grid := GridContainer.new()
	grid.columns = 3
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	av.add_child(grid)

	for a in data["ability_research"]:
		var aid := str(a["id"])
		var has_un: bool = fac.get("unlocked_abilities", {}).has(aid)
		var grants_left := int(fac.get("unlocked_abilities", {}).get(aid, 0))
		var req := str(a.get("requires", ""))
		var can_res: bool = (not has_un) and (req == "" or fac.get("unlocked_abilities", {}).has(req)) and fac.get("active_ability", {}).is_empty()
		var b := Button.new()
		b.custom_minimum_size = Vector2(280, 56)
		if has_un:
			b.text = "[%s] %s（余%d次授印）" % [a["branch_name"], a["name"], grants_left]
			b.disabled = (grants_left <= 0 or officer_opt.item_count == 0)
			InkTheme.style_jade_button(b)
			b.pressed.connect(func():
				var target_oid := str(officer_opt.get_item_metadata(officer_opt.selected))
				var r := GrowthEngine.grant_ability_to_officer(fid, aid, target_oid, state, data)
				SoundEngine.play("seal" if bool(r["ok"]) else "click")
				state_changed.emit()
				_build()
				_status.text = str(r["msg"])
			)
		else:
			b.text = "[%s] %s (%d金/%dP)" % [a["branch_name"], a["name"], int(a["gold_cost"]), int(a["tp_cost"])]
			b.disabled = not can_res
			b.pressed.connect(func():
				var r := GrowthEngine.start_ability(fid, aid, state, data)
				SoundEngine.play("seal" if bool(r["ok"]) else "click")
				state_changed.emit()
				_build()
				_status.text = str(r["msg"])
			)
		grid.add_child(b)

func _mk_lbl(txt: String) -> Label:
	var l := Label.new()
	l.text = txt
	return l
