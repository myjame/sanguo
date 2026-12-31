class_name EndingDialog
extends DialogBase

## 史诗通关 / 败北竹简结算卷轴弹窗

signal return_to_title

var state: Dictionary
var data: Dictionary

func _init(p_state: Dictionary, p_data: Dictionary) -> void:
	state = p_state
	data = p_data
	var is_win: bool = (str(state.get("outcome", "")) == "victory")
	super._init("盛典结算 · 史册留名" if is_win else "终局结算 · 卷土重来", 820.0, 580.0)
	_build()

func _build() -> void:
	var outcome: String = str(state.get("outcome", ""))
	var is_win: bool = (outcome == "victory")
	var is_challenge: bool = (str(state.get("mode", "campaign")) == "challenge")
	var cheat_used: bool = bool(state.get("cheat_used", false))

	var pf: String = str(state.get("player_faction", ""))
	var fdict: Dictionary = state.get("factions", {})
	var pf_fac: Dictionary = fdict.get(pf, {})
	var fcol: Color = Color(str(pf_fac.get("color", "#5a8da8")))
	var fac_name: String = str(pf_fac.get("name", pf))
	var leader_name: String = str(pf_fac.get("leader_name", ""))
	var rank_info: Dictionary = GameStateBuilder.get_rank_info(str(pf_fac.get("imperial_rank", "prefect")))
	var rank_name: String = str(rank_info.get("name", "太守"))

	body_vbox.add_theme_constant_override("separation", 14)

	# 1. 顶部暗漆鎏金盛典横幅（含左右对称祥云纹饰）
	var banner := PanelContainer.new()
	banner.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var banner_bg: Color = Color("#3b1a16") if is_win else Color("#1c1a18")
	var banner_bd: Color = InkTheme.BRASS_LIGHT if is_win else Color("#7d7261")
	var bsb := InkTheme.make_lacquer_panel(8, 2, banner_bg)
	bsb.border_color = banner_bd
	bsb.content_margin_left = 18
	bsb.content_margin_right = 18
	bsb.content_margin_top = 18
	bsb.content_margin_bottom = 18
	banner.add_theme_stylebox_override("panel", bsb)
	body_vbox.add_child(banner)

	var banner_hbox := HBoxContainer.new()
	banner_hbox.alignment = BoxContainer.ALIGNMENT_CENTER
	banner_hbox.add_theme_constant_override("separation", 16)
	banner.add_child(banner_hbox)

	banner_hbox.add_child(_make_cloud_ornament(is_win, false))

	var banner_title: String = "霸业折戟 · 卷土重来"
	if is_win:
		banner_title = "决战称霸 · 大获全胜" if is_challenge else "千秋帝业 · 四海一统"
	var bt_col: Color = Color("#f5d782") if is_win else Color("#c9bfb0")
	var title_v := VBoxContainer.new()
	title_v.alignment = BoxContainer.ALIGNMENT_CENTER
	title_v.add_theme_constant_override("separation", 4)
	banner_hbox.add_child(title_v)

	var bt_lbl := Label.new()
	bt_lbl.text = banner_title
	bt_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	bt_lbl.add_theme_font_override("font", InkTheme.get_font())
	bt_lbl.add_theme_font_size_override("font_size", 28)
	bt_lbl.add_theme_color_override("font_color", bt_col)
	title_v.add_child(bt_lbl)

	var sc_lbl := Label.new()
	sc_lbl.text = str(state.get("scenario_name", ""))
	sc_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sc_lbl.add_theme_font_override("font", InkTheme.get_font())
	sc_lbl.add_theme_font_size_override("font_size", 14)
	sc_lbl.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
	title_v.add_child(sc_lbl)

	banner_hbox.add_child(_make_cloud_ornament(is_win, true))

	# 2. 中央暗漆名将御览区
	var hero_card := PanelContainer.new()
	hero_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var hsb := InkTheme.make_lacquer_panel(8, 2, InkTheme.LACQUER_CARD)
	hsb.border_color = InkTheme.BRASS_BORDER if is_win else Color("#6e6558")
	hsb.content_margin_left = 18
	hsb.content_margin_right = 18
	hsb.content_margin_top = 16
	hsb.content_margin_bottom = 16
	hero_card.add_theme_stylebox_override("panel", hsb)
	body_vbox.add_child(hero_card)

	var hero_hbox := HBoxContainer.new()
	hero_hbox.add_theme_constant_override("separation", 20)
	hero_card.add_child(hero_hbox)

	var leader_off: Dictionary = _find_officer_by_name(leader_name)
	var portrait := OfficerPortrait.new(Vector2(124, 154))
	portrait.set_officer(leader_off, fcol, "")
	hero_hbox.add_child(portrait)

	var info_v := VBoxContainer.new()
	info_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	info_v.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	info_v.add_theme_constant_override("separation", 7)
	hero_hbox.add_child(info_v)

	var reason_txt: String = str(state.get("outcome_reason", "天下大势已定。"))
	var reason_lbl := Label.new()
	reason_lbl.text = reason_txt
	reason_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	reason_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	reason_lbl.add_theme_font_override("font", InkTheme.get_font())
	reason_lbl.add_theme_font_size_override("font_size", 18)
	reason_lbl.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT if is_win else InkTheme.IVORY_TEXT)
	info_v.add_child(reason_lbl)

	info_v.add_child(HSeparator.new())

	_add_kv(info_v, "势力 / 君主", "%s  ·  %s" % [fac_name, leader_name], InkTheme.IVORY_TEXT)
	_add_kv(info_v, "终局日期", GameStateBuilder.format_date(state), InkTheme.IVORY_TEXT)
	_add_kv(info_v, "总耗时回合", "第 %d 旬" % int(state.get("turn", 1)), InkTheme.IVORY_TEXT)
	_add_kv(info_v, "最终官爵", rank_name, InkTheme.BRASS_LIGHT)

	var hof_txt: String = ""
	var hof_col: Color = InkTheme.MUTED_GOLD
	if is_win:
		hof_txt = "已载入名人堂 [神策]" if cheat_used else "已载入名人堂（正统通史）"
		hof_col = InkTheme.BRASS_LIGHT if cheat_used else Color("#8be0c8")
	else:
		hof_txt = "未载入名人堂（败北 · 含 [神策] 记录）" if cheat_used else "未载入名人堂（败北）"
		hof_col = Color("#d99c8c")
	_add_kv(info_v, "名人堂记录", hof_txt, hof_col)

	# 3. 战绩总览 4 格数据卡
	var stats := _compute_summary_stats(pf)
	var grid := GridContainer.new()
	grid.columns = 4
	grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	grid.add_theme_constant_override("h_separation", 12)
	body_vbox.add_child(grid)

	grid.add_child(_make_stat_card("执掌城池数", str(int(stats["cities"])), "另辖关%d 港%d" % [int(stats["gates"]), int(stats["ports"])], InkTheme.CINNABAR))
	grid.add_child(_make_stat_card("总兵力", str(int(stats["troops"])), "守备与在野合算", InkTheme.JADE))
	grid.add_child(_make_stat_card("技巧与PK能力", str(int(stats["techs_abilities"])), "技巧%d · 能力%d" % [int(stats["tech_cnt"]), int(stats["ability_cnt"])], InkTheme.GOLD))
	grid.add_child(_make_stat_card("本局功勋解锁", str(int(stats["ach_cnt"])), "项功勋印记", Color("#6b4f8c")))

	# 4. 底部双主按钮
	var spacer := Control.new()
	spacer.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body_vbox.add_child(spacer)

	var btn_row := HBoxContainer.new()
	btn_row.alignment = BoxContainer.ALIGNMENT_CENTER
	btn_row.add_theme_constant_override("separation", 24)
	body_vbox.add_child(btn_row)

	var stay_btn := Button.new()
	stay_btn.text = "留驻舆图观摩"
	stay_btn.custom_minimum_size = Vector2(200, 44)
	InkTheme.style_jade_button(stay_btn)
	stay_btn.pressed.connect(func():
		SoundEngine.play("click")
		closed.emit()
		queue_free()
	)
	btn_row.add_child(stay_btn)

	var title_btn := Button.new()
	title_btn.text = "返回主菜单"
	title_btn.custom_minimum_size = Vector2(200, 44)
	InkTheme.style_primary_button(title_btn)
	title_btn.pressed.connect(func():
		SoundEngine.play("seal")
		return_to_title.emit()
		closed.emit()
		queue_free()
	)
	btn_row.add_child(title_btn)

func _compute_summary_stats(pf: String) -> Dictionary:
	var cities: int = 0
	var gates: int = 0
	var ports: int = 0
	var troops: int = 0

	var sdict: Dictionary = state.get("settlements", {})
	for sid_v in sdict.keys():
		var s: Dictionary = sdict[sid_v]
		if str(s.get("owner", "")) != pf:
			continue
		var ks: String = str(s.get("kind", "city"))
		if ks == "city":
			cities += 1
		elif ks == "gate":
			gates += 1
		elif ks == "port":
			ports += 1
		troops += int(s.get("troops", 0))

	var udict: Dictionary = state.get("units", {})
	for uid_v in udict.keys():
		var u: Dictionary = udict[uid_v]
		if str(u.get("faction", "")) == pf and int(u.get("troops", 0)) > 0:
			troops += int(u.get("troops", 0))

	var pf_fac: Dictionary = state.get("factions", {}).get(pf, {})
	var unlocked_techs: Array = pf_fac.get("unlocked_techs", [])
	var tech_cnt: int = unlocked_techs.size()
	var unlocked_ab: Dictionary = pf_fac.get("unlocked_abilities", {})
	var ability_cnt: int = 0
	for ak_v in unlocked_ab.keys():
		var av: Variant = unlocked_ab[ak_v]
		if av is bool:
			if bool(av):
				ability_cnt += 1
		elif av is int or av is float:
			if int(av) > 0:
				ability_cnt += 1
		else:
			ability_cnt += 1

	var pending_ach: Array = state.get("pending_achievements", [])
	return {
		"cities": cities,
		"gates": gates,
		"ports": ports,
		"troops": troops,
		"tech_cnt": tech_cnt,
		"ability_cnt": ability_cnt,
		"techs_abilities": tech_cnt + ability_cnt,
		"ach_cnt": pending_ach.size(),
	}

func _make_stat_card(label_txt: String, value_txt: String, sub_txt: String, accent: Color) -> PanelContainer:
	var card := PanelContainer.new()
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var sb := InkTheme.make_panel_style(InkTheme.PAPER_BG, accent, 2, 6)
	sb.shadow_size = 2
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 12
	sb.content_margin_bottom = 12
	card.add_theme_stylebox_override("panel", sb)

	var v := VBoxContainer.new()
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_theme_constant_override("separation", 4)
	card.add_child(v)

	var l_top := Label.new()
	l_top.text = label_txt
	l_top.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l_top.add_theme_font_override("font", InkTheme.get_font())
	l_top.add_theme_font_size_override("font_size", 14)
	l_top.add_theme_color_override("font_color", InkTheme.INK_MUTED)
	v.add_child(l_top)

	var l_val := Label.new()
	l_val.text = value_txt
	l_val.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l_val.add_theme_font_override("font", InkTheme.get_font())
	l_val.add_theme_font_size_override("font_size", 28)
	l_val.add_theme_color_override("font_color", accent.darkened(0.1))
	v.add_child(l_val)

	var l_sub := Label.new()
	l_sub.text = sub_txt
	l_sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l_sub.add_theme_font_override("font", InkTheme.get_font())
	l_sub.add_theme_font_size_override("font_size", 12)
	l_sub.add_theme_color_override("font_color", InkTheme.INK_MUTED)
	v.add_child(l_sub)

	return card

func _add_kv(parent: Node, k_txt: String, v_txt: String, v_col: Color) -> void:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	parent.add_child(row)

	var kl := Label.new()
	kl.text = k_txt + "："
	kl.custom_minimum_size = Vector2(96, 0)
	kl.add_theme_font_override("font", InkTheme.get_font())
	kl.add_theme_font_size_override("font_size", 14)
	kl.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
	row.add_child(kl)

	var vl := Label.new()
	vl.text = v_txt
	vl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	vl.add_theme_font_override("font", InkTheme.get_font())
	vl.add_theme_font_size_override("font_size", 15)
	vl.add_theme_color_override("font_color", v_col)
	row.add_child(vl)

func _make_cloud_ornament(is_win: bool, flip: bool) -> Control:
	var c := _CloudOrnament.new(is_win, flip)
	c.custom_minimum_size = Vector2(96, 48)
	c.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	return c

func _find_officer_by_name(name_s: String) -> Dictionary:
	if name_s == "":
		return {}
	var odict: Dictionary = state.get("officers", {})
	for oid_v in odict.keys():
		var off: Dictionary = odict[oid_v]
		if str(off.get("name", "")) == name_s:
			return off
	var by_name: Dictionary = data.get("officers_by_name", {})
	if by_name.has(name_s):
		return by_name[name_s]
	return {}

class _CloudOrnament extends Control:
	var _is_win: bool = true
	var _flip: bool = false

	func _init(p_win: bool, p_flip: bool) -> void:
		_is_win = p_win
		_flip = p_flip
		mouse_filter = Control.MOUSE_FILTER_IGNORE

	func _draw() -> void:
		var w: float = size.x
		var h: float = size.y
		var cy: float = h * 0.5
		var col: Color = Color("#e5c878") if _is_win else Color("#8f8472")
		var soft: Color = Color(col.r, col.g, col.b, 0.55)
		var dir: float = -1.0 if _flip else 1.0
		var ox: float = w if _flip else 0.0

		# 对称鎏金祥云卷纹
		draw_line(Vector2(ox + dir * 6.0, cy), Vector2(ox + dir * 82.0, cy), col, 2.0)
		draw_line(Vector2(ox + dir * 20.0, cy - 10.0), Vector2(ox + dir * 66.0, cy - 10.0), soft, 1.3)
		draw_line(Vector2(ox + dir * 20.0, cy + 10.0), Vector2(ox + dir * 66.0, cy + 10.0), soft, 1.3)
		draw_arc(Vector2(ox + dir * 72.0, cy - 5.0), 8.0, 0.0, TAU, 16, col, 1.6)
		draw_arc(Vector2(ox + dir * 56.0, cy + 5.0), 6.0, 0.0, TAU, 14, soft, 1.4)
		draw_circle(Vector2(ox + dir * 88.0, cy), 3.0, col)
