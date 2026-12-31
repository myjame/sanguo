class_name CityPlotDialog
extends DialogBase

## 都市计略弹窗（暗漆军师进言条 + 流言/驱虎吞狼/二虎竞食三大卡片切换 + 目标敌城与挑拨势力选择）

signal state_changed

const PLOT_DEFS: Array = [
	{
		"id": "rumor",
		"name": "流言",
		"cost": 200,
		"card_text": "流言 · 200金\n动摇治安与敌将忠诚",
		"desc": "散播谣言动摇目标敌城民心与守将忠诚（治安 -18、城内敌将忠诚 -10），若忠诚降至 90 以下可遣使登庸招揽。",
		"effect_line": "治安 -18  |  城内守将忠诚 -10  |  消耗 200金 / 20AP",
	},
	{
		"id": "drive_tiger",
		"name": "驱虎吞狼",
		"cost": 400,
		"card_text": "驱虎吞狼 · 400金\n动摇守将·损耗守军气力",
		"desc": "离间目标敌城守将与其主君，成事则令守将离心、守军溃散（守将忠诚 -16、守军兵力 -10%、守军气力 -12）。",
		"effect_line": "守将忠诚 -16  |  守军 -10%  |  气力 -12  |  消耗 400金 / 20AP",
	},
	{
		"id": "two_tigers",
		"name": "二虎竞食",
		"cost": 400,
		"card_text": "二虎竞食 · 400金\n离间两方诸侯自相残杀",
		"desc": "挑拨目标敌城势力与另一方诸侯的关系，令敌对双方好感骤降 -25 并立即破除停战协定。",
		"effect_line": "两方诸侯好感 -25  |  破除停战  |  消耗 400金 / 20AP",
	},
]

var sid: String
var state: Dictionary
var data: Dictionary
var _plot_kind: String = "rumor"
var _target_sid: String = ""
var _second_fid: String = ""
var _status_msg: String = "请选择计略类型与目标敌城，军师将即席估算成算。"
var _status_col: Color = InkTheme.JADE

var _advisor_banner: AdvisorBanner
var _plot_btns: Dictionary = {}
var _desc_lbl: Label
var _target_opt: OptionButton
var _second_row: HBoxContainer
var _second_opt: OptionButton
var _intel_rtl: RichTextLabel
var _exec_btn: Button

func _init(p_sid: String, p_state: Dictionary, p_data: Dictionary, p_default_kind: String = "rumor") -> void:
	sid = p_sid
	state = p_state
	data = p_data
	if p_default_kind in ["rumor", "drive_tiger", "two_tigers"]:
		_plot_kind = p_default_kind
	var s: Dictionary = state.get("settlements", {}).get(sid, {})
	super._init("%s · 都市计略" % str(s.get("name", sid)), 820.0, 580.0)
	_build()

func _get_plot_def(kind: String) -> Dictionary:
	for pd_v in PLOT_DEFS:
		var pd: Dictionary = pd_v
		if str(pd["id"]) == kind:
			return pd
	return PLOT_DEFS[0]

func _build() -> void:
	for c in body_vbox.get_children():
		c.queue_free()
	_plot_btns.clear()

	var s: Dictionary = state.get("settlements", {}).get(sid, {})
	var pf: String = str(s.get("owner", str(state.get("player_faction", ""))))
	var fac: Dictionary = state.get("factions", {}).get(pf, {})

	var res_lbl := DialogBase.add_info(
		body_vbox,
		"城池金钱：%d  |  势力行动力：%d/%d  |  施展计略消耗：20AP" % [
			int(s.get("gold", 0)), int(fac.get("ap", 0)), int(fac.get("max_ap", 120))
		],
		InkTheme.CINNABAR, 14
	)
	res_lbl.add_theme_font_override("font", InkTheme.get_font())

	var st_lbl := DialogBase.add_info(body_vbox, _status_msg, _status_col, 14)
	st_lbl.add_theme_font_override("font", InkTheme.get_font())

	_advisor_banner = AdvisorBanner.new()
	body_vbox.add_child(_advisor_banner)

	# 3 大卡片式计略切换按钮
	var card_row := HBoxContainer.new()
	card_row.add_theme_constant_override("separation", 10)
	body_vbox.add_child(card_row)

	for pd_v in PLOT_DEFS:
		var pd: Dictionary = pd_v
		var pk: String = str(pd["id"])
		var cb := Button.new()
		cb.text = str(pd["card_text"])
		cb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cb.custom_minimum_size = Vector2(0, 74)
		cb.add_theme_font_override("font", InkTheme.get_font())
		cb.add_theme_font_size_override("font_size", 15)
		cb.pressed.connect(func():
			SoundEngine.play("click")
			_plot_kind = pk
			_refresh_plot_selection()
		)
		card_row.add_child(cb)
		_plot_btns[pk] = cb

	# 目标配置宣纸卡片
	var cfg_card := PanelContainer.new()
	cfg_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cfg_card.add_theme_stylebox_override("panel", InkTheme.make_panel_style(InkTheme.PAPER_BG, InkTheme.INK_BORDER, 1, 6))
	body_vbox.add_child(cfg_card)

	var cv := VBoxContainer.new()
	cv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cv.add_theme_constant_override("separation", 12)
	cfg_card.add_child(cv)

	_desc_lbl = Label.new()
	_desc_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_desc_lbl.add_theme_font_override("font", InkTheme.get_font())
	_desc_lbl.add_theme_font_size_override("font_size", 14)
	_desc_lbl.add_theme_color_override("font_color", InkTheme.INK_DEEP)
	cv.add_child(_desc_lbl)

	var t_row := HBoxContainer.new()
	t_row.add_theme_constant_override("separation", 10)
	cv.add_child(t_row)

	var t_lbl := Label.new()
	t_lbl.text = "目标敌城："
	t_lbl.custom_minimum_size = Vector2(118, 0)
	t_lbl.add_theme_font_override("font", InkTheme.get_font())
	t_row.add_child(t_lbl)

	_target_opt = OptionButton.new()
	_target_opt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_target_opt.custom_minimum_size = Vector2(0, 38)
	_target_opt.add_theme_font_override("font", InkTheme.get_font())
	t_row.add_child(_target_opt)

	var officers_dict: Dictionary = state.get("officers", {})
	var city_off_counts: Dictionary = {}
	for oid_v in officers_dict.keys():
		var off: Dictionary = officers_dict[oid_v]
		if bool(off.get("alive", true)) and str(off.get("captured_by", "")) == "" and str(off.get("faction", "")) != "":
			var lid: String = str(off.get("location_id", ""))
			city_off_counts[lid] = int(city_off_counts.get(lid, 0)) + 1

	var enemy_cities: Array[Dictionary] = []
	var settlements_dict: Dictionary = state.get("settlements", {})
	for t_sid_v in settlements_dict.keys():
		var ts: Dictionary = settlements_dict[t_sid_v]
		var ow: String = str(ts.get("owner", ""))
		if str(ts.get("kind", "")) == "city" and ow != "" and ow != pf:
			enemy_cities.append(ts)

	var sel_t_idx: int = 0
	for i in range(enemy_cities.size()):
		var ts: Dictionary = enemy_cities[i]
		var t_id: String = str(ts.get("id", ""))
		var t_ow: String = str(ts.get("owner", ""))
		var t_fname: String = str(state.get("factions", {}).get(t_ow, {}).get("name", t_ow))
		var g_cnt: int = int(city_off_counts.get(t_id, 0))
		_target_opt.add_item("%s · %s | 治安%d | 守将%d人" % [str(ts.get("name", t_id)), t_fname, int(ts.get("public_order", 0)), g_cnt], i)
		_target_opt.set_item_metadata(i, t_id)
		if t_id == _target_sid:
			sel_t_idx = i

	if enemy_cities.size() > 0:
		_target_opt.selected = sel_t_idx
		_target_sid = str(_target_opt.get_item_metadata(sel_t_idx))
	else:
		_target_sid = ""
	_target_opt.item_selected.connect(func(idx: int):
		_target_sid = str(_target_opt.get_item_metadata(idx))
		_rebuild_second_factions(pf)
		_refresh_advice()
	)

	# 二虎竞食专用：挑拨对象势力下拉框
	_second_row = HBoxContainer.new()
	_second_row.add_theme_constant_override("separation", 10)
	cv.add_child(_second_row)

	var s_lbl := Label.new()
	s_lbl.text = "挑拨对象势力："
	s_lbl.custom_minimum_size = Vector2(118, 0)
	s_lbl.add_theme_font_override("font", InkTheme.get_font())
	_second_row.add_child(s_lbl)

	_second_opt = OptionButton.new()
	_second_opt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_second_opt.custom_minimum_size = Vector2(0, 38)
	_second_opt.add_theme_font_override("font", InkTheme.get_font())
	_second_opt.item_selected.connect(func(idx: int):
		_second_fid = str(_second_opt.get_item_metadata(idx))
	)
	_second_row.add_child(_second_opt)

	_rebuild_second_factions(pf)

	# 暗漆情报卡：预期战果与目标敌城详况
	var intel_card := PanelContainer.new()
	intel_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	intel_card.size_flags_vertical = Control.SIZE_EXPAND_FILL
	intel_card.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(6, 2, InkTheme.LACQUER_CARD))
	body_vbox.add_child(intel_card)

	_intel_rtl = RichTextLabel.new()
	_intel_rtl.bbcode_enabled = true
	_intel_rtl.scroll_active = false
	_intel_rtl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_intel_rtl.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_intel_rtl.add_theme_font_override("normal_font", InkTheme.get_font())
	_intel_rtl.add_theme_font_size_override("normal_font_size", 14)
	_intel_rtl.add_theme_color_override("default_color", InkTheme.IVORY_TEXT)
	intel_card.add_child(_intel_rtl)

	# 底部主按钮
	var act_row := HBoxContainer.new()
	act_row.alignment = BoxContainer.ALIGNMENT_END
	body_vbox.add_child(act_row)

	_exec_btn = Button.new()
	_exec_btn.text = "施展计略 (20AP)"
	_exec_btn.custom_minimum_size = Vector2(240, 44)
	InkTheme.style_primary_button(_exec_btn)
	_exec_btn.pressed.connect(_on_exec_pressed)
	act_row.add_child(_exec_btn)

	_refresh_plot_selection()

func _rebuild_second_factions(pf: String) -> void:
	if _second_opt == null:
		return
	_second_opt.clear()
	var target_owner: String = ""
	if _target_sid != "" and state.get("settlements", {}).has(_target_sid):
		target_owner = str(state["settlements"][_target_sid].get("owner", ""))
	var f_idx: int = 0
	var sel_idx: int = 0
	var facs: Dictionary = state.get("factions", {})
	for fid_v in facs.keys():
		var fid: String = str(fid_v)
		if fid == pf or fid == target_owner or fid == "bandit":
			continue
		var f: Dictionary = facs[fid]
		if not bool(f.get("active", false)):
			continue
		_second_opt.add_item(str(f.get("name", fid)), f_idx)
		_second_opt.set_item_metadata(f_idx, fid)
		if fid == _second_fid:
			sel_idx = f_idx
		f_idx += 1
	if f_idx > 0:
		_second_opt.selected = sel_idx
		_second_fid = str(_second_opt.get_item_metadata(sel_idx))
	else:
		_second_fid = ""

func _refresh_plot_selection() -> void:
	for pk_v in _plot_btns.keys():
		var pk: String = str(pk_v)
		var btn: Button = _plot_btns[pk]
		if pk == _plot_kind:
			InkTheme.style_lacquer_accent_button(btn)
		else:
			InkTheme.style_lacquer_button(btn)
	var pd: Dictionary = _get_plot_def(_plot_kind)
	_desc_lbl.text = "【%s】%s" % [str(pd["name"]), str(pd["desc"])]
	_second_row.visible = (_plot_kind == "two_tigers")
	_refresh_advice()

func _refresh_advice() -> void:
	var s: Dictionary = state.get("settlements", {}).get(sid, {})
	var pf: String = str(s.get("owner", str(state.get("player_faction", ""))))
	var fac: Dictionary = state.get("factions", {}).get(pf, {})
	var pf_col := Color(str(fac.get("color", "#3c6e63")))
	var pd: Dictionary = _get_plot_def(_plot_kind)
	var cost: int = int(pd.get("cost", 200))

	if _target_sid == "":
		_exec_btn.disabled = true
		_advisor_banner.show_advice(AdvisorEngine.advise_rate(pf, 0.0, str(pd["name"]), state, data), pf_col)
		_refresh_intel_card({}, pd)
		return

	var needs_second_missing: bool = (_plot_kind == "two_tigers" and _second_fid == "")
	_exec_btn.disabled = (int(s.get("gold", 0)) < cost or int(fac.get("ap", 0)) < 20 or needs_second_missing)

	var true_rate: float = AdvisorEngine.calc_city_plot_rate(sid, _target_sid, _plot_kind, state, data)
	var ts: Dictionary = state.get("settlements", {}).get(_target_sid, {})
	var t_name: String = str(ts.get("name", _target_sid))
	var advice: Dictionary = AdvisorEngine.advise_rate(pf, true_rate, "对%s施展%s" % [t_name, str(pd["name"])], state, data)
	_advisor_banner.show_advice(advice, pf_col)
	_refresh_intel_card(ts, pd)

func _refresh_intel_card(ts: Dictionary, pd: Dictionary) -> void:
	if _intel_rtl == null:
		return
	if ts.is_empty():
		_intel_rtl.text = "[color=#e5c878]当前暂无可选敌方都市[/color]"
		return
	var t_ow: String = str(ts.get("owner", ""))
	var t_fname: String = str(state.get("factions", {}).get(t_ow, {}).get("name", t_ow))
	var has_sh: bool = DomesticEngine.count_building_power(sid, "strategy_hall", state) > 0
	var sh_txt: String = "[color=#8dd3a5]已建计略府（成功率 +12%）[/color]" if has_sh else "[color=#b5a894]未建计略府（建造后成功率 +12%）[/color]"
	var officers_here: Array[String] = []
	for oid_v in state.get("officers", {}).keys():
		var off: Dictionary = state["officers"][oid_v]
		if bool(off.get("alive", true)) and str(off.get("captured_by", "")) == "" and str(off.get("location_id", "")) == _target_sid and str(off.get("faction", "")) == t_ow:
			officers_here.append("%s(忠%d/智%d)" % [str(off.get("name", oid_v)), int(off.get("loyalty", 0)), int(off.get("stats", {}).get("intellect", 0))])
	var off_line: String = "、".join(officers_here.slice(0, 6)) if not officers_here.is_empty() else "无驻城将领"
	if officers_here.size() > 6:
		off_line += " 等%d人" % officers_here.size()
	_intel_rtl.text = "[color=#e5c878]预期战果：[/color]%s\n[color=#e5c878]目标情报：[/color]%s（%s） |  兵力 %d  |  治安 %d  |  气力 %d\n[color=#e5c878]驻城敌将：[/color]%s\n[color=#e5c878]城池加成：[/color]%s" % [
		str(pd.get("effect_line", "")),
		str(ts.get("name", _target_sid)), t_fname,
		int(ts.get("troops", 0)), int(ts.get("public_order", 0)), int(ts.get("spirit", 0)),
		off_line, sh_txt
	]

func _on_exec_pressed() -> void:
	if _target_sid == "":
		return
	var sec: String = _second_fid if _plot_kind == "two_tigers" else ""
	GameStateBuilder.push_undo(state)
	var res: Dictionary = DomesticEngine.city_plot(sid, _target_sid, _plot_kind, sec, state, data)
	var ok: bool = bool(res.get("ok", false))
	var succ: bool = bool(res.get("success", ok))
	SoundEngine.play("seal" if (ok and succ) else "click")
	_status_msg = str(res.get("msg", ""))
	_status_col = InkTheme.JADE if (ok and succ) else InkTheme.CINNABAR
	state_changed.emit()
	_build()
