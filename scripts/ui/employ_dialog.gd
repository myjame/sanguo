class_name EmployDialog
extends DialogBase

## 登庸贤才弹窗（暗漆军师进言条 + 三类筛选列表 + 武将肖像与五维雷达 + 遣使登庸）

signal state_changed

const FILTER_DEFS: Array = [
	{"id": "free",      "label": "在野贤才"},
	{"id": "captive",   "label": "狱中俘虏"},
	{"id": "enemy_low", "label": "敌方低忠"},
]

var sid: String
var state: Dictionary
var data: Dictionary

var _filter_mode: String = "free"
var _selected_oid: String = ""
var _auto_picked_tab: bool = false
var _status_msg: String = "请选择候选贤才，军师将即席估算登庸把握。"
var _status_col: Color = InkTheme.JADE

var _advisor_banner: AdvisorBanner
var _item_list: ItemList
var _cand_ids: Array[String] = []
var _portrait: OfficerPortrait
var _radar: StatRadarView
var _detail_rtl: RichTextLabel
var _employ_btn: Button

func _init(p_sid: String, p_state: Dictionary, p_data: Dictionary) -> void:
	sid = p_sid
	state = p_state
	data = p_data
	var s: Dictionary = state.get("settlements", {}).get(sid, {})
	super._init("%s · 登庸贤才" % str(s.get("name", sid)), 920.0, 640.0)
	_build()

func _collect_candidates(mode: String, pf: String) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	var officers_dict: Dictionary = state.get("officers", {})
	for oid_v in officers_dict.keys():
		var off: Dictionary = officers_dict[oid_v]
		if not bool(off.get("alive", true)):
			continue
		var fac_id: String = str(off.get("faction", ""))
		var cap_by: String = str(off.get("captured_by", ""))
		var loy: int = int(off.get("loyalty", 0))
		var match_ok: bool = false
		if mode == "free":
			match_ok = (fac_id == "" and cap_by == "")
		elif mode == "captive":
			match_ok = (cap_by == pf)
		elif mode == "enemy_low":
			match_ok = (fac_id != "" and fac_id != pf and cap_by == "" and loy < 90)
		if match_ok:
			out.append(off)
	out.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		if mode == "enemy_low":
			var la: int = int(a.get("loyalty", 0))
			var lb: int = int(b.get("loyalty", 0))
			if la != lb:
				return la < lb
		var sa: Dictionary = a.get("stats", {})
		var sb: Dictionary = b.get("stats", {})
		var sum_a: int = int(sa.get("leadership", 0)) + int(sa.get("might", 0)) + int(sa.get("intellect", 0)) + int(sa.get("politics", 0)) + int(sa.get("charisma", 0))
		var sum_b: int = int(sb.get("leadership", 0)) + int(sb.get("might", 0)) + int(sb.get("intellect", 0)) + int(sb.get("politics", 0)) + int(sb.get("charisma", 0))
		return sum_a > sum_b
	)
	return out

func _build() -> void:
	for c in body_vbox.get_children():
		c.queue_free()

	var s: Dictionary = state.get("settlements", {}).get(sid, {})
	var pf: String = str(s.get("owner", str(state.get("player_faction", ""))))
	var fac: Dictionary = state.get("factions", {}).get(pf, {})

	if not _auto_picked_tab:
		_auto_picked_tab = true
		if _collect_candidates(_filter_mode, pf).is_empty():
			for fd_v in FILTER_DEFS:
				var fd: Dictionary = fd_v
				var fid_key: String = str(fd["id"])
				if not _collect_candidates(fid_key, pf).is_empty():
					_filter_mode = fid_key
					break

	var res_lbl := DialogBase.add_info(
		body_vbox,
		"城池金钱：%d  |  势力行动力：%d/%d  |  每次登庸消耗：100金 / 20AP" % [
			int(s.get("gold", 0)), int(fac.get("ap", 0)), int(fac.get("max_ap", 120))
		],
		InkTheme.CINNABAR, 14
	)
	res_lbl.add_theme_font_override("font", InkTheme.get_font())

	var st_lbl := DialogBase.add_info(body_vbox, _status_msg, _status_col, 14)
	st_lbl.add_theme_font_override("font", InkTheme.get_font())

	_advisor_banner = AdvisorBanner.new()
	body_vbox.add_child(_advisor_banner)

	var main_row := HBoxContainer.new()
	main_row.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	main_row.size_flags_vertical = Control.SIZE_EXPAND_FILL
	main_row.custom_minimum_size = Vector2(0, 360)
	main_row.add_theme_constant_override("separation", 14)
	body_vbox.add_child(main_row)

	# 左侧：3个筛选按钮 + ItemList
	var left_v := VBoxContainer.new()
	left_v.custom_minimum_size = Vector2(380, 0)
	left_v.size_flags_vertical = Control.SIZE_EXPAND_FILL
	left_v.add_theme_constant_override("separation", 8)
	main_row.add_child(left_v)

	var filter_row := HBoxContainer.new()
	filter_row.add_theme_constant_override("separation", 6)
	left_v.add_child(filter_row)

	for fd_v in FILTER_DEFS:
		var fd: Dictionary = fd_v
		var f_id: String = str(fd["id"])
		var cnt: int = _collect_candidates(f_id, pf).size()
		var fb := Button.new()
		fb.text = "%s (%d)" % [str(fd["label"]), cnt]
		fb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		fb.custom_minimum_size = Vector2(0, 34)
		fb.add_theme_font_size_override("font_size", 13)
		if _filter_mode == f_id:
			InkTheme.style_primary_button(fb)
		else:
			InkTheme.style_jade_button(fb)
		fb.pressed.connect(func():
			SoundEngine.play("click")
			_filter_mode = f_id
			_selected_oid = ""
			_build()
		)
		filter_row.add_child(fb)

	_item_list = ItemList.new()
	_item_list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_item_list.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_item_list.custom_minimum_size = Vector2(360, 310)
	_item_list.add_theme_font_override("font", InkTheme.get_font())
	_item_list.add_theme_font_size_override("font_size", 13)
	_item_list.item_selected.connect(func(idx: int):
		if idx >= 0 and idx < _cand_ids.size():
			_selected_oid = _cand_ids[idx]
			SoundEngine.play("click")
			_refresh_detail_and_advice()
	)
	left_v.add_child(_item_list)

	var cands: Array[Dictionary] = _collect_candidates(_filter_mode, pf)
	_cand_ids.clear()
	var sel_idx: int = -1
	for i in range(cands.size()):
		var off: Dictionary = cands[i]
		var oid: String = str(off.get("id", ""))
		_cand_ids.append(oid)
		var st: Dictionary = off.get("stats", {})
		var orig_f: String = str(off.get("faction", ""))
		var tag: String = "在野"
		if _filter_mode == "captive":
			tag = "俘"
		elif orig_f != "":
			var f_info: Dictionary = state.get("factions", {}).get(orig_f, {})
			tag = str(f_info.get("name", orig_f)).left(2)
		var row_txt: String = "[%s] %s · 统%d 武%d 智%d 政%d" % [
			tag, str(off.get("name", oid)),
			int(st.get("leadership", 0)), int(st.get("might", 0)),
			int(st.get("intellect", 0)), int(st.get("politics", 0)),
		]
		if _filter_mode == "enemy_low":
			row_txt += " · 忠%d" % int(off.get("loyalty", 0))
		_item_list.add_item(row_txt)
		if oid == _selected_oid:
			sel_idx = i

	if sel_idx < 0 and _cand_ids.size() > 0:
		sel_idx = 0
		_selected_oid = _cand_ids[0]
	if sel_idx >= 0:
		_item_list.select(sel_idx)

	# 右侧：暗漆候选人详情卡片
	var right_card := PanelContainer.new()
	right_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	right_card.size_flags_vertical = Control.SIZE_EXPAND_FILL
	right_card.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(8, 2, InkTheme.LACQUER_CARD))
	main_row.add_child(right_card)

	var rv := VBoxContainer.new()
	rv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	rv.size_flags_vertical = Control.SIZE_EXPAND_FILL
	rv.add_theme_constant_override("separation", 10)
	right_card.add_child(rv)

	var top_vis := HBoxContainer.new()
	top_vis.alignment = BoxContainer.ALIGNMENT_CENTER
	top_vis.add_theme_constant_override("separation", 16)
	rv.add_child(top_vis)

	_portrait = OfficerPortrait.new(Vector2(108, 134))
	top_vis.add_child(_portrait)

	_radar = StatRadarView.new(Vector2(172, 134))
	top_vis.add_child(_radar)

	_detail_rtl = RichTextLabel.new()
	_detail_rtl.bbcode_enabled = true
	_detail_rtl.scroll_active = false
	_detail_rtl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_detail_rtl.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_detail_rtl.add_theme_font_override("normal_font", InkTheme.get_font())
	_detail_rtl.add_theme_font_size_override("normal_font_size", 14)
	_detail_rtl.add_theme_color_override("default_color", InkTheme.IVORY_TEXT)
	rv.add_child(_detail_rtl)

	var btn_row := HBoxContainer.new()
	btn_row.alignment = BoxContainer.ALIGNMENT_END
	rv.add_child(btn_row)

	_employ_btn = Button.new()
	_employ_btn.text = "遣使登庸 (100金/20AP)"
	_employ_btn.custom_minimum_size = Vector2(230, 42)
	InkTheme.style_lacquer_accent_button(_employ_btn)
	_employ_btn.pressed.connect(_on_employ_pressed)
	btn_row.add_child(_employ_btn)

	_refresh_detail_and_advice()

func _refresh_detail_and_advice() -> void:
	var s: Dictionary = state.get("settlements", {}).get(sid, {})
	var pf: String = str(s.get("owner", str(state.get("player_faction", ""))))
	var fac: Dictionary = state.get("factions", {}).get(pf, {})
	var pf_col := Color(str(fac.get("color", "#3c6e63")))

	if _selected_oid == "" or not state.get("officers", {}).has(_selected_oid):
		_portrait.clear_officer()
		_radar.set_stats({}, {})
		_detail_rtl.text = "[color=#e5c878]当前分类暂无可选人才[/color]\n\n可切换上方筛选按钮，或在敌城施展【流言】动摇敌将忠诚后再次遣使招揽。"
		_employ_btn.disabled = true
		var adv_empty: Dictionary = AdvisorEngine.advise_rate(pf, 0.0, "登庸贤才", state, data)
		_advisor_banner.show_advice(adv_empty, pf_col)
		return

	var off: Dictionary = state["officers"][_selected_oid]
	var off_name: String = str(off.get("name", _selected_oid))
	var c_name: String = str(off.get("courtesy_name", ""))
	var st: Dictionary = off.get("stats", {})
	var apt: Dictionary = off.get("aptitudes", {})
	var off_fac: String = str(off.get("faction", ""))
	var f_info: Dictionary = state.get("factions", {}).get(off_fac, {})
	var f_name: String = str(f_info.get("name", "在野无主")) if off_fac != "" else "在野无主"
	var f_col := Color(str(f_info.get("color", "#8a7f6d"))) if off_fac != "" else Color("#8a7f6d")
	var sk_id: String = str(off.get("skill_id", ""))
	var sk_info: Dictionary = data.get("skills_by_id", {}).get(sk_id, {})
	var sk_name: String = str(sk_info.get("name", "无")) if sk_id != "" else "无"
	var sk_desc: String = str(sk_info.get("summary", "无特殊特技。")) if sk_id != "" else "无特殊特技。"
	var cap_tag: String = "（狱中俘虏）" if str(off.get("captured_by", "")) != "" else ""
	var loc_id: String = str(off.get("location_id", ""))
	var loc_name: String = str(state.get("settlements", {}).get(loc_id, {}).get("name", "流寓四方")) if loc_id != "" else "流寓四方"
	var born_y: int = int(off.get("born", 0))
	var died_y: int = int(off.get("died", 0))
	var loy_str: String = "—" if off_fac == "" else str(int(off.get("loyalty", 0)))

	_portrait.set_officer(off, f_col, sk_name if sk_name != "无" else "")
	_radar.set_stats(st, apt)

	var loy_aff_raw: String = str(off.get("loyalty_affinity", "normal"))
	var loy_aff_cn: String = "重义" if loy_aff_raw == "high" else ("轻义" if loy_aff_raw == "low" else "寻常")
	var title_line: String = off_name + (("（字%s）" % c_name) if c_name != "" else "") + cap_tag
	_detail_rtl.text = "[color=#e5c878]%s[/color]\n归属：%s  |  所在：%s  |  忠诚：%s\n生卒：%d–%d 年  |  义理：%s\n特技：[color=#f0c954]【%s】[/color] %s\n五维：统%d / 武%d / 智%d / 政%d / 魅%d" % [
		title_line, f_name, loc_name, loy_str,
		born_y, died_y, loy_aff_cn,
		sk_name, sk_desc,
		int(st.get("leadership", 0)), int(st.get("might", 0)),
		int(st.get("intellect", 0)), int(st.get("politics", 0)), int(st.get("charisma", 0))
	]

	_employ_btn.disabled = (int(s.get("gold", 0)) < 100 or int(fac.get("ap", 0)) < 20)

	var true_rate: float = AdvisorEngine.calc_employ_rate(sid, _selected_oid, state, data)
	var advice: Dictionary = AdvisorEngine.advise_rate(pf, true_rate, "登庸%s" % off_name, state, data)
	_advisor_banner.show_advice(advice, pf_col)

func _on_employ_pressed() -> void:
	if _selected_oid == "":
		return
	GameStateBuilder.push_undo(state)
	var res: Dictionary = DomesticEngine.employ_officer(sid, _selected_oid, state, data)
	var ok: bool = bool(res.get("ok", false))
	var succ: bool = bool(res.get("success", false))
	SoundEngine.play("seal" if (ok and succ) else "click")
	_status_msg = str(res.get("msg", ""))
	_status_col = InkTheme.JADE if (ok and succ) else InkTheme.CINNABAR
	if ok and succ:
		_selected_oid = ""
	state_changed.emit()
	_build()
