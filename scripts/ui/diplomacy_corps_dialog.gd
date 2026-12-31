class_name DiplomacyCorpsDialog
extends DialogBase

## 外交（亲善/同盟/停战/破弃/赎俘/舌战结盟）与军团委任管理弹窗

signal state_changed
signal open_debate

var state: Dictionary
var data: Dictionary
var _status: Label

func _init(p_state: Dictionary, p_data: Dictionary) -> void:
	state = p_state
	data = p_data
	super._init("外交纵横 · 俘虏赎回 · 军团委任", 900.0, 580.0)
	_build()

func _build() -> void:
	for c in body_vbox.get_children():
		c.queue_free()
	var pf := str(state["player_faction"])
	_status = DialogBase.add_info(body_vbox, "当前爵位：%s  |  外交关系与多军团委任管理" % str(GameStateBuilder.get_rank_info(str(state["factions"][pf]["imperial_rank"]))["name"]), InkTheme.CINNABAR, 15)

	var tabs := TabContainer.new()
	tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	tabs.custom_minimum_size = Vector2(0, 440)
	body_vbox.add_child(tabs)

	# Tab 1: Diplomacy
	var dip_s := ScrollContainer.new()
	dip_s.name = "诸侯外交"
	tabs.add_child(dip_s)
	var dv := VBoxContainer.new()
	dv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	dv.add_theme_constant_override("separation", 6)
	dip_s.add_child(dv)

	for fid in state["factions"].keys():
		if fid == pf or not bool(state["factions"][fid].get("active", false)):
			continue
		var fac: Dictionary = state["factions"][fid]
		var d := DiplomacyCorpsEngine.get_dip(pf, fid, state)
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		dv.add_child(row)
		var lbl := Label.new()
		var treaty := "敌对"
		if int(d["alliance_xuns"]) > 0:
			treaty = "同盟(%d旬)" % int(d["alliance_xuns"])
		elif int(d["truce_xuns"]) > 0:
			treaty = "停战(%d旬)" % int(d["truce_xuns"])
		lbl.text = "%s  友好:%d  [%s]" % [fac["name"], int(d["relation"]), treaty]
		lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(lbl)

		var target_fid := str(fid)
		var b_imp := Button.new()
		b_imp.text = "亲善(400金)"
		b_imp.pressed.connect(func():
			var r := DiplomacyCorpsEngine.improve_relation(pf, target_fid, state)
			state_changed.emit()
			_build()
			_status.text = str(r["msg"])
		)
		row.add_child(b_imp)
		var b_all := Button.new()
		b_all.text = "结盟"
		b_all.pressed.connect(func():
			var r := DiplomacyCorpsEngine.propose_alliance(pf, target_fid, state)
			state_changed.emit()
			_build()
			_status.text = str(r["msg"])
		)
		row.add_child(b_all)
		var b_deb := Button.new()
		b_deb.text = "舌战结盟"
		InkTheme.style_jade_button(b_deb)
		b_deb.pressed.connect(func():
			var my_oid := ""
			var en_oid := ""
			for oid in state["officers"].keys():
				var o: Dictionary = state["officers"][oid]
				if o["faction"] == pf and my_oid == "": my_oid = oid
				if o["faction"] == target_fid and en_oid == "": en_oid = oid
			DebateEngine.start_debate(my_oid, en_oid, "alliance", target_fid, state, data)
			open_debate.emit()
			queue_free()
		)
		row.add_child(b_deb)
		if int(d["alliance_xuns"]) > 0 or int(d["truce_xuns"]) > 0:
			var b_brk := Button.new()
			b_brk.text = "破弃"
			b_brk.pressed.connect(func():
				DiplomacyCorpsEngine.break_alliance(pf, target_fid, state)
				state_changed.emit()
				_build()
			)
			row.add_child(b_brk)

	# Tab 2: Captives
	var cap_s := ScrollContainer.new()
	cap_s.name = "俘虏营"
	tabs.add_child(cap_s)
	var cv := VBoxContainer.new()
	cap_s.add_child(cv)
	var found_cap := 0
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		if str(off.get("captured_by", "")) == "":
			continue
		found_cap += 1
		var row := HBoxContainer.new()
		cv.add_child(row)
		var l := Label.new()
		l.text = "%s（原属:%s · 俘于:%s）" % [off["name"], off["faction"], off["captured_by"]]
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(l)
		var coid := str(oid)
		var rb := Button.new()
		rb.text = "赎回/招揽(500金)"
		rb.pressed.connect(func():
			var r := DiplomacyCorpsEngine.ransom_captive(coid, pf, state)
			state_changed.emit()
			_build()
			_status.text = str(r["msg"])
		)
		row.add_child(rb)
	if found_cap == 0:
		DialogBase.add_info(cv, "当前天下暂无在押俘虏。", InkTheme.INK_MUTED, 14)

	# Tab 3: Corps delegation
	var corps_s := ScrollContainer.new()
	corps_s.name = "军团委任"
	tabs.add_child(corps_s)
	var co_v := VBoxContainer.new()
	co_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	co_v.add_theme_constant_override("separation", 8)
	corps_s.add_child(co_v)
	DialogBase.add_info(co_v, "将后方都市划入第 2 军团并由 AI 自动执行内政发展与吸收合并。", InkTheme.INK_MUTED, 14)
	var my_cities: Array = []
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if s["owner"] == pf and s["kind"] == "city":
			my_cities.append(s)
	var checks: Array[CheckBox] = []
	for s in my_cities:
		var cb := CheckBox.new()
		cb.text = "%s（当前第 %d 军团）" % [s["name"], int(s.get("corps_id", 1))]
		cb.set_meta("sid", str(s["id"]))
		cb.button_pressed = (int(s.get("corps_id", 1)) == 2)
		co_v.add_child(cb)
		checks.append(cb)
	var cb_row := HBoxContainer.new()
	co_v.add_child(cb_row)
	var mk_b := Button.new()
	mk_b.text = "委任勾选城池为第 2 军团"
	InkTheme.style_primary_button(mk_b)
	mk_b.pressed.connect(func():
		var picked: Array = []
		for ch in checks:
			if ch.button_pressed:
				picked.append(str(ch.get_meta("sid")))
		var r := DiplomacyCorpsEngine.create_corps(2, pf, "develop", "", picked, state)
		state_changed.emit()
		_build()
		_status.text = str(r["msg"])
	)
	cb_row.add_child(mk_b)
	var dis_b := Button.new()
	dis_b.text = "解散第 2 军团"
	dis_b.pressed.connect(func():
		DiplomacyCorpsEngine.disband_corps(2, pf, state)
		state_changed.emit()
		_build()
	)
	cb_row.add_child(dis_b)
