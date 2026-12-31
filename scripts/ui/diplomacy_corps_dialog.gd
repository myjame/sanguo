class_name DiplomacyCorpsDialog
extends DialogBase

## 外交（亲善/同盟/停战/劝降/请援/破弃/赎俘/舌战结盟）与第2~4军团委任管理弹窗

signal state_changed
signal open_debate

const POLICY_DEFS: Array = [
	{"id": "develop", "label": "专注内政（发展吸收合并）"},
	{"id": "supply",  "label": "前线输送（向目标调拨）"},
	{"id": "attack",  "label": "攻略敌城（自动集结进攻）"},
]

var state: Dictionary
var data: Dictionary
var _status: Label
var _status_msg: String = ""
var _status_col: Color = InkTheme.CINNABAR
var _tabs: TabContainer
var _current_tab: int = 0
var _selected_corps_id: int = 2
var _draft_policy: Dictionary = {}

func _init(p_state: Dictionary, p_data: Dictionary) -> void:
	state = p_state
	data = p_data
	super._init("外交纵横 · 俘虏赎回 · 多军团委任", 960.0, 640.0)
	_build()

func _set_status(msg: String, ok: bool = true) -> void:
	_status_msg = msg
	_status_col = InkTheme.JADE if ok else InkTheme.CINNABAR

func _build() -> void:
	if _tabs != null and is_instance_valid(_tabs):
		_current_tab = _tabs.current_tab
	for c in body_vbox.get_children():
		c.queue_free()

	var pf: String = str(state["player_faction"])
	var rank_name: String = str(GameStateBuilder.get_rank_info(str(state["factions"][pf]["imperial_rank"]))["name"])
	if _status_msg == "":
		_status_msg = "当前爵位：%s  |  外交关系与第 2~4 军团委任管理" % rank_name
	_status = DialogBase.add_info(body_vbox, _status_msg, _status_col, 15)
	_status.add_theme_font_override("font", InkTheme.get_font())

	_tabs = TabContainer.new()
	_tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_tabs.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_tabs.custom_minimum_size = Vector2(0, 480)
	body_vbox.add_child(_tabs)

	_build_tab_diplomacy(_tabs, pf)
	_build_tab_captives(_tabs, pf)
	_build_tab_corps(_tabs, pf)

	if _current_tab >= 0 and _current_tab < _tabs.get_tab_count():
		_tabs.current_tab = _current_tab
	_tabs.tab_changed.connect(func(idx: int): _current_tab = idx)

# ---------------------------------------------------------------------------
# Tab 1: 诸侯外交
# ---------------------------------------------------------------------------
func _build_tab_diplomacy(tabs: TabContainer, pf: String) -> void:
	var dip_s := ScrollContainer.new()
	dip_s.name = "诸侯外交"
	tabs.add_child(dip_s)
	var dv := VBoxContainer.new()
	dv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	dv.add_theme_constant_override("separation", 8)
	dip_s.add_child(dv)

	var pf_fac: Dictionary = state.get("factions", {}).get(pf, {})
	var pf_col := Color(str(pf_fac.get("color", "#3c6e63")))
	var rel_sum: float = 0.0
	var rel_cnt: int = 0
	for rfid_v in state["factions"].keys():
		var rfid: String = str(rfid_v)
		if rfid == pf or not bool(state["factions"][rfid].get("active", false)):
			continue
		var rd: Dictionary = DiplomacyCorpsEngine.get_dip(pf, rfid, state)
		rel_sum += float(rd.get("relation", 50))
		rel_cnt += 1
	var avg_rate: float = (rel_sum / float(rel_cnt) / 100.0) if rel_cnt > 0 else 0.75
	var dip_banner := AdvisorBanner.new()
	var dip_advice: Dictionary = AdvisorEngine.advise_rate(pf, avg_rate, "外交纵横", state, data)
	dip_banner.show_advice(dip_advice, pf_col)
	dv.add_child(dip_banner)

	var city_counts: Dictionary = {}
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if str(s.get("kind", "")) == "city":
			var ow: String = str(s.get("owner", ""))
			if ow != "":
				city_counts[ow] = int(city_counts.get(ow, 0)) + 1

	var any_fac: int = 0
	for fid in state["factions"].keys():
		if str(fid) == pf or not bool(state["factions"][fid].get("active", false)):
			continue
		any_fac += 1
		var target_fid: String = str(fid)
		var fac: Dictionary = state["factions"][target_fid]
		var d: Dictionary = DiplomacyCorpsEngine.get_dip(pf, target_fid, state)
		var allied: bool = int(d.get("alliance_xuns", 0)) > 0
		var truced: bool = int(d.get("truce_xuns", 0)) > 0
		var treaty: String = "敌对"
		if allied:
			treaty = "同盟(%d旬)" % int(d["alliance_xuns"])
		elif truced:
			treaty = "停战(%d旬)" % int(d["truce_xuns"])

		var card := PanelContainer.new()
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var bg: Color = Color("#e7efe9") if allied else (Color("#f0ebe0") if truced else InkTheme.PAPER_BG)
		card.add_theme_stylebox_override("panel", InkTheme.make_panel_style(bg, InkTheme.INK_BORDER, 1, 5))
		dv.add_child(card)

		var ch_row := HBoxContainer.new()
		ch_row.add_theme_constant_override("separation", 12)
		card.add_child(ch_row)

		var leader_off: Dictionary = data.get("officers_by_name", {}).get(str(fac.get("leader_name", "")), {})
		var fcol := Color(str(fac.get("color", "#5a8da8")))
		var fp := OfficerPortrait.new(Vector2(66, 82))
		fp.set_officer(leader_off, fcol, str(fac.get("name", "")).left(2))
		ch_row.add_child(fp)

		var cv := VBoxContainer.new()
		cv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cv.add_theme_constant_override("separation", 5)
		ch_row.add_child(cv)

		var lbl := Label.new()
		lbl.text = "%s（%d城）   友好度：%d   关系：[%s]" % [str(fac["name"]), int(city_counts.get(target_fid, 0)), int(d["relation"]), treaty]
		lbl.add_theme_font_override("font", InkTheme.get_font())
		lbl.add_theme_color_override("font_color", InkTheme.JADE if allied else (InkTheme.GOLD if truced else InkTheme.INK_DEEP))
		cv.add_child(lbl)

		var rel_bar := ProgressBar.new()
		rel_bar.min_value = 0
		rel_bar.max_value = 100
		rel_bar.value = clampi(int(d["relation"]), 0, 100)
		rel_bar.show_percentage = false
		rel_bar.custom_minimum_size = Vector2(0, 14)
		var rel_val: int = int(d["relation"])
		var fill_col: Color = InkTheme.JADE if rel_val >= 70 else (InkTheme.GOLD if rel_val >= 45 else InkTheme.CINNABAR)
		rel_bar.add_theme_stylebox_override("background", InkTheme.make_progress_style(InkTheme.PAPER_DARK, InkTheme.INK_BORDER, 3))
		rel_bar.add_theme_stylebox_override("fill", InkTheme.make_progress_style(fill_col, InkTheme.INK_DEEP, 3))
		cv.add_child(rel_bar)

		var row := HFlowContainer.new()
		row.add_theme_constant_override("h_separation", 8)
		row.add_theme_constant_override("v_separation", 6)
		cv.add_child(row)

		var b_imp := Button.new()
		b_imp.text = "亲善(400金)"
		b_imp.pressed.connect(func():
			var r: Dictionary = DiplomacyCorpsEngine.improve_relation(pf, target_fid, state)
			SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
			_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
			state_changed.emit()
			_build()
		)
		row.add_child(b_imp)

		var b_all := Button.new()
		b_all.text = "结盟"
		b_all.pressed.connect(func():
			var r: Dictionary = DiplomacyCorpsEngine.propose_alliance(pf, target_fid, state)
			SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
			_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
			state_changed.emit()
			_build()
		)
		row.add_child(b_all)

		var b_deb := Button.new()
		b_deb.text = "舌战结盟"
		InkTheme.style_jade_button(b_deb)
		b_deb.pressed.connect(func():
			var my_oid: String = ""
			var en_oid: String = ""
			for oid in state["officers"].keys():
				var o: Dictionary = state["officers"][oid]
				if str(o.get("faction", "")) == pf and bool(o.get("alive", true)) and my_oid == "":
					my_oid = str(oid)
				if str(o.get("faction", "")) == target_fid and bool(o.get("alive", true)) and en_oid == "":
					en_oid = str(oid)
			DebateEngine.start_debate(my_oid, en_oid, "alliance", target_fid, state, data)
			open_debate.emit()
			queue_free()
		)
		row.add_child(b_deb)

		var b_truce := Button.new()
		b_truce.text = "停战"
		b_truce.pressed.connect(func():
			var r: Dictionary = DiplomacyCorpsEngine.propose_truce(pf, target_fid, state)
			SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
			_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
			state_changed.emit()
			_build()
		)
		row.add_child(b_truce)

		var b_sur := Button.new()
		b_sur.text = "劝降"
		InkTheme.style_gold_button(b_sur)
		b_sur.pressed.connect(func():
			var r: Dictionary = DiplomacyCorpsEngine.demand_surrender(pf, target_fid, state)
			SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
			_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
			state_changed.emit()
			_build()
		)
		row.add_child(b_sur)

		var b_reinf := Button.new()
		b_reinf.text = "请援"
		if allied:
			InkTheme.style_jade_button(b_reinf)
		b_reinf.pressed.connect(func():
			var r: Dictionary = DiplomacyCorpsEngine.request_reinforcements(pf, target_fid, state)
			SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
			_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
			state_changed.emit()
			_build()
		)
		row.add_child(b_reinf)

		if allied or truced:
			var b_brk := Button.new()
			b_brk.text = "破弃"
			InkTheme.style_primary_button(b_brk)
			b_brk.pressed.connect(func():
				var r: Dictionary = DiplomacyCorpsEngine.break_alliance(pf, target_fid, state)
				SoundEngine.play("click")
				_set_status(str(r.get("msg", "已破弃条约。")), bool(r.get("ok", true)))
				state_changed.emit()
				_build()
			)
			row.add_child(b_brk)

	if any_fac == 0:
		DialogBase.add_info(dv, "天下已定，暂无其他诸侯势力。", InkTheme.INK_MUTED, 14)

# ---------------------------------------------------------------------------
# Tab 2: 俘虏营
# ---------------------------------------------------------------------------
func _build_tab_captives(tabs: TabContainer, pf: String) -> void:
	var cap_s := ScrollContainer.new()
	cap_s.name = "俘虏营"
	tabs.add_child(cap_s)
	var cv := VBoxContainer.new()
	cv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cv.add_theme_constant_override("separation", 8)
	cap_s.add_child(cv)

	var home_sid: String = ""
	for sid_v in state["settlements"].keys():
		var cs: Dictionary = state["settlements"][sid_v]
		if str(cs.get("owner", "")) == pf and str(cs.get("kind", "")) == "city":
			home_sid = str(sid_v)
			break

	var found_cap: int = 0
	for oid_v in state["officers"].keys():
		var off: Dictionary = state["officers"][oid_v]
		if not bool(off.get("alive", true)):
			continue
		var cap_by_id: String = str(off.get("captured_by", ""))
		if cap_by_id == "":
			continue
		found_cap += 1
		var coid: String = str(oid_v)
		var st: Dictionary = off.get("stats", {})
		var orig_fid: String = str(off.get("faction", ""))
		var orig_f: String = str(state["factions"].get(orig_fid, {}).get("name", orig_fid if orig_fid != "" else "无"))
		var cap_f: String = str(state["factions"].get(cap_by_id, {}).get("name", cap_by_id))
		var sk_id: String = str(off.get("skill_id", ""))
		var sk_name: String = str(data.get("skills_by_id", {}).get(sk_id, {}).get("name", "无")) if sk_id != "" else "无"
		var is_my_captive: bool = (cap_by_id == pf)
		var card_bg: Color = InkTheme.PAPER_BG if is_my_captive else Color("#efe5dc")
		var border_col: Color = InkTheme.JADE if is_my_captive else InkTheme.CINNABAR

		var card := PanelContainer.new()
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		card.add_theme_stylebox_override("panel", InkTheme.make_panel_style(card_bg, border_col, 1, 5))
		cv.add_child(card)

		var ch_row := HBoxContainer.new()
		ch_row.add_theme_constant_override("separation", 12)
		card.add_child(ch_row)

		var off_col := Color(str(state["factions"].get(orig_fid, {}).get("color", "#7a6f5d")))
		var fp := OfficerPortrait.new(Vector2(62, 76))
		fp.set_officer(off, off_col, sk_name if sk_name != "无" else "")
		ch_row.add_child(fp)

		var info_v := VBoxContainer.new()
		info_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		info_v.add_theme_constant_override("separation", 6)
		ch_row.add_child(info_v)

		var l := Label.new()
		l.text = "%s（统%d 武%d 智%d 政%d 魅%d · 特技:%s）\n原属：%s  |  关押势力：%s" % [
			str(off.get("name", coid)),
			int(st.get("leadership", 0)), int(st.get("might", 0)), int(st.get("intellect", 0)),
			int(st.get("politics", 0)), int(st.get("charisma", 0)),
			sk_name, orig_f, cap_f
		]
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.add_theme_font_override("font", InkTheme.get_font())
		l.add_theme_color_override("font_color", InkTheme.INK_DEEP)
		info_v.add_child(l)

		var act_row := HFlowContainer.new()
		act_row.add_theme_constant_override("h_separation", 8)
		act_row.add_theme_constant_override("v_separation", 6)
		info_v.add_child(act_row)

		if is_my_captive:
			var b_emp := Button.new()
			b_emp.text = "登庸"
			b_emp.disabled = (home_sid == "")
			InkTheme.style_primary_button(b_emp)
			b_emp.pressed.connect(func():
				var r: Dictionary = DomesticEngine.employ_officer(home_sid, coid, state, data)
				var ok_succ: bool = bool(r.get("ok", false)) and bool(r.get("success", false))
				SoundEngine.play("seal" if ok_succ else "click")
				_set_status(str(r.get("msg", "")), ok_succ)
				state_changed.emit()
				_build()
			)
			act_row.add_child(b_emp)

			var b_rel := Button.new()
			b_rel.text = "释放(+12好感)"
			InkTheme.style_jade_button(b_rel)
			b_rel.pressed.connect(func():
				var r: Dictionary = DomesticEngine.dispose_captive(coid, "release", pf, state)
				SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
				_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
				state_changed.emit()
				_build()
			)
			act_row.add_child(b_rel)

			var b_exe := Button.new()
			b_exe.text = "处决(-25好感)"
			InkTheme.style_lacquer_accent_button(b_exe)
			b_exe.pressed.connect(func():
				var r: Dictionary = DomesticEngine.dispose_captive(coid, "execute", pf, state)
				SoundEngine.play("crit" if bool(r.get("ok", false)) else "click")
				_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
				state_changed.emit()
				_build()
			)
			act_row.add_child(b_exe)
		else:
			var rb := Button.new()
			rb.text = "赎回/招揽(500金)"
			InkTheme.style_jade_button(rb)
			rb.pressed.connect(func():
				var r: Dictionary = DiplomacyCorpsEngine.ransom_captive(coid, pf, state)
				SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
				_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
				state_changed.emit()
				_build()
			)
			act_row.add_child(rb)

	if found_cap == 0:
		DialogBase.add_info(cv, "当前天下暂无在押俘虏。", InkTheme.INK_MUTED, 14)

# ---------------------------------------------------------------------------
# Tab 3: 多军团委任 (第 2 / 3 / 4 军团)
# ---------------------------------------------------------------------------
func _build_tab_corps(tabs: TabContainer, pf: String) -> void:
	var corps_s := ScrollContainer.new()
	corps_s.name = "军团委任"
	tabs.add_child(corps_s)
	var co_v := VBoxContainer.new()
	co_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	co_v.add_theme_constant_override("separation", 10)
	corps_s.add_child(co_v)

	DialogBase.add_info(co_v, "可分别设立第 2 / 3 / 4 军团，指派战略方针与目标城池，由 AI 自动托管运行。", InkTheme.INK_MUTED, 14)

	# Corps switcher buttons (2, 3, 4)
	var sw_row := HBoxContainer.new()
	sw_row.add_theme_constant_override("separation", 10)
	co_v.add_child(sw_row)
	for cid in [2, 3, 4]:
		var btn_cid: int = cid
		var exists: bool = state.get("corps", {}).has(str(cid))
		var b := Button.new()
		b.text = "第 %d 军团%s" % [cid, "（已设）" if exists else "（未设）"]
		b.custom_minimum_size = Vector2(150, 38)
		if _selected_corps_id == cid:
			InkTheme.style_primary_button(b)
		elif exists:
			InkTheme.style_jade_button(b)
		b.pressed.connect(func():
			_selected_corps_id = btn_cid
			_build()
		)
		sw_row.add_child(b)

	var corps_key: String = str(_selected_corps_id)
	var cur_corps: Dictionary = state.get("corps", {}).get(corps_key, {})
	var cur_policy: String = str(_draft_policy.get(corps_key, str(cur_corps.get("policy", "develop"))))
	var cur_target_sid: String = str(cur_corps.get("target_sid", ""))

	var info_txt: String = "第 %d 军团当前尚未设立。" % _selected_corps_id
	if not cur_corps.is_empty():
		var t_name: String = "无"
		if cur_target_sid != "" and state["settlements"].has(cur_target_sid):
			t_name = str(state["settlements"][cur_target_sid]["name"])
		info_txt = "第 %d 军团状态：运行中  |  方针：%s  |  目标：%s" % [_selected_corps_id, _policy_name(str(cur_corps.get("policy", "develop"))), t_name]
	DialogBase.add_info(co_v, info_txt, InkTheme.JADE if not cur_corps.is_empty() else InkTheme.INK_MUTED, 14)

	# Policy & Target row
	var cfg_row := HBoxContainer.new()
	cfg_row.add_theme_constant_override("separation", 12)
	co_v.add_child(cfg_row)

	var p_lbl := Label.new()
	p_lbl.text = "战略方针："
	p_lbl.add_theme_font_override("font", InkTheme.get_font())
	cfg_row.add_child(p_lbl)

	var policy_opt := OptionButton.new()
	policy_opt.custom_minimum_size = Vector2(230, 34)
	var sel_p_idx: int = 0
	for i in range(POLICY_DEFS.size()):
		var pd: Dictionary = POLICY_DEFS[i]
		policy_opt.add_item(str(pd["label"]), i)
		policy_opt.set_item_metadata(i, str(pd["id"]))
		if str(pd["id"]) == cur_policy:
			sel_p_idx = i
	policy_opt.selected = sel_p_idx
	policy_opt.item_selected.connect(func(i: int):
		_draft_policy[corps_key] = str(policy_opt.get_item_metadata(i))
	)
	cfg_row.add_child(policy_opt)

	var t_lbl := Label.new()
	t_lbl.text = "目标城池："
	t_lbl.add_theme_font_override("font", InkTheme.get_font())
	cfg_row.add_child(t_lbl)

	var target_opt := OptionButton.new()
	target_opt.custom_minimum_size = Vector2(240, 34)
	target_opt.add_item("（不指定具体目标）", 0)
	target_opt.set_item_metadata(0, "")
	var t_idx: int = 1
	var sel_t_idx: int = 0
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		var ow: String = str(s.get("owner", ""))
		if str(s.get("kind", "")) != "city":
			continue
		var tag: String = "[己] " if ow == pf else ("[空] " if ow == "" else "[敌] ")
		target_opt.add_item("%s%s" % [tag, str(s["name"])], t_idx)
		target_opt.set_item_metadata(t_idx, str(s["id"]))
		if str(s["id"]) == cur_target_sid:
			sel_t_idx = t_idx
		t_idx += 1
	target_opt.selected = sel_t_idx
	cfg_row.add_child(target_opt)

	co_v.add_child(HSeparator.new())
	DialogBase.add_info(co_v, "勾选划归第 %d 军团管理的己方都市：" % _selected_corps_id, InkTheme.INK_DEEP, 15)

	var city_grid := GridContainer.new()
	city_grid.columns = 3
	city_grid.add_theme_constant_override("h_separation", 10)
	city_grid.add_theme_constant_override("v_separation", 6)
	co_v.add_child(city_grid)

	var checks: Array[CheckBox] = []
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if str(s.get("owner", "")) == pf and str(s.get("kind", "")) == "city":
			var cb := CheckBox.new()
			cb.text = "%s（当前第 %d 军团）" % [str(s["name"]), int(s.get("corps_id", 1))]
			cb.set_meta("sid", str(s["id"]))
			cb.button_pressed = (int(s.get("corps_id", 1)) == _selected_corps_id)
			city_grid.add_child(cb)
			checks.append(cb)

	var cb_row := HBoxContainer.new()
	cb_row.add_theme_constant_override("separation", 12)
	co_v.add_child(cb_row)

	var mk_b := Button.new()
	mk_b.text = "委任 / 更新第 %d 军团" % _selected_corps_id
	mk_b.custom_minimum_size = Vector2(210, 40)
	InkTheme.style_primary_button(mk_b)
	mk_b.pressed.connect(func():
		var picked: Array = []
		for ch in checks:
			if ch.button_pressed:
				picked.append(str(ch.get_meta("sid")))
		var pol: String = str(policy_opt.get_item_metadata(policy_opt.selected))
		var t_sid: String = str(target_opt.get_item_metadata(target_opt.selected))
		var r: Dictionary = DiplomacyCorpsEngine.create_corps(_selected_corps_id, pf, pol, t_sid, picked, state)
		SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
		_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
		state_changed.emit()
		_build()
	)
	cb_row.add_child(mk_b)

	var dis_b := Button.new()
	dis_b.text = "解散第 %d 军团" % _selected_corps_id
	dis_b.custom_minimum_size = Vector2(160, 40)
	dis_b.disabled = cur_corps.is_empty()
	dis_b.pressed.connect(func():
		DiplomacyCorpsEngine.disband_corps(_selected_corps_id, pf, state)
		SoundEngine.play("click")
		_set_status("已解散第 %d 军团，其城池已归还主军团。" % _selected_corps_id, true)
		state_changed.emit()
		_build()
	)
	cb_row.add_child(dis_b)

func _policy_name(pol: String) -> String:
	for pd in POLICY_DEFS:
		if str(pd["id"]) == pol:
			return str(pd["label"])
	return pol
