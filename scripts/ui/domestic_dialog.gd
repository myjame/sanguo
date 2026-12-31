class_name DomesticDialog
extends DialogBase

## 城池内政 4 标签页综合面板（用地吸收合并 / 城政与兵装 / 输送队派发 / 人事与名宝）

signal state_changed
signal open_onmap_build(sid: String)

const EQ_LIST: Array = [
	{"key": "spear",      "label": "锻枪",   "name": "枪",   "cost": 300, "desc": "枪兵兵装"},
	{"key": "halberd",    "label": "锻戟",   "name": "戟",   "cost": 300, "desc": "戟兵兵装"},
	{"key": "bow",        "label": "造弩",   "name": "弩",   "cost": 300, "desc": "弩兵兵装"},
	{"key": "horse",      "label": "育马",   "name": "马",   "cost": 300, "desc": "骑兵军马"},
	{"key": "ram",        "label": "造冲车", "name": "冲车", "cost": 800, "desc": "破城器械"},
	{"key": "tower",      "label": "造井阑", "name": "井阑", "cost": 800, "desc": "远程箭楼"},
	{"key": "catapult",   "label": "造投石", "name": "投石", "cost": 800, "desc": "需技巧:投石开发"},
	{"key": "juggernaut", "label": "造木兽", "name": "木兽", "cost": 800, "desc": "需技巧:木兽开发"},
	{"key": "ships",      "label": "造战船", "name": "战船", "cost": 800, "desc": "水军船舰(+2)"},
]

var sid: String
var state: Dictionary
var data: Dictionary
var _selected_plot_key: String = ""
var _building_opt: OptionButton
var _absorb_box: VBoxContainer
var _status_lbl: Label
var _status_msg: String = "请选择标签页办理内政；建造同类基础建筑时可勾选相邻同类设施吸收合并升阶（Lv.1→2→3）。"
var _status_color: Color = InkTheme.JADE
var _current_tab: int = 0
var _tabs: TabContainer

func _init(p_sid: String, p_state: Dictionary, p_data: Dictionary) -> void:
	sid = p_sid
	state = p_state
	data = p_data
	var s: Dictionary = state["settlements"][sid]
	super._init("%s · 内政建设与吸收合并（%s）" % [str(s["name"]), str(s["region"])], 980.0, 680.0)
	_build()

func _build() -> void:
	if _tabs != null and is_instance_valid(_tabs):
		_current_tab = _tabs.current_tab
	for c in body_vbox.get_children():
		c.queue_free()

	var s: Dictionary = state["settlements"][sid]
	var owner: String = str(s.get("owner", ""))
	var fac: Dictionary = state["factions"].get(owner, {})
	var gold_in: int = DomesticEngine.calc_monthly_gold_income(sid, state, data)
	var food_in: int = DomesticEngine.calc_seasonal_food_income(sid, state, data)

	var sum := DialogBase.add_info(
		body_vbox,
		"金：%d (+%d/月)  |  粮：%d (+%d/季)  |  兵力：%d  |  气力：%d  |  治安：%d  |  耐久：%d/%d  |  行动力：%d/%d" % [
			int(s["gold"]), gold_in, int(s["food"]), food_in, int(s["troops"]), int(s["spirit"]),
			int(s["public_order"]), int(s["durability"]), int(s["max_durability"]),
			int(fac.get("ap", 0)), int(fac.get("max_ap", 120))
		],
		InkTheme.CINNABAR, 15
	)
	sum.add_theme_font_override("font", InkTheme.get_font())

	_status_lbl = DialogBase.add_info(body_vbox, _status_msg, _status_color, 14)
	_status_lbl.add_theme_font_override("font", InkTheme.get_font())

	_tabs = TabContainer.new()
	_tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_tabs.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_tabs.custom_minimum_size = Vector2(0, 490)
	body_vbox.add_child(_tabs)

	_build_tab_plots(_tabs, s)
	_build_tab_city_equipment(_tabs, s)
	_build_tab_transport(_tabs, s, owner)
	_build_tab_personnel(_tabs, s, owner, fac)

	if _current_tab >= 0 and _current_tab < _tabs.get_tab_count():
		_tabs.current_tab = _current_tab
	_tabs.tab_changed.connect(func(idx: int): _current_tab = idx)

func _set_status(msg: String, ok: bool = true) -> void:
	_status_msg = msg
	_status_color = InkTheme.JADE if ok else InkTheme.CINNABAR

# ---------------------------------------------------------------------------
# Tab 1: 用地与吸收合并
# ---------------------------------------------------------------------------
func _build_tab_plots(tabs: TabContainer, s: Dictionary) -> void:
	var scroll := ScrollContainer.new()
	scroll.name = "用地与吸收合并"
	tabs.add_child(scroll)

	var vbox := VBoxContainer.new()
	vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vbox.add_theme_constant_override("separation", 8)
	scroll.add_child(vbox)

	var plot_coords: Array = s.get("plot_coords", [])
	if _selected_plot_key == "" and plot_coords.size() > 0:
		_selected_plot_key = HexMath.key(int(plot_coords[0][0]), int(plot_coords[0][1]))

	var header_title := DialogBase.add_info(vbox, "城周内政用地格（共 %d 格）" % plot_coords.size(), InkTheme.INK_DEEP, 16)
	header_title.add_theme_font_override("font", InkTheme.get_font())
	var header_hint := DialogBase.add_info(vbox, "徽记说明：[币×1.5] 相邻造币厂市场增收  |  [仓×1.5] 相邻谷仓农场增产", InkTheme.GOLD, 13)
	header_hint.add_theme_font_override("font", InkTheme.get_font())

	var onmap_btn := Button.new()
	onmap_btn.text = "🗺 切换大地图实景建造（支持悬停箭头预览吸收合并）"
	InkTheme.style_jade_button(onmap_btn)
	onmap_btn.pressed.connect(func():
		SoundEngine.play("seal")
		open_onmap_build.emit(sid)
		closed.emit()
		queue_free()
	)
	vbox.add_child(onmap_btn)

	var plot_grid := GridContainer.new()
	plot_grid.columns = 4
	plot_grid.add_theme_constant_override("h_separation", 8)
	plot_grid.add_theme_constant_override("v_separation", 8)
	vbox.add_child(plot_grid)

	for i in range(plot_coords.size()):
		var pc: Array = plot_coords[i]
		var pk: String = HexMath.key(int(pc[0]), int(pc[1]))
		var p: Dictionary = state["plots"][pk]
		var bkind: String = str(p["building"])
		var has_mint: bool = DomesticEngine.has_adjacent_building(pk, "mint", state)
		var has_granary: bool = DomesticEngine.has_adjacent_building(pk, "granary", state)
		var badge: String = ""
		var label: String = "[%d] 空地 (%d,%d)" % [i + 1, int(p["q"]), int(p["r"])]
		if bkind != "":
			var bname: String = str(DomesticEngine.BUILDINGS.get(bkind, {}).get("name", bkind))
			if bkind == "market" and has_mint:
				badge = " [币×1.5]"
			elif bkind == "farm" and has_granary:
				badge = " [仓×1.5]"
			if int(p["build_xuns_left"]) > 0:
				label = "[%d] %s 筑(%d旬)%s" % [i + 1, bname, int(p["build_xuns_left"]), badge]
			else:
				label = "[%d] %s Lv.%d%s" % [i + 1, bname, int(p["level"]), badge]
		else:
			if has_mint:
				badge += "[币]"
			if has_granary:
				badge += "[仓]"
			if badge != "":
				label = "[%d] 空地 %s (%d,%d)" % [i + 1, badge, int(p["q"]), int(p["r"])]

		var pb := Button.new()
		pb.text = label
		pb.custom_minimum_size = Vector2(215, 42)
		if pk == _selected_plot_key:
			InkTheme.style_primary_button(pb)
		elif bkind in ["mint", "granary", "strategy_hall"]:
			InkTheme.style_jade_button(pb)
		elif (bkind == "market" and has_mint) or (bkind == "farm" and has_granary):
			InkTheme.style_bonus_plot_button(pb)

		var captured_pk: String = pk
		pb.pressed.connect(func():
			_selected_plot_key = captured_pk
			_set_status("已选中地块 %s。" % captured_pk, true)
			_build()
		)
		plot_grid.add_child(pb)

	vbox.add_child(HSeparator.new())
	var build_row := HBoxContainer.new()
	build_row.add_theme_constant_override("separation", 10)
	vbox.add_child(build_row)
	var lbl := Label.new()
	lbl.text = "选中地块 %s → 拟建设施：" % _selected_plot_key
	lbl.add_theme_font_override("font", InkTheme.get_font())
	build_row.add_child(lbl)

	_building_opt = OptionButton.new()
	_building_opt.custom_minimum_size = Vector2(280, 34)
	var idx: int = 0
	var sel_has_mint: bool = DomesticEngine.has_adjacent_building(_selected_plot_key, "mint", state)
	var sel_has_granary: bool = DomesticEngine.has_adjacent_building(_selected_plot_key, "granary", state)
	for bk in DomesticEngine.BUILDINGS.keys():
		var bd: Dictionary = DomesticEngine.BUILDINGS[bk]
		var extra_tag: String = ""
		if bk == "market" and sel_has_mint:
			extra_tag = " [币×1.5]"
		elif bk == "farm" and sel_has_granary:
			extra_tag = " [仓×1.5]"
		_building_opt.add_item("%s (%d金/%d旬)%s" % [str(bd["name"]), int(bd["cost"]), int(bd["xuns"]), extra_tag], idx)
		_building_opt.set_item_metadata(idx, str(bk))
		idx += 1
	_building_opt.item_selected.connect(func(_i: int): _refresh_merge_boxes())
	build_row.add_child(_building_opt)

	_absorb_box = VBoxContainer.new()
	_absorb_box.add_theme_constant_override("separation", 4)
	vbox.add_child(_absorb_box)
	_refresh_merge_boxes()

	var act_row := HBoxContainer.new()
	act_row.add_theme_constant_override("separation", 10)
	vbox.add_child(act_row)

	var exec_b := Button.new()
	exec_b.text = "确认建造 / 吸收合并"
	InkTheme.style_primary_button(exec_b)
	exec_b.pressed.connect(func():
		var bk: String = str(_building_opt.get_item_metadata(_building_opt.selected))
		var absorbs: Array = []
		for ch in _absorb_box.get_children():
			if ch is CheckBox and (ch as CheckBox).button_pressed:
				absorbs.append(str(ch.get_meta("plot_key")))
		GameStateBuilder.push_undo(state)
		var r: Dictionary = DomesticEngine.build_or_merge(_selected_plot_key, bk, absorbs, state, data, false)
		SoundEngine.play("build" if bool(r.get("ok", false)) else "click")
		_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
		state_changed.emit()
		_build()
	)
	act_row.add_child(exec_b)

	var demo_b := Button.new()
	demo_b.text = "拆除选中地块"
	demo_b.pressed.connect(func():
		var r: Dictionary = DomesticEngine.demolish(_selected_plot_key, state)
		SoundEngine.play("click")
		_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
		state_changed.emit()
		_build()
	)
	act_row.add_child(demo_b)

func _refresh_merge_boxes() -> void:
	for c in _absorb_box.get_children():
		c.queue_free()
	var bk: String = str(_building_opt.get_item_metadata(_building_opt.selected))
	var bdef: Dictionary = DomesticEngine.BUILDINGS[bk]
	var desc_extra: String = ""
	if bk == "market" and DomesticEngine.has_adjacent_building(_selected_plot_key, "mint", state):
		desc_extra = "  ★ 该地块相邻造币厂，建成即享 [币×1.5] 加成！"
	elif bk == "farm" and DomesticEngine.has_adjacent_building(_selected_plot_key, "granary", state):
		desc_extra = "  ★ 该地块相邻谷仓，建成即享 [仓×1.5] 加成！"
	DialogBase.add_info(_absorb_box, "效果：" + str(bdef["desc"]) + desc_extra, InkTheme.INK_MUTED, 13)
	var cands: Array[String] = DomesticEngine.get_merge_candidates(_selected_plot_key, bk, state)
	if cands.size() > 0:
		DialogBase.add_info(_absorb_box, "★ 检测到相邻同类可吸收合并设施（勾选最多2座直达 Lv.2 / Lv.3 并释放原空地）：", InkTheme.CINNABAR, 14)
		for ck in cands:
			var cp: Dictionary = state["plots"][ck]
			var cb := CheckBox.new()
			cb.text = "吸收 (%d,%d) %s Lv.%d" % [int(cp["q"]), int(cp["r"]), str(bdef["name"]), int(cp["level"])]
			cb.set_meta("plot_key", ck)
			cb.button_pressed = true
			_absorb_box.add_child(cb)

# ---------------------------------------------------------------------------
# Tab 2: 城政与兵装
# ---------------------------------------------------------------------------
func _build_tab_city_equipment(tabs: TabContainer, s: Dictionary) -> void:
	var scroll := ScrollContainer.new()
	scroll.name = "城政与兵装"
	tabs.add_child(scroll)

	var vbox := VBoxContainer.new()
	vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vbox.add_theme_constant_override("separation", 10)
	scroll.add_child(vbox)

	var add_order_btn := func(parent: Node, label: String, style_name: String, fn: Callable):
		var b := Button.new()
		b.text = label
		b.custom_minimum_size = Vector2(156, 40)
		if style_name == "primary":
			InkTheme.style_primary_button(b)
		elif style_name == "jade":
			InkTheme.style_jade_button(b)
		b.pressed.connect(func():
			GameStateBuilder.push_undo(state)
			var r: Dictionary = fn.call()
			SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
			_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
			state_changed.emit()
			_build()
		)
		parent.add_child(b)

	DialogBase.add_info(vbox, "【基础城政与粮商】", InkTheme.INK_DEEP, 16)
	var orders := HFlowContainer.new()
	orders.add_theme_constant_override("h_separation", 8)
	orders.add_theme_constant_override("v_separation", 8)
	vbox.add_child(orders)

	add_order_btn.call(orders, "征兵 (300金/20AP)", "primary", func(): return DomesticEngine.recruit(sid, state, data))
	add_order_btn.call(orders, "巡查 (100金/10AP)", "jade", func(): return DomesticEngine.patrol(sid, state, data))
	add_order_btn.call(orders, "训练 (10AP)", "jade", func(): return DomesticEngine.train(sid, state, data))
	add_order_btn.call(orders, "搜索 (20AP)", "normal", func(): return DomesticEngine.search_city(sid, state, data))
	add_order_btn.call(orders, "购粮 (200金)", "normal", func(): return DomesticEngine.trade_food(sid, true, 200, state))
	add_order_btn.call(orders, "售粮 (1000粮)", "normal", func(): return DomesticEngine.trade_food(sid, false, 1000, state))

	vbox.add_child(HSeparator.new())
	DialogBase.add_info(vbox, "【全套兵装与器械生产】（消耗 20AP；枪戟弩受锻冶厂等级加成，战马受厩舍等级加成）", InkTheme.INK_DEEP, 16)

	var eq_btns := GridContainer.new()
	eq_btns.columns = 3
	eq_btns.add_theme_constant_override("h_separation", 10)
	eq_btns.add_theme_constant_override("v_separation", 8)
	vbox.add_child(eq_btns)

	for item in EQ_LIST:
		var eq_key: String = str(item["key"])
		var btn_txt: String = "%s (%d金)\n%s" % [str(item["label"]), int(item["cost"]), str(item["desc"])]
		var st_name: String = "jade" if eq_key in ["spear", "halberd", "bow", "horse"] else "normal"
		add_order_btn.call(eq_btns, btn_txt, st_name, func(): return DomesticEngine.produce_equipment(sid, eq_key, state, data))

	vbox.add_child(HSeparator.new())
	DialogBase.add_info(vbox, "【当前兵装库存一览】", InkTheme.INK_DEEP, 16)
	var eq: Dictionary = s.get("equipment", {})
	var inv_grid := GridContainer.new()
	inv_grid.columns = 3
	inv_grid.add_theme_constant_override("h_separation", 10)
	inv_grid.add_theme_constant_override("v_separation", 8)
	vbox.add_child(inv_grid)

	for item in EQ_LIST:
		var eq_key: String = str(item["key"])
		var card := PanelContainer.new()
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var card_bg: Color = InkTheme.PAPER_BG if int(eq.get(eq_key, 0)) > 0 else Color("#ebe4d5")
		card.add_theme_stylebox_override("panel", InkTheme.make_panel_style(card_bg, InkTheme.INK_BORDER, 1, 4))
		var hbox := HBoxContainer.new()
		card.add_child(hbox)
		var name_l := Label.new()
		name_l.text = "【%s】" % str(item["name"])
		name_l.add_theme_font_override("font", InkTheme.get_font())
		name_l.add_theme_color_override("font_color", InkTheme.INK_DEEP)
		name_l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		hbox.add_child(name_l)
		var val_l := Label.new()
		val_l.text = "%d" % int(eq.get(eq_key, 0))
		val_l.add_theme_font_override("font", InkTheme.get_font())
		val_l.add_theme_font_size_override("font_size", 17)
		val_l.add_theme_color_override("font_color", InkTheme.CINNABAR if int(eq.get(eq_key, 0)) > 0 else InkTheme.INK_MUTED)
		hbox.add_child(val_l)
		inv_grid.add_child(card)

# ---------------------------------------------------------------------------
# Tab 3: 输送队派发
# ---------------------------------------------------------------------------
func _build_tab_transport(tabs: TabContainer, s: Dictionary, owner: String) -> void:
	var scroll := ScrollContainer.new()
	scroll.name = "输送队派发"
	tabs.add_child(scroll)

	var vbox := VBoxContainer.new()
	vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vbox.add_theme_constant_override("separation", 12)
	scroll.add_child(vbox)

	DialogBase.add_info(vbox, "向己方其他城池、雄关或港口派出输送队调拨金、粮与兵员。", InkTheme.INK_MUTED, 14)

	var targets: Array = []
	for t_sid in state["settlements"].keys():
		if str(t_sid) == sid:
			continue
		var ts: Dictionary = state["settlements"][t_sid]
		if str(ts.get("owner", "")) == owner:
			targets.append(ts)

	if targets.is_empty():
		DialogBase.add_info(vbox, "当前势力名下无其他己方据点，无法派出输送队。", InkTheme.CINNABAR, 15)
		return

	var target_row := HBoxContainer.new()
	target_row.add_theme_constant_override("separation", 10)
	vbox.add_child(target_row)
	var t_lbl := Label.new()
	t_lbl.text = "目标己方据点："
	t_lbl.add_theme_font_override("font", InkTheme.get_font())
	target_row.add_child(t_lbl)

	var target_opt := OptionButton.new()
	target_opt.custom_minimum_size = Vector2(360, 36)
	for i in range(targets.size()):
		var ts: Dictionary = targets[i]
		var kind_n: String = "都市" if str(ts["kind"]) == "city" else ("雄关" if str(ts["kind"]) == "pass" else "港口")
		target_opt.add_item("[%s] %s（金%d / 粮%d / 兵%d）" % [kind_n, str(ts["name"]), int(ts["gold"]), int(ts["food"]), int(ts["troops"])], i)
		target_opt.set_item_metadata(i, str(ts["id"]))
	target_row.add_child(target_opt)

	var form := GridContainer.new()
	form.columns = 3
	form.add_theme_constant_override("h_separation", 14)
	form.add_theme_constant_override("v_separation", 10)
	vbox.add_child(form)

	var gold_max: int = maxi(0, int(s["gold"]))
	var food_max: int = maxi(0, int(s["food"]))
	var troops_max: int = maxi(0, int(s["troops"]))

	var mk_spin := func(label_txt: String, max_v: int, step_v: int, init_v: int) -> SpinBox:
		var l := Label.new()
		l.text = label_txt
		l.add_theme_font_override("font", InkTheme.get_font())
		form.add_child(l)
		var sp := SpinBox.new()
		sp.min_value = 0
		sp.max_value = max_v
		sp.step = step_v
		sp.value = mini(init_v, max_v)
		sp.custom_minimum_size = Vector2(180, 34)
		form.add_child(sp)
		var hint := Label.new()
		hint.text = "（城内库存：%d）" % max_v
		hint.add_theme_font_override("font", InkTheme.get_font())
		hint.add_theme_color_override("font_color", InkTheme.INK_MUTED)
		form.add_child(hint)
		return sp

	var gold_sp: SpinBox = mk_spin.call("运送金钱：", gold_max, 100, 500)
	var food_sp: SpinBox = mk_spin.call("运送粮草：", food_max, 500, 2000)
	var troops_sp: SpinBox = mk_spin.call("运送兵力：", troops_max, 500, 1000)

	var preset_row := HBoxContainer.new()
	preset_row.add_theme_constant_override("separation", 10)
	vbox.add_child(preset_row)

	var p_light := Button.new()
	p_light.text = "轻装补给（300金/1500粮/500兵）"
	p_light.pressed.connect(func():
		gold_sp.value = mini(300, gold_max)
		food_sp.value = mini(1500, food_max)
		troops_sp.value = mini(500, troops_max)
	)
	preset_row.add_child(p_light)

	var p_heavy := Button.new()
	p_heavy.text = "大宗调拨（减半库存）"
	p_heavy.pressed.connect(func():
		gold_sp.value = int(gold_max / 2)
		food_sp.value = int(food_max / 2)
		troops_sp.value = int(troops_max / 2)
	)
	preset_row.add_child(p_heavy)

	var send_btn := Button.new()
	send_btn.text = "派出输送队"
	send_btn.custom_minimum_size = Vector2(220, 44)
	InkTheme.style_primary_button(send_btn)
	send_btn.pressed.connect(func():
		var dst_sid: String = str(target_opt.get_item_metadata(target_opt.selected))
		var g_amt: int = int(gold_sp.value)
		var f_amt: int = int(food_sp.value)
		var t_amt: int = int(troops_sp.value)
		if g_amt == 0 and f_amt == 0 and t_amt == 0:
			_set_status("请至少设定一项运送物资（金、粮或兵力）。", false)
			_build()
			return
		GameStateBuilder.push_undo(state)
		var r: Dictionary = DomesticEngine.dispatch_transport(sid, dst_sid, g_amt, f_amt, t_amt, state)
		SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
		_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
		state_changed.emit()
		_build()
	)
	vbox.add_child(send_btn)

# ---------------------------------------------------------------------------
# Tab 4: 人事与名宝
# ---------------------------------------------------------------------------
func _build_tab_personnel(tabs: TabContainer, s: Dictionary, owner: String, fac: Dictionary) -> void:
	var scroll := ScrollContainer.new()
	scroll.name = "人事与名宝"
	tabs.add_child(scroll)

	var vbox := VBoxContainer.new()
	vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vbox.add_theme_constant_override("separation", 8)
	scroll.add_child(vbox)

	var treasury: Array = fac.get("treasury", [])
	var tr_names: Array[String] = []
	for tid in treasury:
		var tdef: Dictionary = data.get("treasures_by_id", {}).get(str(tid), {})
		tr_names.append(str(tdef.get("name", str(tid))))
	var tr_summary: String = "、".join(tr_names) if tr_names.size() > 0 else "暂无库存名宝"
	DialogBase.add_info(vbox, "势力国库名宝（共 %d 件）：%s" % [treasury.size(), tr_summary], InkTheme.GOLD, 14)

	var other_cities: Array = []
	for t_sid in state["settlements"].keys():
		if str(t_sid) == sid:
			continue
		var ts: Dictionary = state["settlements"][t_sid]
		if str(ts.get("owner", "")) == owner:
			other_cities.append(ts)

	var officers_here: Array = []
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		if bool(off.get("alive", true)) and str(off.get("faction", "")) == owner and str(off.get("location_id", "")) == sid and str(off.get("captured_by", "")) == "":
			officers_here.append(off)

	# 暗漆鎏金：军师任命与义兄弟/赐婚结缘面板
	var fcol_top := Color(str(fac.get("color", "#5a8da8")))
	var adv_panel := PanelContainer.new()
	adv_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	adv_panel.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(6, 2, Color(0.11, 0.10, 0.09, 0.96)))
	vbox.add_child(adv_panel)

	var adv_row := HBoxContainer.new()
	adv_row.add_theme_constant_override("separation", 12)
	adv_panel.add_child(adv_row)

	var cur_adv: Dictionary = AdvisorEngine.get_advisor(owner, state, data)
	var cur_adv_p := OfficerPortrait.new(Vector2(62, 76))
	if cur_adv.is_empty():
		cur_adv_p.clear_officer()
	else:
		cur_adv_p.set_officer(cur_adv, fcol_top, "军师")
	cur_adv_p.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	adv_row.add_child(cur_adv_p)

	var adv_right := VBoxContainer.new()
	adv_right.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	adv_right.add_theme_constant_override("separation", 6)
	adv_row.add_child(adv_right)

	var adv_title := Label.new()
	var adv_stats: Dictionary = cur_adv.get("stats", {})
	if cur_adv.is_empty():
		adv_title.text = "军师任命与义兄弟/赐婚结缘  |  当前军师：暂缺"
	else:
		adv_title.text = "军师任命与义兄弟/赐婚结缘  |  当前军师：%s（智%d）" % [str(cur_adv.get("name", "")), int(adv_stats.get("intellect", 0))]
	adv_title.add_theme_font_override("font", InkTheme.get_font())
	adv_title.add_theme_font_size_override("font_size", 14)
	adv_title.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	adv_right.add_child(adv_title)

	var fac_officers: Array[Dictionary] = []
	for oid_v in state["officers"].keys():
		var fo: Dictionary = state["officers"][oid_v]
		if bool(fo.get("alive", true)) and str(fo.get("faction", "")) == owner and str(fo.get("captured_by", "")) == "":
			fac_officers.append(fo)
	fac_officers.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var sa: Dictionary = a.get("stats", {})
		var sb: Dictionary = b.get("stats", {})
		return int(sa.get("intellect", 0)) > int(sb.get("intellect", 0))
	)

	var app_row := HFlowContainer.new()
	app_row.add_theme_constant_override("h_separation", 8)
	app_row.add_theme_constant_override("v_separation", 6)
	adv_right.add_child(app_row)

	var adv_lbl := Label.new()
	adv_lbl.text = "委任军师："
	adv_lbl.add_theme_font_override("font", InkTheme.get_font())
	adv_lbl.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	app_row.add_child(adv_lbl)

	var adv_opt := OptionButton.new()
	adv_opt.custom_minimum_size = Vector2(180, 32)
	adv_opt.add_theme_font_override("font", InkTheme.get_font())
	var cur_adv_id: String = str(cur_adv.get("id", ""))
	var sel_adv_idx: int = 0
	for i in range(fac_officers.size()):
		var fo: Dictionary = fac_officers[i]
		var fo_id: String = str(fo.get("id", ""))
		var fo_int: int = int(fo.get("stats", {}).get("intellect", 0))
		adv_opt.add_item("%s (智%d)" % [str(fo.get("name", fo_id)), fo_int], i)
		adv_opt.set_item_metadata(i, fo_id)
		if fo_id == cur_adv_id:
			sel_adv_idx = i
	if fac_officers.size() > 0:
		adv_opt.selected = sel_adv_idx
	adv_opt.disabled = fac_officers.is_empty()
	app_row.add_child(adv_opt)

	var app_btn := Button.new()
	app_btn.text = "任命军师"
	app_btn.disabled = fac_officers.is_empty()
	InkTheme.style_lacquer_accent_button(app_btn)
	app_btn.pressed.connect(func():
		var picked_oid: String = str(adv_opt.get_item_metadata(adv_opt.selected))
		var r: Dictionary = AdvisorEngine.appoint_advisor(owner, picked_oid, state, data)
		SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
		_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
		state_changed.emit()
		_build()
	)
	app_row.add_child(app_btn)

	var bond_row := HFlowContainer.new()
	bond_row.add_theme_constant_override("h_separation", 8)
	bond_row.add_theme_constant_override("v_separation", 6)
	adv_right.add_child(bond_row)

	var bond_lbl := Label.new()
	bond_lbl.text = "本城结缘："
	bond_lbl.add_theme_font_override("font", InkTheme.get_font())
	bond_lbl.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	bond_row.add_child(bond_lbl)

	var bond_opt_a := OptionButton.new()
	bond_opt_a.custom_minimum_size = Vector2(130, 32)
	bond_opt_a.add_theme_font_override("font", InkTheme.get_font())
	var bond_opt_b := OptionButton.new()
	bond_opt_b.custom_minimum_size = Vector2(130, 32)
	bond_opt_b.add_theme_font_override("font", InkTheme.get_font())
	for i in range(officers_here.size()):
		var ho: Dictionary = officers_here[i]
		var ho_id: String = str(ho.get("id", ""))
		var ho_name: String = str(ho.get("name", ho_id))
		bond_opt_a.add_item(ho_name, i)
		bond_opt_a.set_item_metadata(i, ho_id)
		bond_opt_b.add_item(ho_name, i)
		bond_opt_b.set_item_metadata(i, ho_id)
	if officers_here.size() >= 2:
		bond_opt_b.selected = 1
	bond_opt_a.disabled = (officers_here.size() < 2)
	bond_opt_b.disabled = (officers_here.size() < 2)
	bond_row.add_child(bond_opt_a)
	bond_row.add_child(bond_opt_b)

	var sworn_btn := Button.new()
	sworn_btn.text = "结为义兄弟"
	sworn_btn.disabled = (officers_here.size() < 2)
	InkTheme.style_jade_button(sworn_btn)
	sworn_btn.pressed.connect(func():
		var oid_a: String = str(bond_opt_a.get_item_metadata(bond_opt_a.selected))
		var oid_b: String = str(bond_opt_b.get_item_metadata(bond_opt_b.selected))
		var r: Dictionary = DomesticEngine.form_sworn_bond(oid_a, oid_b, "sworn", state)
		SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
		_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
		state_changed.emit()
		_build()
	)
	bond_row.add_child(sworn_btn)

	var marry_btn := Button.new()
	marry_btn.text = "赐婚结缘"
	marry_btn.disabled = (officers_here.size() < 2)
	InkTheme.style_gold_button(marry_btn)
	marry_btn.pressed.connect(func():
		var oid_a: String = str(bond_opt_a.get_item_metadata(bond_opt_a.selected))
		var oid_b: String = str(bond_opt_b.get_item_metadata(bond_opt_b.selected))
		var r: Dictionary = DomesticEngine.form_sworn_bond(oid_a, oid_b, "marriage", state)
		SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
		_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
		state_changed.emit()
		_build()
	)
	bond_row.add_child(marry_btn)

	if officers_here.is_empty():
		DialogBase.add_info(vbox, "本城暂无所属武将。", InkTheme.INK_MUTED, 14)
		return

	DialogBase.add_info(vbox, "本城武将一览（共 %d 人）" % officers_here.size(), InkTheme.INK_DEEP, 15)

	for off in officers_here:
		var oid: String = str(off["id"])
		var st: Dictionary = off.get("stats", {})
		var sk_id: String = str(off.get("skill_id", ""))
		var sk_name: String = str(data.get("skills_by_id", {}).get(sk_id, {}).get("name", "无"))
		var eq_tid: String = str(off.get("treasure_id", ""))
		var eq_tname: String = "无"
		if eq_tid != "":
			var eq_def: Dictionary = data.get("treasures_by_id", {}).get(eq_tid, {})
			eq_tname = str(eq_def.get("name", eq_tid))
		var marching: bool = (str(off.get("in_unit_id", "")) != "")

		var card := PanelContainer.new()
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var bg: Color = Color("#efe8d7") if marching else InkTheme.PAPER_BG
		card.add_theme_stylebox_override("panel", InkTheme.make_panel_style(bg, InkTheme.INK_BORDER, 1, 5))
		vbox.add_child(card)

		var ch_row := HBoxContainer.new()
		ch_row.add_theme_constant_override("separation", 10)
		card.add_child(ch_row)

		var fcol := Color(str(state["factions"].get(owner, {}).get("color", "#5a8da8")))
		var off_p := OfficerPortrait.new(Vector2(66, 82))
		off_p.set_officer(off, fcol, sk_name if sk_name != "无" else "")
		ch_row.add_child(off_p)

		var cv := VBoxContainer.new()
		cv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cv.add_theme_constant_override("separation", 6)
		ch_row.add_child(cv)

		var info_lbl := Label.new()
		var status_tag: String = " [出征中]" if marching else ""
		info_lbl.text = "%s%s   统%d 武%d 智%d 政%d 魅%d   特技:%s   忠诚:%d   佩宝:%s" % [
			str(off["name"]), status_tag,
			int(st.get("leadership", 0)), int(st.get("might", 0)), int(st.get("intellect", 0)),
			int(st.get("politics", 0)), int(st.get("charisma", 0)),
			sk_name, int(off.get("loyalty", 0)), eq_tname
		]
		info_lbl.add_theme_font_override("font", InkTheme.get_font())
		info_lbl.add_theme_color_override("font_color", InkTheme.INK_DEEP if not marching else InkTheme.INK_MUTED)
		info_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		cv.add_child(info_lbl)

		var act_row := HFlowContainer.new()
		act_row.add_theme_constant_override("h_separation", 8)
		act_row.add_theme_constant_override("v_separation", 6)
		cv.add_child(act_row)

		# 赏赐 (150金 / +12忠)
		var rew_b := Button.new()
		rew_b.text = "赏赐(150金/+12忠)"
		rew_b.disabled = (int(s["gold"]) < 150)
		InkTheme.style_jade_button(rew_b)
		rew_b.pressed.connect(func():
			GameStateBuilder.push_undo(state)
			var r: Dictionary = DomesticEngine.reward_officer(oid, state)
			SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
			_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
			state_changed.emit()
			_build()
		)
		act_row.add_child(rew_b)

		# 调动
		var move_opt := OptionButton.new()
		move_opt.custom_minimum_size = Vector2(130, 32)
		for i in range(other_cities.size()):
			var ts: Dictionary = other_cities[i]
			move_opt.add_item(str(ts["name"]), i)
			move_opt.set_item_metadata(i, str(ts["id"]))
		move_opt.disabled = (marching or other_cities.is_empty())
		act_row.add_child(move_opt)

		var move_b := Button.new()
		move_b.text = "调动"
		move_b.disabled = (marching or other_cities.is_empty())
		move_b.pressed.connect(func():
			var to_sid: String = str(move_opt.get_item_metadata(move_opt.selected))
			GameStateBuilder.push_undo(state)
			var r: Dictionary = DomesticEngine.move_officer(oid, to_sid, state)
			SoundEngine.play("click")
			_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
			state_changed.emit()
			_build()
		)
		act_row.add_child(move_b)

		# 赏赐名宝
		var tr_opt := OptionButton.new()
		tr_opt.custom_minimum_size = Vector2(160, 32)
		for i in range(treasury.size()):
			var tid: String = str(treasury[i])
			var tdef: Dictionary = data.get("treasures_by_id", {}).get(tid, {})
			tr_opt.add_item(str(tdef.get("name", tid)), i)
			tr_opt.set_item_metadata(i, tid)
		tr_opt.disabled = treasury.is_empty()
		act_row.add_child(tr_opt)

		var eq_b := Button.new()
		eq_b.text = "赏赐名宝"
		eq_b.disabled = treasury.is_empty()
		InkTheme.style_gold_button(eq_b)
		eq_b.pressed.connect(func():
			var picked_tid: String = str(tr_opt.get_item_metadata(tr_opt.selected))
			GameStateBuilder.push_undo(state)
			var r: Dictionary = DomesticEngine.equip_treasure(oid, picked_tid, owner, state, data)
			SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
			_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
			state_changed.emit()
			_build()
		)
		act_row.add_child(eq_b)

		# 卸下名宝
		if eq_tid != "":
			var un_b := Button.new()
			un_b.text = "卸下名宝"
			un_b.pressed.connect(func():
				GameStateBuilder.push_undo(state)
				var r: Dictionary = DomesticEngine.unequip_treasure(oid, state)
				SoundEngine.play("click")
				_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
				state_changed.emit()
				_build()
			)
			act_row.add_child(un_b)
