class_name MarchSetupDialog
extends DialogBase

## 1主将 + 最多2副将 出征编成弹窗（兵种适性、特技叠加、带兵上限、携粮旬数实时测算）

signal unit_launched(unit_id: String)

var sid: String
var state: Dictionary
var data: Dictionary

var _main_opt: OptionButton
var _sub1_opt: OptionButton
var _sub2_opt: OptionButton
var _branch_opt: OptionButton
var _troops_spin: SpinBox
var _food_spin: SpinBox
var _gold_spin: SpinBox
var _preview_lbl: Label

func _init(p_sid: String, p_state: Dictionary, p_data: Dictionary) -> void:
	sid = p_sid
	state = p_state
	data = p_data
	var s: Dictionary = state["settlements"][sid]
	super._init("%s · 出征编成（1主将 + 2副将 · 三特技叠加）" % s["name"], 760.0, 520.0)
	_build()

func _build() -> void:
	var s: Dictionary = state["settlements"][sid]
	var cap := GameStateBuilder.get_max_troops(str(s["owner"]), state)
	var idle: Array = []
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		if str(off["location_id"]) == sid and str(off["faction"]) == str(s["owner"]) and str(off["in_unit_id"]) == "" and str(off["captured_by"]) == "" and bool(off["alive"]):
			idle.append(off)
	idle.sort_custom(func(a, b): return int(a["stats"]["leadership"]) > int(b["stats"]["leadership"]))

	if idle.is_empty():
		DialogBase.add_info(body_vbox, "当前城池无空闲可出征武将。", InkTheme.CINNABAR, 16)
		return

	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 12)
	grid.add_theme_constant_override("v_separation", 10)
	body_vbox.add_child(grid)

	_main_opt = OptionButton.new()
	_sub1_opt = OptionButton.new()
	_sub2_opt = OptionButton.new()
	_sub1_opt.add_item("（无副将）", 0)
	_sub1_opt.set_item_metadata(0, "")
	_sub2_opt.add_item("（无副将）", 0)
	_sub2_opt.set_item_metadata(0, "")
	for i in range(idle.size()):
		var o: Dictionary = idle[i]
		var sk_name := str(data["skills_by_id"].get(str(o["skill_id"]), {}).get("name", "无"))
		var text := "%s  统%d 武%d 智%d [%s]" % [o["name"], int(o["stats"]["leadership"]), int(o["stats"]["might"]), int(o["stats"]["intellect"]), sk_name]
		_main_opt.add_item(text, i)
		_main_opt.set_item_metadata(i, str(o["id"]))
		_sub1_opt.add_item(text, i + 1)
		_sub1_opt.set_item_metadata(i + 1, str(o["id"]))
		_sub2_opt.add_item(text, i + 1)
		_sub2_opt.set_item_metadata(i + 1, str(o["id"]))

	_branch_opt = OptionButton.new()
	var brs := [["spear", "枪兵"], ["halberd", "戟兵"], ["bow", "弩兵"], ["cavalry", "骑兵"], ["siege", "攻城兵器"], ["navy", "水军"]]
	for i in range(brs.size()):
		_branch_opt.add_item(brs[i][1], i)
		_branch_opt.set_item_metadata(i, brs[i][0])

	_troops_spin = SpinBox.new()
	_troops_spin.min_value = 500
	_troops_spin.max_value = maxi(500, mini(int(s["troops"]), cap))
	_troops_spin.step = 500
	_troops_spin.value = mini(5000, int(_troops_spin.max_value))

	_food_spin = SpinBox.new()
	_food_spin.min_value = 1000
	_food_spin.max_value = maxi(1000, int(s["food"]))
	_food_spin.step = 1000
	_food_spin.value = mini(int(s["food"]), int(_troops_spin.value) * 2)

	_gold_spin = SpinBox.new()
	_gold_spin.min_value = 0
	_gold_spin.max_value = maxi(0, int(s["gold"]))
	_gold_spin.step = 100
	_gold_spin.value = mini(int(s["gold"]), 400)

	for pair in [["主将：", _main_opt], ["副将一：", _sub1_opt], ["副将二：", _sub2_opt], ["兵种：", _branch_opt], ["兵力（上限%d）：" % cap, _troops_spin], ["随军兵粮：", _food_spin], ["工程资金：", _gold_spin]]:
		var l := Label.new()
		l.text = pair[0]
		grid.add_child(l)
		grid.add_child(pair[1])

	_preview_lbl = DialogBase.add_info(body_vbox, "", InkTheme.JADE, 15)
	_main_opt.item_selected.connect(func(_i): _refresh_preview())
	_sub1_opt.item_selected.connect(func(_i): _refresh_preview())
	_sub2_opt.item_selected.connect(func(_i): _refresh_preview())
	_branch_opt.item_selected.connect(func(_i): _refresh_preview())
	_troops_spin.value_changed.connect(func(_v): _refresh_preview())
	_food_spin.value_changed.connect(func(_v): _refresh_preview())
	_refresh_preview()

	var go_btn := Button.new()
	go_btn.text = "击 鼓 出 征！"
	go_btn.custom_minimum_size = Vector2(0, 44)
	InkTheme.style_primary_button(go_btn)
	go_btn.pressed.connect(func():
		var m := str(_main_opt.get_item_metadata(_main_opt.selected))
		var subs := [str(_sub1_opt.get_item_metadata(_sub1_opt.selected)), str(_sub2_opt.get_item_metadata(_sub2_opt.selected))]
		var br := str(_branch_opt.get_item_metadata(_branch_opt.selected))
		GameStateBuilder.push_undo(state)
		var res := CombatEngine.launch_unit(sid, m, subs, br, int(_troops_spin.value), int(_food_spin.value), int(_gold_spin.value), state, data)
		if bool(res["ok"]):
			SoundEngine.play("march")
			unit_launched.emit(str(res["unit_id"]))
			closed.emit()
			queue_free()
		else:
			_preview_lbl.text = str(res["msg"])
	)
	body_vbox.add_child(go_btn)

func _refresh_preview() -> void:
	var br := str(_branch_opt.get_item_metadata(_branch_opt.selected))
	var m_oid := str(_main_opt.get_item_metadata(_main_opt.selected))
	var fake_u := {
		"officer_id": m_oid,
		"sub_officer_ids": [str(_sub1_opt.get_item_metadata(_sub1_opt.selected)), str(_sub2_opt.get_item_metadata(_sub2_opt.selected))],
		"branch": br,
	}
	var apt := CombatEngine.get_branch_aptitude(fake_u, state)
	var skills := SkillHooks.get_unit_skill_ids(fake_u, state)
	var sk_names: Array[String] = []
	for sk in skills:
		sk_names.append(str(data["skills_by_id"].get(sk, {}).get("name", sk)))
	var food_xuns := int(floor(_food_spin.value / maxf(50.0, _troops_spin.value * 0.08)))
	_preview_lbl.text = "协同兵种适性：%s  |  叠加特技：%s  |  预估可支撑约 %d 旬粮草" % [apt, "、".join(sk_names) if sk_names.size() > 0 else "无", food_xuns]
