class_name EditorCheatDialog
extends DialogBase

## F2/反引号：神策秘籍 + PK 内置全能编辑器 + 调试命令控制台（三层作弊体系）

signal state_changed

var state: Dictionary
var data: Dictionary
var selected_sid: String
var _status: Label
var _console_out: RichTextLabel

func _init(p_state: Dictionary, p_data: Dictionary, p_sid: String = "") -> void:
	state = p_state
	data = p_data
	selected_sid = p_sid
	super._init("神 策 秘 籍 · PK 内置全能编辑器 (F2 / `)", 920.0, 620.0)
	_build()

func _build() -> void:
	for c in body_vbox.get_children():
		c.queue_free()
	_status = DialogBase.add_info(body_vbox, "任何秘籍或编辑器修改均自动兼容本地存档校验。", InkTheme.CINNABAR, 14)

	var tabs := TabContainer.new()
	tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	tabs.custom_minimum_size = Vector2(0, 480)
	body_vbox.add_child(tabs)

	# Tab 1: Quick Cheats
	var c_s := ScrollContainer.new()
	c_s.name = "神策秘籍"
	c_s.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	c_s.size_flags_vertical = Control.SIZE_EXPAND_FILL
	tabs.add_child(c_s)
	var cg := GridContainer.new()
	cg.columns = 3
	cg.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cg.add_theme_constant_override("h_separation", 10)
	cg.add_theme_constant_override("v_separation", 10)
	c_s.add_child(cg)

	var add_ch := func(label: String, fn: Callable):
		var b := Button.new()
		b.text = label
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.custom_minimum_size = Vector2(240, 46)
		InkTheme.style_primary_button(b)
		b.pressed.connect(func():
			var msg := str(fn.call())
			SoundEngine.play("seal")
			_status.text = msg
			state_changed.emit()
		)
		cg.add_child(b)

	add_ch.call("全境金钱 +50,000", func(): return CheatEditorEngine.add_all_cities_resources(50000, 0, 0, state))
	add_ch.call("全境粮草 +100,000", func(): return CheatEditorEngine.add_all_cities_resources(0, 100000, 0, state))
	add_ch.call("全境兵力 +50,000 & 兵装", func(): return CheatEditorEngine.add_all_cities_resources(0, 0, 50000, state))
	add_ch.call("行动力回满 & 技巧P +5,000", func(): return CheatEditorEngine.refill_ap_tp(5000, state))
	add_ch.call("解锁全部 8系32级技巧", func(): return CheatEditorEngine.unlock_all_techs(state, data))
	add_ch.call("解锁全部 60项PK能力研究", func(): return CheatEditorEngine.unlock_all_abilities(state, data))
	add_ch.call("选中城池建筑直达 Lv.3", func(): return CheatEditorEngine.max_city_plots(selected_sid, state))
	add_ch.call("立即接管选中城池", func(): return CheatEditorEngine.capture_city(selected_sid, state))
	add_ch.call("天降神将【紫微星】全100", func(): return CheatEditorEngine.spawn_god_hero("紫微星", state))
	add_ch.call("四海盟好（全部36月同盟）", func(): return CheatEditorEngine.pacify_all(state))
	add_ch.call("一键一统天下", func(): return CheatEditorEngine.win_immediately(state))

	# Tab 2: PK Officer Editor
	var o_s := ScrollContainer.new()
	o_s.name = "编辑武将"
	o_s.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	o_s.size_flags_vertical = Control.SIZE_EXPAND_FILL
	tabs.add_child(o_s)
	var ov := VBoxContainer.new()
	ov.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ov.add_theme_constant_override("separation", 10)
	o_s.add_child(ov)

	var o_opt := OptionButton.new()
	var offs: Array = []
	for oid in state["officers"].keys():
		offs.append(state["officers"][oid])
	offs.sort_custom(func(a, b): return str(a["name"]) < str(b["name"]))
	for i in range(mini(offs.size(), 240)):
		o_opt.add_item("%s (%s)" % [offs[i]["name"], str(offs[i]["faction"])], i)
		o_opt.set_item_metadata(i, str(offs[i]["id"]))
	ov.add_child(o_opt)

	var o_prev_p := PanelContainer.new()
	o_prev_p.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(6, 2, Color(0.11, 0.10, 0.09, 0.95)))
	ov.add_child(o_prev_p)
	var o_prev_h := HBoxContainer.new()
	o_prev_h.alignment = BoxContainer.ALIGNMENT_CENTER
	o_prev_h.add_theme_constant_override("separation", 18)
	o_prev_p.add_child(o_prev_h)
	var o_portrait := OfficerPortrait.new(Vector2(92, 114))
	o_prev_h.add_child(o_portrait)
	var o_radar := StatRadarView.new(Vector2(166, 114))
	o_prev_h.add_child(o_radar)

	var spins: Dictionary = {}
	var og := GridContainer.new()
	og.columns = 4
	og.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	og.add_theme_constant_override("h_separation", 8)
	og.add_theme_constant_override("v_separation", 8)
	ov.add_child(og)
	for pair in [["leadership","统率"], ["might","武力"], ["intellect","智力"], ["politics","政治"], ["charisma","魅力"], ["loyalty","忠诚"]]:
		var l := Label.new()
		l.text = pair[1]
		var sp := SpinBox.new()
		sp.min_value = 0 if pair[0] == "loyalty" else 1
		sp.max_value = 100
		sp.value = 95
		sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		og.add_child(l)
		og.add_child(sp)
		spins[pair[0]] = sp

	var refresh_o_preview := func():
		if o_opt.item_count == 0 or o_opt.selected < 0:
			return
		var oid := str(o_opt.get_item_metadata(o_opt.selected))
		if not state["officers"].has(oid):
			return
		var off: Dictionary = state["officers"][oid]
		var fcol := Color(str(state["factions"].get(str(off.get("faction", "")), {}).get("color", "#5a8da8")))
		var sk_n := str(data.get("skills_by_id", {}).get(str(off.get("skill_id", "")), {}).get("name", ""))
		var live_stats := {
			"leadership": int(spins["leadership"].value),
			"might": int(spins["might"].value),
			"intellect": int(spins["intellect"].value),
			"politics": int(spins["politics"].value),
			"charisma": int(spins["charisma"].value),
		}
		o_portrait.set_officer(off, fcol, sk_n if sk_n != "无" else "")
		o_radar.set_stats(live_stats, off.get("aptitudes", {}))

	var sync_officer_spins := func(idx: int):
		if o_opt.item_count == 0 or idx < 0:
			return
		var oid := str(o_opt.get_item_metadata(idx))
		if not state["officers"].has(oid):
			return
		var off: Dictionary = state["officers"][oid]
		var st: Dictionary = off.get("stats", {})
		for k in ["leadership", "might", "intellect", "politics", "charisma"]:
			spins[k].value = int(st.get(k, 50))
		spins["loyalty"].value = int(off.get("loyalty", 80))
		refresh_o_preview.call()

	for k in ["leadership", "might", "intellect", "politics", "charisma"]:
		(spins[k] as SpinBox).value_changed.connect(func(_v): refresh_o_preview.call())

	o_opt.item_selected.connect(sync_officer_spins)
	sync_officer_spins.call(0)

	var apply_o := Button.new()
	apply_o.text = "应用武将修改"
	InkTheme.style_jade_button(apply_o)
	apply_o.pressed.connect(func():
		var oid := str(o_opt.get_item_metadata(o_opt.selected))
		var upd := {}
		for k in spins.keys():
			upd[k] = int(spins[k].value)
		CheatEditorEngine.edit_officer(oid, upd, state)
		_status.text = "已修改武将【%s】属性！" % state["officers"][oid]["name"]
		state_changed.emit()
	)
	ov.add_child(apply_o)

	# Tab 3: PK Settlement Editor
	var s_s := ScrollContainer.new()
	s_s.name = "编辑都市"
	s_s.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	s_s.size_flags_vertical = Control.SIZE_EXPAND_FILL
	tabs.add_child(s_s)
	var sv := VBoxContainer.new()
	sv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sv.add_theme_constant_override("separation", 10)
	s_s.add_child(sv)

	var s_opt := OptionButton.new()
	var s_list: Array = []
	for sid in state["settlements"].keys():
		s_list.append(state["settlements"][sid])
	s_list.sort_custom(func(a, b): return str(a["name"]) < str(b["name"]))
	var init_s_idx := 0
	for i in range(s_list.size()):
		var sd: Dictionary = s_list[i]
		s_opt.add_item("%s (%s)" % [sd["name"], str(sd["region"])], i)
		s_opt.set_item_metadata(i, str(sd["id"]))
		if str(sd["id"]) == selected_sid:
			init_s_idx = i
	s_opt.select(init_s_idx)
	sv.add_child(s_opt)

	var s_spins: Dictionary = {}
	var sg := GridContainer.new()
	sg.columns = 4
	sg.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sg.add_theme_constant_override("h_separation", 8)
	sg.add_theme_constant_override("v_separation", 8)
	sv.add_child(sg)
	for pair in [["gold","金钱",999999], ["food","粮草",9999999], ["troops","兵力",999999], ["durability","耐久",99999], ["public_order","治安",100], ["spirit","气力",120]]:
		var l := Label.new()
		l.text = pair[1]
		var sp := SpinBox.new()
		sp.min_value = 0
		sp.max_value = int(pair[2])
		sp.step = 100 if int(pair[2]) > 1000 else 5
		sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		sg.add_child(l)
		sg.add_child(sp)
		s_spins[pair[0]] = sp

	var sync_settlement_spins := func(idx: int):
		if s_opt.item_count == 0 or idx < 0:
			return
		var sid := str(s_opt.get_item_metadata(idx))
		if not state["settlements"].has(sid):
			return
		var sd: Dictionary = state["settlements"][sid]
		for k in s_spins.keys():
			s_spins[k].value = int(sd.get(k, 0))

	s_opt.item_selected.connect(sync_settlement_spins)
	sync_settlement_spins.call(init_s_idx)

	var apply_s := Button.new()
	apply_s.text = "应用都市修改"
	InkTheme.style_jade_button(apply_s)
	apply_s.pressed.connect(func():
		var sid := str(s_opt.get_item_metadata(s_opt.selected))
		var upd := {}
		for k in s_spins.keys():
			upd[k] = int(s_spins[k].value)
		CheatEditorEngine.edit_settlement(sid, upd, state)
		_status.text = "已修改都市【%s】数据！" % state["settlements"][sid]["name"]
		state_changed.emit()
	)
	sv.add_child(apply_s)

	# Tab 4: Command Console
	var con_v := VBoxContainer.new()
	con_v.name = "命令控制台"
	con_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	con_v.size_flags_vertical = Control.SIZE_EXPAND_FILL
	con_v.add_theme_constant_override("separation", 8)
	tabs.add_child(con_v)
	_console_out = RichTextLabel.new()
	_console_out.custom_minimum_size = Vector2(0, 320)
	_console_out.text = "群雄志神策控制台就绪。输入 help 查看全部可用指令。\n"
	con_v.add_child(_console_out)
	var cmd_row := HBoxContainer.new()
	con_v.add_child(cmd_row)
	var input := LineEdit.new()
	input.placeholder_text = "例如: gold 50000 | unlock_techs | spawn_hero 霸星 | capture luoyang"
	input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cmd_row.add_child(input)
	var run_b := Button.new()
	run_b.text = "执行"
	InkTheme.style_primary_button(run_b)
	var exec := func():
		var txt := input.text
		input.text = ""
		var out := CheatEditorEngine.run_console_command(txt, state, data)
		_console_out.text += "> %s\n%s\n" % [txt, out]
		_status.text = out
		state_changed.emit()
	input.text_submitted.connect(func(_t): exec.call())
	run_b.pressed.connect(func(): exec.call())
	cmd_row.add_child(run_b)
