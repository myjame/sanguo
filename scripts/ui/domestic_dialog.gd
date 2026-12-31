class_name DomesticDialog
extends DialogBase

## 城池内政与 PK「吸收合并」面板（用地格可视化、Lv.1->3 合并勾选、征兵/巡查/训练/兵装/输送/搜索）

signal state_changed

var sid: String
var state: Dictionary
var data: Dictionary
var _selected_plot_key: String = ""
var _building_opt: OptionButton
var _absorb_box: VBoxContainer
var _status_lbl: Label
var _plot_grid: GridContainer

func _init(p_sid: String, p_state: Dictionary, p_data: Dictionary) -> void:
	sid = p_sid
	state = p_state
	data = p_data
	var s: Dictionary = state["settlements"][sid]
	super._init("%s · 内政建设与吸收合并（%s）" % [s["name"], s["region"]], 920.0, 620.0)
	_build()

func _build() -> void:
	for c in body_vbox.get_children():
		c.queue_free()
	var s: Dictionary = state["settlements"][sid]
	var gold_in := DomesticEngine.calc_monthly_gold_income(sid, state, data)
	var food_in := DomesticEngine.calc_seasonal_food_income(sid, state, data)

	var sum := DialogBase.add_info(
		body_vbox,
		"金：%d (+%d/月)  |  粮：%d (+%d/季)  |  兵力：%d  |  气力：%d  |  治安：%d  |  耐久：%d/%d" % [
			int(s["gold"]), gold_in, int(s["food"]), food_in, int(s["troops"]), int(s["spirit"]),
			int(s["public_order"]), int(s["durability"]), int(s["max_durability"])
		],
		InkTheme.INK_DEEP, 15
	)
	sum.add_theme_color_override("font_color", InkTheme.CINNABAR)

	_status_lbl = DialogBase.add_info(body_vbox, "请选择下方城周用地格修建新设施；建造同类基础建筑时可勾选相邻同类设施吸收合并升阶（Lv.1→2→3）。", InkTheme.JADE, 14)

	# Quick domestic orders row
	var orders := HFlowContainer.new()
	orders.add_theme_constant_override("h_separation", 8)
	orders.add_theme_constant_override("v_separation", 6)
	body_vbox.add_child(orders)

	var add_btn := func(label: String, fn: Callable):
		var b := Button.new()
		b.text = label
		b.pressed.connect(func():
			GameStateBuilder.push_undo(state)
			var r: Dictionary = fn.call()
			SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
			_status_lbl.text = str(r.get("msg", ""))
			state_changed.emit()
			_build()
		)
		orders.add_child(b)

	add_btn.call("征兵 (300金/20AP)", func(): return DomesticEngine.recruit(sid, state, data))
	add_btn.call("巡查 (100金/10AP)", func(): return DomesticEngine.patrol(sid, state, data))
	add_btn.call("训练 (10AP)", func(): return DomesticEngine.train(sid, state, data))
	add_btn.call("搜索 (20AP)", func(): return DomesticEngine.search_city(sid, state, data))
	add_btn.call("锻枪", func(): return DomesticEngine.produce_equipment(sid, "spear", state, data))
	add_btn.call("锻戟", func(): return DomesticEngine.produce_equipment(sid, "halberd", state, data))
	add_btn.call("造弩", func(): return DomesticEngine.produce_equipment(sid, "bow", state, data))
	add_btn.call("育马", func(): return DomesticEngine.produce_equipment(sid, "horse", state, data))
	add_btn.call("造投石", func(): return DomesticEngine.produce_equipment(sid, "catapult", state, data))
	add_btn.call("购粮(200金)", func(): return DomesticEngine.trade_food(sid, true, 200, state))
	add_btn.call("售粮(1000粮)", func(): return DomesticEngine.trade_food(sid, false, 1000, state))

	body_vbox.add_child(HSeparator.new())
	var eq: Dictionary = s["equipment"]
	DialogBase.add_info(body_vbox, "兵装库存：枪%d / 戟%d / 弩%d / 马%d / 冲车%d / 井阑%d / 投石%d / 木兽%d / 战船%d" % [
		int(eq.get("spear", 0)), int(eq.get("halberd", 0)), int(eq.get("bow", 0)), int(eq.get("horse", 0)),
		int(eq.get("ram", 0)), int(eq.get("tower", 0)), int(eq.get("catapult", 0)), int(eq.get("juggernaut", 0)), int(eq.get("ships", 0))
	], InkTheme.INK_MUTED, 13)

	body_vbox.add_child(HSeparator.new())
	DialogBase.add_info(body_vbox, "城周内政用地格（共 %d 格）" % s.get("plot_coords", []).size(), InkTheme.INK_DEEP, 16)

	_plot_grid = GridContainer.new()
	_plot_grid.columns = 4
	_plot_grid.add_theme_constant_override("h_separation", 8)
	_plot_grid.add_theme_constant_override("v_separation", 8)
	body_vbox.add_child(_plot_grid)

	var plot_coords: Array = s.get("plot_coords", [])
	if _selected_plot_key == "" and plot_coords.size() > 0:
		_selected_plot_key = HexMath.key(int(plot_coords[0][0]), int(plot_coords[0][1]))

	for i in range(plot_coords.size()):
		var pc: Array = plot_coords[i]
		var pk := HexMath.key(int(pc[0]), int(pc[1]))
		var p: Dictionary = state["plots"][pk]
		var bkind := str(p["building"])
		var label := "[%d] 空地 (%d,%d)" % [i + 1, int(p["q"]), int(p["r"])]
		if bkind != "":
			var bname := str(DomesticEngine.BUILDINGS.get(bkind, {}).get("name", bkind))
			if int(p["build_xuns_left"]) > 0:
				label = "[%d] %s 筑(%d旬)" % [i + 1, bname, int(p["build_xuns_left"])]
			else:
				label = "[%d] %s Lv.%d" % [i + 1, bname, int(p["level"])]
		var pb := Button.new()
		pb.text = label
		pb.custom_minimum_size = Vector2(200, 38)
		if pk == _selected_plot_key:
			InkTheme.style_primary_button(pb)
		elif bkind in ["mint", "granary", "strategy_hall"]:
			InkTheme.style_jade_button(pb)
		var captured_pk := pk
		pb.pressed.connect(func():
			_selected_plot_key = captured_pk
			_build()
		)
		_plot_grid.add_child(pb)

	body_vbox.add_child(HSeparator.new())
	var build_row := HBoxContainer.new()
	build_row.add_theme_constant_override("separation", 10)
	body_vbox.add_child(build_row)
	var lbl := Label.new()
	lbl.text = "选中地块 %s → 拟建设施：" % _selected_plot_key
	build_row.add_child(lbl)

	_building_opt = OptionButton.new()
	var idx := 0
	for bk in DomesticEngine.BUILDINGS.keys():
		var bd: Dictionary = DomesticEngine.BUILDINGS[bk]
		_building_opt.add_item("%s (%d金/%d旬)" % [bd["name"], int(bd["cost"]), int(bd["xuns"])], idx)
		_building_opt.set_item_metadata(idx, bk)
		idx += 1
	_building_opt.item_selected.connect(func(_i): _refresh_merge_boxes())
	build_row.add_child(_building_opt)

	_absorb_box = VBoxContainer.new()
	body_vbox.add_child(_absorb_box)
	_refresh_merge_boxes()

	var act_row := HBoxContainer.new()
	act_row.add_theme_constant_override("separation", 10)
	body_vbox.add_child(act_row)

	var exec_b := Button.new()
	exec_b.text = "确认建造 / 吸收合并"
	InkTheme.style_primary_button(exec_b)
	exec_b.pressed.connect(func():
		var bk := str(_building_opt.get_item_metadata(_building_opt.selected))
		var absorbs: Array = []
		for ch in _absorb_box.get_children():
			if ch is CheckBox and (ch as CheckBox).button_pressed:
				absorbs.append(str(ch.get_meta("plot_key")))
		GameStateBuilder.push_undo(state)
		var r := DomesticEngine.build_or_merge(_selected_plot_key, bk, absorbs, state, data, false)
		SoundEngine.play("build" if bool(r["ok"]) else "click")
		state_changed.emit()
		_build()
		_status_lbl.text = str(r["msg"])
	)
	act_row.add_child(exec_b)

	var demo_b := Button.new()
	demo_b.text = "拆除选中地块"
	demo_b.pressed.connect(func():
		DomesticEngine.demolish(_selected_plot_key, state)
		state_changed.emit()
		_build()
	)
	act_row.add_child(demo_b)

func _refresh_merge_boxes() -> void:
	for c in _absorb_box.get_children():
		c.queue_free()
	var bk := str(_building_opt.get_item_metadata(_building_opt.selected))
	var bdef: Dictionary = DomesticEngine.BUILDINGS[bk]
	DialogBase.add_info(_absorb_box, "效果：" + str(bdef["desc"]), InkTheme.INK_MUTED, 13)
	var cands := DomesticEngine.get_merge_candidates(_selected_plot_key, bk, state)
	if cands.size() > 0:
		DialogBase.add_info(_absorb_box, "★ 检测到相邻同类可吸收合并设施（勾选最多2座直达 Lv.2 / Lv.3 并释放原空地）：", InkTheme.CINNABAR, 14)
		for ck in cands:
			var cp: Dictionary = state["plots"][ck]
			var cb := CheckBox.new()
			cb.text = "吸收 (%d,%d) %s Lv.%d" % [int(cp["q"]), int(cp["r"]), bdef["name"], int(cp["level"])]
			cb.set_meta("plot_key", ck)
			cb.button_pressed = true
			_absorb_box.add_child(cb)
