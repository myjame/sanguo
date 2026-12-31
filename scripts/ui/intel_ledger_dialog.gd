class_name IntelLedgerDialog
extends DialogBase

## RTK11 经典 4 标签「天下军政总览」弹窗（势力一览 / 都市一览 / 武将一览 / 大地图部队）

signal jump_to_hex(q: int, r: int)
signal open_quick_search

const KIND_LABELS: Dictionary = {
	"city": "都市",
	"gate": "雄关",
	"port": "港口",
}

const BRANCH_LABELS: Dictionary = {
	"spear": "枪",
	"halberd": "戟",
	"bow": "弩",
	"cavalry": "骑",
	"siege": "兵",
	"navy": "水",
}

var state: Dictionary
var data: Dictionary
var _initial_tab: int = 0
var _current_tab: int = 0
var _tabs: TabContainer

# Tab 0 势力一览 state
var _fac_sort: String = "cities"
var _fac_list_vbox: VBoxContainer
var _fac_sort_btns: Dictionary = {}

# Tab 1 都市一览 state
var _city_filter: String = "all"
var _city_sort: String = "troops"
var _city_list_vbox: VBoxContainer
var _city_filter_btns: Dictionary = {}
var _city_sort_btns: Dictionary = {}
var _city_count_lbl: Label

# Tab 2 武将一览 state
var _off_filter: String = "all"
var _off_sort: String = "leadership"
var _off_search_text: String = ""
var _off_selected_id: String = ""
var _off_list: ItemList
var _off_detail_vbox: VBoxContainer
var _off_portrait: OfficerPortrait
var _off_radar: StatRadarView
var _off_filter_btns: Dictionary = {}
var _off_sort_btns: Dictionary = {}
var _off_count_lbl: Label
var _off_locate_btn: Button
var _off_locate_target: Vector2i = Vector2i(-1, -1)

# Tab 3 大地图部队 state
var _unit_list_vbox: VBoxContainer
var _unit_count_lbl: Label

func _init(p_state: Dictionary, p_data: Dictionary, p_initial_tab: int = 0) -> void:
	state = p_state
	data = p_data
	_initial_tab = clampi(p_initial_tab, 0, 3)
	_current_tab = _initial_tab
	super._init("天下军政总览", 1020.0, 660.0)
	_build()

func select_tab(idx: int) -> void:
	var clamped: int = clampi(idx, 0, 3)
	_current_tab = clamped
	if _tabs != null and is_instance_valid(_tabs) and clamped < _tabs.get_tab_count():
		_tabs.current_tab = clamped

func _build() -> void:
	_build_top_bar()

	_tabs = TabContainer.new()
	_tabs.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_tabs.custom_minimum_size = Vector2(0, 510)
	_tabs.add_theme_font_override("font", InkTheme.get_font())
	body_vbox.add_child(_tabs)

	_build_tab_factions()
	_build_tab_settlements()
	_build_tab_officers()
	_build_tab_units()

	_tabs.current_tab = _current_tab
	_tabs.tab_changed.connect(func(idx: int):
		_current_tab = idx
		SoundEngine.play("click")
	)

func _build_top_bar() -> void:
	var bar := PanelContainer.new()
	bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var sb := InkTheme.make_lacquer_panel(5, 1, InkTheme.LACQUER_CARD)
	sb.shadow_size = 2
	sb.content_margin_left = 12
	sb.content_margin_right = 12
	sb.content_margin_top = 6
	sb.content_margin_bottom = 6
	bar.add_theme_stylebox_override("panel", sb)
	body_vbox.add_child(bar)

	var hbox := HBoxContainer.new()
	hbox.add_theme_constant_override("separation", 12)
	bar.add_child(hbox)

	var active_fac_cnt: int = 0
	var fdict: Dictionary = state.get("factions", {})
	for fid_v in fdict.keys():
		var fid: String = str(fid_v)
		if fid == "bandit":
			continue
		var fac: Dictionary = fdict[fid_v]
		if bool(fac.get("active", false)):
			active_fac_cnt += 1

	var alive_off_cnt: int = 0
	var odict: Dictionary = state.get("officers", {})
	for oid_v in odict.keys():
		var off: Dictionary = odict[oid_v]
		if bool(off.get("alive", true)):
			alive_off_cnt += 1

	var unit_cnt: int = 0
	var udict: Dictionary = state.get("units", {})
	for uid_v in udict.keys():
		var u: Dictionary = udict[uid_v]
		if int(u.get("troops", 0)) > 0:
			unit_cnt += 1

	var date_str: String = GameStateBuilder.format_date(state)
	var summary := Label.new()
	summary.text = "当前日期：%s   |   存活势力：%d   |   在世武将：%d   |   大地图部队：%d" % [
		date_str, active_fac_cnt, alive_off_cnt, unit_cnt
	]
	summary.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	summary.add_theme_font_override("font", InkTheme.get_font())
	summary.add_theme_font_size_override("font_size", 15)
	summary.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	hbox.add_child(summary)

	var search_btn := Button.new()
	search_btn.text = "🔍 快速检索 (Ctrl+K)"
	InkTheme.style_lacquer_accent_button(search_btn)
	search_btn.pressed.connect(func():
		SoundEngine.play("click")
		open_quick_search.emit()
		closed.emit()
		queue_free()
	)
	hbox.add_child(search_btn)

# ---------------------------------------------------------------------------
# Tab 0: 势力一览
# ---------------------------------------------------------------------------
func _build_tab_factions() -> void:
	var root := VBoxContainer.new()
	root.name = "势力一览"
	root.add_theme_constant_override("separation", 8)
	_tabs.add_child(root)

	var ctrl_row := HBoxContainer.new()
	ctrl_row.add_theme_constant_override("separation", 8)
	root.add_child(ctrl_row)

	var s_lbl := _make_label("排序：", InkTheme.INK_DEEP, 14)
	ctrl_row.add_child(s_lbl)

	var sort_defs: Array = [
		{"id": "cities",   "label": "城池数"},
		{"id": "troops",   "label": "总兵力"},
		{"id": "tp",       "label": "技巧P"},
		{"id": "relation", "label": "友好度"},
	]
	for sd_v in sort_defs:
		var sd: Dictionary = sd_v
		var sid_key: String = str(sd["id"])
		var btn := Button.new()
		btn.text = str(sd["label"])
		btn.pressed.connect(func():
			SoundEngine.play("click")
			_fac_sort = sid_key
			_refresh_factions()
		)
		ctrl_row.add_child(btn)
		_fac_sort_btns[sid_key] = btn

	var scroll := ScrollContainer.new()
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.add_child(scroll)

	_fac_list_vbox = VBoxContainer.new()
	_fac_list_vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_fac_list_vbox.add_theme_constant_override("separation", 8)
	scroll.add_child(_fac_list_vbox)

	_refresh_factions()

func _refresh_factions() -> void:
	_update_toggle_buttons(_fac_sort_btns, _fac_sort)
	for c in _fac_list_vbox.get_children():
		c.queue_free()

	var pf: String = str(state.get("player_faction", ""))
	var fdict: Dictionary = state.get("factions", {})
	var sdict: Dictionary = state.get("settlements", {})
	var odict: Dictionary = state.get("officers", {})
	var udict: Dictionary = state.get("units", {})

	var rows: Array = []
	for fid_v in fdict.keys():
		var fid: String = str(fid_v)
		if fid == "bandit":
			continue
		var fac: Dictionary = fdict[fid_v]
		if not bool(fac.get("active", false)):
			continue
		var city_cnt: int = 0
		var gate_cnt: int = 0
		var port_cnt: int = 0
		var total_troops: int = 0
		var total_gold: int = 0
		var total_food: int = 0
		for sid_v in sdict.keys():
			var s: Dictionary = sdict[sid_v]
			if str(s.get("owner", "")) != fid:
				continue
			var kind_s: String = str(s.get("kind", "city"))
			if kind_s == "city":
				city_cnt += 1
			elif kind_s == "gate":
				gate_cnt += 1
			elif kind_s == "port":
				port_cnt += 1
			total_troops += int(s.get("troops", 0))
			total_gold += int(s.get("gold", 0))
			total_food += int(s.get("food", 0))
		for uid_v in udict.keys():
			var u: Dictionary = udict[uid_v]
			if str(u.get("faction", "")) == fid and int(u.get("troops", 0)) > 0:
				total_troops += int(u.get("troops", 0))
				total_gold += int(u.get("gold", 0))
				total_food += int(u.get("food", 0))
		var off_cnt: int = 0
		for oid_v in odict.keys():
			var o: Dictionary = odict[oid_v]
			if bool(o.get("alive", true)) and str(o.get("faction", "")) == fid and str(o.get("captured_by", "")) == "":
				off_cnt += 1
		var rel_val: int = 100
		var treaty_str: String = "本家"
		if fid != pf:
			var dip: Dictionary = DiplomacyCorpsEngine.get_dip(pf, fid, state)
			rel_val = int(dip.get("relation", 50))
			var all_x: int = int(dip.get("alliance_xuns", 0))
			var tru_x: int = int(dip.get("truce_xuns", 0))
			if all_x > 0:
				treaty_str = "同盟(%d旬)" % all_x
			elif tru_x > 0:
				treaty_str = "停战(%d旬)" % tru_x
			else:
				treaty_str = "敌对"
		rows.append({
			"fid": fid,
			"fac": fac,
			"cities": city_cnt,
			"gates": gate_cnt,
			"ports": port_cnt,
			"troops": total_troops,
			"gold": total_gold,
			"food": total_food,
			"officers": off_cnt,
			"tp": int(fac.get("tp", 0)),
			"relation": rel_val,
			"treaty": treaty_str,
		})

	var sort_key: String = _fac_sort
	rows.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var va: int = int(a.get(sort_key, 0))
		var vb: int = int(b.get(sort_key, 0))
		if va != vb:
			return va > vb
		return int(a.get("troops", 0)) > int(b.get("troops", 0))
	)

	if rows.is_empty():
		DialogBase.add_info(_fac_list_vbox, "当前无活跃势力。", InkTheme.INK_MUTED, 15)
		return

	for r_v in rows:
		var r: Dictionary = r_v
		var fid: String = str(r["fid"])
		var fac: Dictionary = r["fac"]
		var is_player: bool = (fid == pf)
		var fcol: Color = Color(str(fac.get("color", "#5a8da8")))
		var card := PanelContainer.new()
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var bg_col: Color = Color(0.18, 0.15, 0.11, 0.96) if is_player else InkTheme.LACQUER_CARD
		var bd_col: Color = InkTheme.BRASS_LIGHT if is_player else fcol.lightened(0.18)
		var sb := InkTheme.make_lacquer_panel(6, 2 if is_player else 1, bg_col)
		sb.border_color = bd_col
		sb.shadow_size = 3
		card.add_theme_stylebox_override("panel", sb)
		_fac_list_vbox.add_child(card)

		var hbox := HBoxContainer.new()
		hbox.add_theme_constant_override("separation", 12)
		card.add_child(hbox)

		var leader_name: String = str(fac.get("leader_name", ""))
		var leader_off: Dictionary = _find_officer_by_name(leader_name)
		var portrait := OfficerPortrait.new(Vector2(58, 72))
		portrait.set_officer(leader_off, fcol, "")
		hbox.add_child(portrait)

		var vbox := VBoxContainer.new()
		vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		vbox.add_theme_constant_override("separation", 4)
		hbox.add_child(vbox)

		var title_row := HBoxContainer.new()
		title_row.add_theme_constant_override("separation", 10)
		vbox.add_child(title_row)

		var swatch := ColorRect.new()
		swatch.custom_minimum_size = Vector2(10, 18)
		swatch.color = fcol
		title_row.add_child(swatch)

		var fname_s: String = str(fac.get("name", fid))
		if is_player:
			fname_s += " [主公]"
		var title_lbl := _make_label(fname_s, InkTheme.BRASS_LIGHT if is_player else InkTheme.IVORY_TEXT, 17)
		title_row.add_child(title_lbl)

		var rank_info: Dictionary = GameStateBuilder.get_rank_info(str(fac.get("imperial_rank", "prefect")))
		var rank_lbl := _make_label("官爵：%s  |  君主：%s" % [str(rank_info.get("name", "太守")), leader_name], InkTheme.MUTED_GOLD, 14)
		rank_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		title_row.add_child(rank_lbl)

		var stats_lbl := _make_label(
			"城池 %d（关%d 港%d）  |  总兵力 %d  |  总金 %d  |  总粮 %d  |  将领 %d  |  技巧P %d" % [
				int(r["cities"]), int(r["gates"]), int(r["ports"]),
				int(r["troops"]), int(r["gold"]), int(r["food"]),
				int(r["officers"]), int(r["tp"]),
			],
			InkTheme.IVORY_TEXT, 14
		)
		stats_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		stats_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		vbox.add_child(stats_lbl)

		var dip_row := HBoxContainer.new()
		dip_row.add_theme_constant_override("separation", 10)
		vbox.add_child(dip_row)

		if is_player:
			var ap_cur: int = int(fac.get("ap", 0))
			var ap_max: int = maxi(1, int(fac.get("max_ap", 120)))
			var ap_lbl := _make_label("行动力：%d / %d" % [ap_cur, ap_max], Color("#89d0be"), 13)
			ap_lbl.custom_minimum_size = Vector2(180, 0)
			dip_row.add_child(ap_lbl)

			var ap_bar := _make_colored_bar(ap_cur, ap_max, InkTheme.JADE)
			ap_bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			dip_row.add_child(ap_bar)
		else:
			var rel_val: int = int(r["relation"])
			var treaty_s: String = str(r["treaty"])
			var treaty_col: Color = Color("#7ed4be") if treaty_s.begins_with("同盟") else (InkTheme.BRASS_LIGHT if treaty_s.begins_with("停战") else Color("#ea7d6d"))
			var rel_lbl := _make_label("外交：%s  ·  友好 %d" % [treaty_s, rel_val], treaty_col, 13)
			rel_lbl.custom_minimum_size = Vector2(190, 0)
			dip_row.add_child(rel_lbl)

			var fill_col: Color = InkTheme.JADE if rel_val >= 70 else (InkTheme.GOLD if rel_val >= 45 else InkTheme.CINNABAR)
			var rel_bar := _make_colored_bar(rel_val, 100, fill_col)
			rel_bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			dip_row.add_child(rel_bar)

# ---------------------------------------------------------------------------
# Tab 1: 都市一览（全部 64 座据点：42 城 / 10 关 / 12 港）
# ---------------------------------------------------------------------------
func _build_tab_settlements() -> void:
	var root := VBoxContainer.new()
	root.name = "都市一览"
	root.add_theme_constant_override("separation", 6)
	_tabs.add_child(root)

	var ctrl_row := HFlowContainer.new()
	ctrl_row.add_theme_constant_override("h_separation", 6)
	ctrl_row.add_theme_constant_override("v_separation", 4)
	root.add_child(ctrl_row)

	ctrl_row.add_child(_make_label("筛选：", InkTheme.INK_DEEP, 14))
	var filter_defs: Array = [
		{"id": "all",     "label": "全部"},
		{"id": "player",  "label": "我方"},
		{"id": "enemy",   "label": "敌方"},
		{"id": "neutral", "label": "无主"},
	]
	for fd_v in filter_defs:
		var fd: Dictionary = fd_v
		var fkey: String = str(fd["id"])
		var btn := Button.new()
		btn.text = str(fd["label"])
		btn.pressed.connect(func():
			SoundEngine.play("click")
			_city_filter = fkey
			_refresh_settlements()
		)
		ctrl_row.add_child(btn)
		_city_filter_btns[fkey] = btn

	var sep := VSeparator.new()
	ctrl_row.add_child(sep)

	ctrl_row.add_child(_make_label("排序：", InkTheme.INK_DEEP, 14))
	var sort_defs: Array = [
		{"id": "troops",       "label": "兵力"},
		{"id": "gold",         "label": "金钱"},
		{"id": "food",         "label": "粮草"},
		{"id": "public_order", "label": "治安"},
		{"id": "durability",   "label": "耐久"},
	]
	for sd_v in sort_defs:
		var sd: Dictionary = sd_v
		var skey: String = str(sd["id"])
		var btn := Button.new()
		btn.text = str(sd["label"])
		btn.pressed.connect(func():
			SoundEngine.play("click")
			_city_sort = skey
			_refresh_settlements()
		)
		ctrl_row.add_child(btn)
		_city_sort_btns[skey] = btn

	_city_count_lbl = _make_label("", InkTheme.INK_MUTED, 13)
	root.add_child(_city_count_lbl)

	# 列头
	var hdr_panel := PanelContainer.new()
	var hsb := InkTheme.make_lacquer_panel(4, 1, InkTheme.LACQUER_CARD)
	hsb.shadow_size = 0
	hsb.content_margin_left = 10
	hsb.content_margin_right = 10
	hsb.content_margin_top = 5
	hsb.content_margin_bottom = 5
	hdr_panel.add_theme_stylebox_override("panel", hsb)
	root.add_child(hdr_panel)

	var hdr := HBoxContainer.new()
	hdr.add_theme_constant_override("separation", 8)
	hdr_panel.add_child(hdr)
	hdr.add_child(_make_col_label("类型", 52.0, InkTheme.BRASS_LIGHT))
	hdr.add_child(_make_col_label("据点名", 104.0, InkTheme.BRASS_LIGHT))
	hdr.add_child(_make_col_label("州域", 84.0, InkTheme.BRASS_LIGHT))
	hdr.add_child(_make_col_label("所属势力", 110.0, InkTheme.BRASS_LIGHT))
	hdr.add_child(_make_col_label("兵力", 82.0, InkTheme.BRASS_LIGHT, HORIZONTAL_ALIGNMENT_RIGHT))
	hdr.add_child(_make_col_label("金钱", 82.0, InkTheme.BRASS_LIGHT, HORIZONTAL_ALIGNMENT_RIGHT))
	hdr.add_child(_make_col_label("粮草", 92.0, InkTheme.BRASS_LIGHT, HORIZONTAL_ALIGNMENT_RIGHT))
	hdr.add_child(_make_col_label("治安", 56.0, InkTheme.BRASS_LIGHT, HORIZONTAL_ALIGNMENT_RIGHT))
	hdr.add_child(_make_col_label("耐久", 108.0, InkTheme.BRASS_LIGHT, HORIZONTAL_ALIGNMENT_RIGHT))
	hdr.add_child(_make_col_label("操作", 72.0, InkTheme.BRASS_LIGHT, HORIZONTAL_ALIGNMENT_CENTER))

	var scroll := ScrollContainer.new()
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.add_child(scroll)

	_city_list_vbox = VBoxContainer.new()
	_city_list_vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_city_list_vbox.add_theme_constant_override("separation", 4)
	scroll.add_child(_city_list_vbox)

	_refresh_settlements()

func _refresh_settlements() -> void:
	_update_toggle_buttons(_city_filter_btns, _city_filter)
	_update_toggle_buttons(_city_sort_btns, _city_sort)
	for c in _city_list_vbox.get_children():
		c.queue_free()

	var pf: String = str(state.get("player_faction", ""))
	var sdict: Dictionary = state.get("settlements", {})
	var fdict: Dictionary = state.get("factions", {})

	var rows: Array = []
	for sid_v in sdict.keys():
		var s: Dictionary = sdict[sid_v]
		var ow: String = str(s.get("owner", ""))
		if _city_filter == "player" and ow != pf:
			continue
		if _city_filter == "enemy" and (ow == "" or ow == pf):
			continue
		if _city_filter == "neutral" and ow != "":
			continue
		rows.append(s)

	var sort_key: String = _city_sort
	rows.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var va: int = int(a.get(sort_key, 0))
		var vb: int = int(b.get(sort_key, 0))
		if va != vb:
			return va > vb
		return str(a.get("name", "")) < str(b.get("name", ""))
	)

	var c_cnt: int = 0
	var g_cnt: int = 0
	var p_cnt: int = 0
	for r_v in rows:
		var rs: Dictionary = r_v
		var ks: String = str(rs.get("kind", "city"))
		if ks == "city":
			c_cnt += 1
		elif ks == "gate":
			g_cnt += 1
		elif ks == "port":
			p_cnt += 1
	_city_count_lbl.text = "共 %d 座据点（都市 %d · 雄关 %d · 港口 %d）" % [rows.size(), c_cnt, g_cnt, p_cnt]

	if rows.is_empty():
		DialogBase.add_info(_city_list_vbox, "当前筛选条件下无符合据点。", InkTheme.INK_MUTED, 14)
		return

	var idx: int = 0
	for r_v in rows:
		var s: Dictionary = r_v
		var ow: String = str(s.get("owner", ""))
		var kind_s: String = str(s.get("kind", "city"))
		var kind_label: String = str(KIND_LABELS.get(kind_s, kind_s))
		var fac_name: String = "无主"
		var fac_col: Color = InkTheme.INK_MUTED
		if ow != "" and fdict.has(ow):
			var fac: Dictionary = fdict[ow]
			fac_name = str(fac.get("name", ow))
			fac_col = Color(str(fac.get("color", "#5a8da8"))).darkened(0.22)
			if ow == pf:
				fac_name += "[己]"

		var row_bg: Color = InkTheme.PAPER_BG if (idx % 2 == 0) else Color("#ece1cb")
		if ow == pf:
			row_bg = Color("#e8efe7") if (idx % 2 == 0) else Color("#dde8dc")
		idx += 1

		var row_panel := PanelContainer.new()
		row_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var rsb := InkTheme.make_panel_style(row_bg, InkTheme.INK_BORDER, 1, 3)
		rsb.shadow_size = 0
		rsb.content_margin_left = 10
		rsb.content_margin_right = 10
		rsb.content_margin_top = 4
		rsb.content_margin_bottom = 4
		row_panel.add_theme_stylebox_override("panel", rsb)
		_city_list_vbox.add_child(row_panel)

		var hbox := HBoxContainer.new()
		hbox.add_theme_constant_override("separation", 8)
		row_panel.add_child(hbox)

		var kind_col: Color = InkTheme.CINNABAR if kind_s == "city" else (InkTheme.GOLD.darkened(0.2) if kind_s == "gate" else InkTheme.JADE)
		hbox.add_child(_make_col_label(kind_label, 52.0, kind_col))
		hbox.add_child(_make_col_label(str(s.get("name", "")), 104.0, InkTheme.INK_DEEP))
		hbox.add_child(_make_col_label(str(s.get("region", "")), 84.0, InkTheme.INK_MUTED))
		hbox.add_child(_make_col_label(fac_name, 110.0, fac_col))
		hbox.add_child(_make_col_label(str(int(s.get("troops", 0))), 82.0, InkTheme.INK_DEEP, HORIZONTAL_ALIGNMENT_RIGHT))
		hbox.add_child(_make_col_label(str(int(s.get("gold", 0))), 82.0, InkTheme.INK_DEEP, HORIZONTAL_ALIGNMENT_RIGHT))
		hbox.add_child(_make_col_label(str(int(s.get("food", 0))), 92.0, InkTheme.INK_DEEP, HORIZONTAL_ALIGNMENT_RIGHT))
		var po: int = int(s.get("public_order", 0))
		var po_col: Color = InkTheme.JADE if po >= 80 else (InkTheme.GOLD.darkened(0.2) if po >= 50 else InkTheme.CINNABAR)
		hbox.add_child(_make_col_label(str(po), 56.0, po_col, HORIZONTAL_ALIGNMENT_RIGHT))
		hbox.add_child(_make_col_label("%d/%d" % [int(s.get("durability", 0)), int(s.get("max_durability", 0))], 108.0, InkTheme.INK_DEEP, HORIZONTAL_ALIGNMENT_RIGHT))

		var loc_btn := Button.new()
		loc_btn.text = "定位"
		loc_btn.custom_minimum_size = Vector2(68, 28)
		InkTheme.style_jade_button(loc_btn)
		var tq: int = int(s.get("q", 0))
		var tr: int = int(s.get("r", 0))
		loc_btn.pressed.connect(func():
			SoundEngine.play("click")
			jump_to_hex.emit(tq, tr)
			closed.emit()
			queue_free()
		)
		hbox.add_child(loc_btn)

# ---------------------------------------------------------------------------
# Tab 2: 武将一览
# ---------------------------------------------------------------------------
func _build_tab_officers() -> void:
	var root := VBoxContainer.new()
	root.name = "武将一览"
	root.add_theme_constant_override("separation", 6)
	_tabs.add_child(root)

	var ctrl_row := HFlowContainer.new()
	ctrl_row.add_theme_constant_override("h_separation", 6)
	ctrl_row.add_theme_constant_override("v_separation", 4)
	root.add_child(ctrl_row)

	ctrl_row.add_child(_make_label("筛选：", InkTheme.INK_DEEP, 14))
	var filter_defs: Array = [
		{"id": "all",     "label": "全部"},
		{"id": "player",  "label": "我方"},
		{"id": "other",   "label": "他势力"},
		{"id": "free",    "label": "在野"},
		{"id": "captive", "label": "俘虏"},
	]
	for fd_v in filter_defs:
		var fd: Dictionary = fd_v
		var fkey: String = str(fd["id"])
		var btn := Button.new()
		btn.text = str(fd["label"])
		btn.pressed.connect(func():
			SoundEngine.play("click")
			_off_filter = fkey
			_refresh_officers()
		)
		ctrl_row.add_child(btn)
		_off_filter_btns[fkey] = btn

	ctrl_row.add_child(VSeparator.new())
	ctrl_row.add_child(_make_label("排序：", InkTheme.INK_DEEP, 14))
	var sort_defs: Array = [
		{"id": "leadership", "label": "统率"},
		{"id": "might",      "label": "武力"},
		{"id": "intellect",  "label": "智力"},
		{"id": "politics",   "label": "政治"},
		{"id": "charisma",   "label": "魅力"},
		{"id": "loyalty",    "label": "忠诚"},
	]
	for sd_v in sort_defs:
		var sd: Dictionary = sd_v
		var skey: String = str(sd["id"])
		var btn := Button.new()
		btn.text = str(sd["label"])
		btn.pressed.connect(func():
			SoundEngine.play("click")
			_off_sort = skey
			_refresh_officers()
		)
		ctrl_row.add_child(btn)
		_off_sort_btns[skey] = btn

	var search_row := HBoxContainer.new()
	search_row.add_theme_constant_override("separation", 10)
	root.add_child(search_row)

	var search_edit := LineEdit.new()
	search_edit.placeholder_text = "输入姓名、字号或特技检索……"
	search_edit.custom_minimum_size = Vector2(300, 32)
	search_edit.add_theme_font_override("font", InkTheme.get_font())
	search_edit.text_changed.connect(func(new_text: String):
		_off_search_text = new_text.strip_edges()
		_refresh_officers()
	)
	search_row.add_child(search_edit)

	_off_count_lbl = _make_label("", InkTheme.INK_MUTED, 13)
	_off_count_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	search_row.add_child(_off_count_lbl)

	# 左右分栏
	var split := HBoxContainer.new()
	split.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	split.size_flags_vertical = Control.SIZE_EXPAND_FILL
	split.add_theme_constant_override("separation", 10)
	root.add_child(split)

	_off_list = ItemList.new()
	_off_list.custom_minimum_size = Vector2(440, 380)
	_off_list.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_off_list.add_theme_font_override("font", InkTheme.get_font())
	_off_list.add_theme_font_size_override("font_size", 14)
	_off_list.item_selected.connect(func(idx: int):
		var oid: String = str(_off_list.get_item_metadata(idx))
		_off_selected_id = oid
		SoundEngine.play("click")
		_render_officer_detail(oid)
	)
	split.add_child(_off_list)

	# 右侧暗漆鎏金名将检视卡
	var detail_card := PanelContainer.new()
	detail_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	detail_card.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var dsb := InkTheme.make_lacquer_panel(6, 2, InkTheme.LACQUER_CARD)
	dsb.content_margin_left = 12
	dsb.content_margin_right = 12
	dsb.content_margin_top = 10
	dsb.content_margin_bottom = 10
	detail_card.add_theme_stylebox_override("panel", dsb)
	split.add_child(detail_card)

	var detail_outer := VBoxContainer.new()
	detail_outer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	detail_outer.size_flags_vertical = Control.SIZE_EXPAND_FILL
	detail_outer.add_theme_constant_override("separation", 8)
	detail_card.add_child(detail_outer)

	var top_vis := HBoxContainer.new()
	top_vis.add_theme_constant_override("separation", 12)
	detail_outer.add_child(top_vis)

	_off_portrait = OfficerPortrait.new(Vector2(108, 134))
	top_vis.add_child(_off_portrait)

	_off_radar = StatRadarView.new(Vector2(174, 134))
	_off_radar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_vis.add_child(_off_radar)

	var detail_scroll := ScrollContainer.new()
	detail_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	detail_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	detail_outer.add_child(detail_scroll)

	_off_detail_vbox = VBoxContainer.new()
	_off_detail_vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_off_detail_vbox.add_theme_constant_override("separation", 5)
	detail_scroll.add_child(_off_detail_vbox)

	var btn_row := HBoxContainer.new()
	btn_row.alignment = BoxContainer.ALIGNMENT_END
	detail_outer.add_child(btn_row)

	_off_locate_btn = Button.new()
	_off_locate_btn.text = "地图定位"
	_off_locate_btn.custom_minimum_size = Vector2(120, 34)
	InkTheme.style_lacquer_accent_button(_off_locate_btn)
	_off_locate_btn.pressed.connect(func():
		if _off_locate_target.x >= 0:
			SoundEngine.play("click")
			jump_to_hex.emit(_off_locate_target.x, _off_locate_target.y)
			closed.emit()
			queue_free()
	)
	btn_row.add_child(_off_locate_btn)

	_refresh_officers()

func _refresh_officers() -> void:
	_update_toggle_buttons(_off_filter_btns, _off_filter)
	_update_toggle_buttons(_off_sort_btns, _off_sort)
	_off_list.clear()

	var pf: String = str(state.get("player_faction", ""))
	var odict: Dictionary = state.get("officers", {})
	var fdict: Dictionary = state.get("factions", {})
	var skills_by_id: Dictionary = data.get("skills_by_id", {})
	var kw: String = _off_search_text

	var rows: Array = []
	for oid_v in odict.keys():
		var off: Dictionary = odict[oid_v]
		if not bool(off.get("alive", true)):
			continue
		var fac_id: String = str(off.get("faction", ""))
		var cap_by: String = str(off.get("captured_by", ""))
		if _off_filter == "player" and (fac_id != pf or cap_by != ""):
			continue
		elif _off_filter == "other" and (fac_id == "" or fac_id == pf or cap_by != ""):
			continue
		elif _off_filter == "free" and (fac_id != "" or cap_by != ""):
			continue
		elif _off_filter == "captive" and cap_by == "":
			continue

		if kw != "":
			var oname: String = str(off.get("name", ""))
			var courtesy: String = str(off.get("courtesy_name", ""))
			var sk_id: String = str(off.get("skill_id", ""))
			var sk_name: String = str(skills_by_id.get(sk_id, {}).get("name", "")) if sk_id != "" else ""
			if not oname.contains(kw) and not courtesy.contains(kw) and not sk_name.contains(kw):
				continue
		rows.append(off)

	var sort_key: String = _off_sort
	rows.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var va: int = 0
		var vb: int = 0
		if sort_key == "loyalty":
			va = int(a.get("loyalty", 0)) if str(a.get("faction", "")) != "" else -1
			vb = int(b.get("loyalty", 0)) if str(b.get("faction", "")) != "" else -1
		else:
			var sa: Dictionary = a.get("stats", {})
			var sb: Dictionary = b.get("stats", {})
			va = int(sa.get(sort_key, 0))
			vb = int(sb.get(sort_key, 0))
		if va != vb:
			return va > vb
		return str(a.get("name", "")) < str(b.get("name", ""))
	)

	_off_count_lbl.text = "共匹配 %d 名在世武将" % rows.size()

	var sel_idx: int = -1
	for i in range(rows.size()):
		var off: Dictionary = rows[i]
		var oid: String = str(off.get("id", ""))
		var oname: String = str(off.get("name", ""))
		var fac_id: String = str(off.get("faction", ""))
		var cap_by: String = str(off.get("captured_by", ""))
		var tag: String = "在野"
		if cap_by != "":
			tag = "俘·" + str(fdict.get(cap_by, {}).get("name", cap_by))
		elif fac_id != "":
			tag = str(fdict.get(fac_id, {}).get("name", fac_id))
		var st: Dictionary = off.get("stats", {})
		var loy_s: String = str(int(off.get("loyalty", 0))) if fac_id != "" else "—"
		var line: String = "%s · %s · 统%d 武%d 智%d 政%d 魅%d · 忠%s" % [
			oname, tag,
			int(st.get("leadership", 0)), int(st.get("might", 0)),
			int(st.get("intellect", 0)), int(st.get("politics", 0)),
			int(st.get("charisma", 0)), loy_s,
		]
		_off_list.add_item(line, null)
		_off_list.set_item_metadata(i, oid)
		if oid == _off_selected_id:
			sel_idx = i

	if rows.is_empty():
		_off_selected_id = ""
		_render_officer_detail("")
		return

	if sel_idx < 0:
		sel_idx = 0
		_off_selected_id = str(rows[0].get("id", ""))
	_off_list.select(sel_idx)
	_render_officer_detail(_off_selected_id)

func _render_officer_detail(oid: String) -> void:
	for c in _off_detail_vbox.get_children():
		c.queue_free()
	_off_locate_target = Vector2i(-1, -1)

	var odict: Dictionary = state.get("officers", {})
	if oid == "" or not odict.has(oid):
		_off_portrait.clear_officer()
		_off_radar.set_stats({}, {})
		_off_locate_btn.disabled = true
		_add_detail_line("未选中武将。", InkTheme.MUTED_GOLD, 14)
		return

	var off: Dictionary = odict[oid]
	var fdict: Dictionary = state.get("factions", {})
	var sdict: Dictionary = state.get("settlements", {})
	var udict: Dictionary = state.get("units", {})
	var skills_by_id: Dictionary = data.get("skills_by_id", {})
	var treasures_by_id: Dictionary = data.get("treasures_by_id", {})

	var fac_id: String = str(off.get("faction", ""))
	var cap_by: String = str(off.get("captured_by", ""))
	var fcol: Color = Color(str(fdict.get(fac_id, {}).get("color", "#6e6558")))
	var sk_id: String = str(off.get("skill_id", ""))
	var sk_info: Dictionary = skills_by_id.get(sk_id, {}) if sk_id != "" else {}
	var sk_name: String = str(sk_info.get("name", "")) if not sk_info.is_empty() else ""

	_off_portrait.set_officer(off, fcol, sk_name)
	_off_radar.set_stats(off.get("stats", {}), off.get("aptitudes", {}))

	var oname: String = str(off.get("name", ""))
	var courtesy: String = str(off.get("courtesy_name", ""))
	var header_txt: String = oname
	if courtesy != "":
		header_txt += "  （字 %s）" % courtesy
	_add_detail_line(header_txt, InkTheme.BRASS_LIGHT, 18)

	# 所属势力 / 状态
	var fac_label: String = "在野"
	if fac_id != "":
		fac_label = str(fdict.get(fac_id, {}).get("name", fac_id))
	var loy_txt: String = str(int(off.get("loyalty", 0))) if fac_id != "" else "—"
	if cap_by != "":
		var cap_name: String = str(fdict.get(cap_by, {}).get("name", cap_by))
		_add_detail_line("原属：%s   |   状态：被【%s】关押   |   忠诚：%s" % [fac_label, cap_name, loy_txt], Color("#ea8a7b"), 14)
	else:
		_add_detail_line("所属势力：%s   |   忠诚：%s" % [fac_label, loy_txt], InkTheme.IVORY_TEXT, 14)

	# 所在位置与定位坐标
	var loc_txt: String = "行踪不明"
	var in_uid: String = str(off.get("in_unit_id", ""))
	var loc_sid: String = str(off.get("location_id", ""))
	if in_uid != "" and udict.has(in_uid):
		var u: Dictionary = udict[in_uid]
		var uq: int = int(u.get("q", 0))
		var ur: int = int(u.get("r", 0))
		var b_name: String = str(CombatEngine.BRANCH_NAMES.get(str(u.get("branch", "")), str(u.get("branch", ""))))
		loc_txt = "出征中 · %s（兵%d）坐标 (%d, %d)" % [b_name, int(u.get("troops", 0)), uq, ur]
		_off_locate_target = Vector2i(uq, ur)
	elif loc_sid != "" and sdict.has(loc_sid):
		var s: Dictionary = sdict[loc_sid]
		var sq: int = int(s.get("q", 0))
		var sr: int = int(s.get("r", 0))
		loc_txt = "%s（%s）坐标 (%d, %d)" % [str(s.get("name", "")), str(s.get("region", "")), sq, sr]
		_off_locate_target = Vector2i(sq, sr)
	_add_detail_line("所在位置：%s" % loc_txt, InkTheme.IVORY_TEXT, 14)
	_off_locate_btn.disabled = (_off_locate_target.x < 0)

	# 义兄弟与配偶羁绊
	var bond_parts: Array[String] = []
	var sworn_gid: String = str(off.get("sworn_group_id", ""))
	if sworn_gid != "":
		var brothers: Array[String] = []
		for other_oid_v in odict.keys():
			if str(other_oid_v) == oid:
				continue
			var other_off: Dictionary = odict[other_oid_v]
			if str(other_off.get("sworn_group_id", "")) == sworn_gid:
				brothers.append(str(other_off.get("name", "")))
		if not brothers.is_empty():
			bond_parts.append("义兄弟：" + "、".join(brothers))
	var spouse_id: String = str(off.get("spouse_id", ""))
	if spouse_id != "":
		var sp_name: String = ""
		if odict.has(spouse_id):
			sp_name = str(odict[spouse_id].get("name", ""))
		elif data.get("officers_by_id", {}).has(spouse_id):
			sp_name = str(data["officers_by_id"][spouse_id].get("name", ""))
		if sp_name != "":
			bond_parts.append("配偶：" + sp_name)
	_add_detail_line("羁绊：" + ("  |  ".join(bond_parts) if not bond_parts.is_empty() else "无"), Color("#f2d28a"), 13)

	# 佩带名宝
	var tr_id: String = str(off.get("treasure_id", ""))
	if tr_id != "" and treasures_by_id.has(tr_id):
		var tr_d: Dictionary = treasures_by_id[tr_id]
		_add_detail_line("佩带名宝：【%s】(%s) — %s" % [
			str(tr_d.get("name", tr_id)),
			str(tr_d.get("category", "")),
			str(tr_d.get("summary", "")),
		], Color("#a9d9c8"), 13)
	else:
		_add_detail_line("佩带名宝：无", InkTheme.MUTED_GOLD, 13)

	# 唯一特技与追加特技
	var sk_lines: Array[String] = []
	if sk_id != "" and not sk_info.is_empty():
		sk_lines.append("【%s】%s" % [str(sk_info.get("name", sk_id)), str(sk_info.get("summary", ""))])
	var extra_arr: Array = off.get("extra_skills", [])
	for ex_v in extra_arr:
		var ex_id: String = str(ex_v)
		if ex_id != "" and skills_by_id.has(ex_id):
			var ex_info: Dictionary = skills_by_id[ex_id]
			sk_lines.append("【%s】%s" % [str(ex_info.get("name", ex_id)), str(ex_info.get("summary", ""))])
	if sk_lines.is_empty():
		_add_detail_line("唯一特技：无", InkTheme.MUTED_GOLD, 13)
	else:
		_add_detail_line("唯一特技：\n" + "\n".join(sk_lines), InkTheme.IVORY_TEXT, 13)

func _add_detail_line(text: String, col: Color, font_sz: int) -> Label:
	var l := Label.new()
	l.text = text
	l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.add_theme_font_override("font", InkTheme.get_font())
	l.add_theme_font_size_override("font_size", font_sz)
	l.add_theme_color_override("font_color", col)
	_off_detail_vbox.add_child(l)
	return l

# ---------------------------------------------------------------------------
# Tab 3: 大地图部队
# ---------------------------------------------------------------------------
func _build_tab_units() -> void:
	var root := VBoxContainer.new()
	root.name = "大地图部队"
	root.add_theme_constant_override("separation", 6)
	_tabs.add_child(root)

	_unit_count_lbl = _make_label("", InkTheme.INK_DEEP, 14)
	root.add_child(_unit_count_lbl)

	var scroll := ScrollContainer.new()
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.add_child(scroll)

	_unit_list_vbox = VBoxContainer.new()
	_unit_list_vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_unit_list_vbox.add_theme_constant_override("separation", 7)
	scroll.add_child(_unit_list_vbox)

	_refresh_units()

func _refresh_units() -> void:
	for c in _unit_list_vbox.get_children():
		c.queue_free()

	var pf: String = str(state.get("player_faction", ""))
	var udict: Dictionary = state.get("units", {})
	var fdict: Dictionary = state.get("factions", {})
	var odict: Dictionary = state.get("officers", {})

	var rows: Array = []
	var my_cnt: int = 0
	var en_cnt: int = 0
	var bd_cnt: int = 0
	for uid_v in udict.keys():
		var u: Dictionary = udict[uid_v]
		if int(u.get("troops", 0)) <= 0:
			continue
		var fac_id: String = str(u.get("faction", ""))
		var grp: int = 1
		if fac_id == pf:
			grp = 0
			my_cnt += 1
		elif fac_id == "bandit":
			grp = 2
			bd_cnt += 1
		else:
			en_cnt += 1
		rows.append({"grp": grp, "troops": int(u.get("troops", 0)), "unit": u})

	rows.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var ga: int = int(a["grp"])
		var gb: int = int(b["grp"])
		if ga != gb:
			return ga < gb
		return int(a["troops"]) > int(b["troops"])
	)

	_unit_count_lbl.text = "当前大地图部队：%d 支（我方 %d · 敌方 %d · 贼兵 %d）" % [rows.size(), my_cnt, en_cnt, bd_cnt]

	if rows.is_empty():
		DialogBase.add_info(_unit_list_vbox, "当前大地图暂无出征部队。", InkTheme.INK_MUTED, 15)
		return

	for r_v in rows:
		var r: Dictionary = r_v
		var u: Dictionary = r["unit"]
		var fac_id: String = str(u.get("faction", ""))
		var fac: Dictionary = fdict.get(fac_id, {})
		var fcol: Color = Color(str(fac.get("color", "#5a5045")))
		var fac_name: String = str(fac.get("name", "山贼" if fac_id == "bandit" else fac_id))
		var is_player: bool = (fac_id == pf)

		var oid: String = str(u.get("officer_id", ""))
		var main_off: Dictionary = odict.get(oid, {}) if oid != "" else {}
		var main_name: String = str(main_off.get("name", "山贼" if fac_id == "bandit" else "输送队"))
		var portrait_off: Dictionary = main_off if not main_off.is_empty() else {"name": main_name}

		var sub_names: Array[String] = []
		var subs: Array = u.get("sub_officer_ids", [])
		for so_v in subs:
			var soid: String = str(so_v)
			if odict.has(soid):
				sub_names.append(str(odict[soid].get("name", "")))
		var title_name: String = main_name
		if not sub_names.is_empty():
			title_name += "（副：" + "、".join(sub_names) + "）"

		var branch_s: String = str(u.get("branch", "spear"))
		var branch_name: String = str(CombatEngine.BRANCH_NAMES.get(branch_s, branch_s))
		var apt_rank: String = CombatEngine.get_branch_aptitude(u, state)
		var troops: int = int(u.get("troops", 0))
		var max_troops: int = int(u.get("max_troops", troops))
		var spirit: int = int(u.get("spirit", 0))
		var food: int = int(u.get("food", 0))
		var food_need: int = maxi(50, int(round(float(troops) * 0.08)))
		var food_xuns: int = int(floor(float(food) / float(food_need))) if food > 0 else 0
		var status_s: String = str(u.get("status", ""))
		var status_x: int = int(u.get("status_xuns", 0))
		var status_label: String = "正常"
		var status_col: Color = Color("#89d0be")
		if status_s == "stun":
			status_label = "混乱(%d旬)" % status_x
			status_col = Color("#ea7d6d")
		elif status_s == "misinfo":
			status_label = "伪报(%d旬)" % status_x
			status_col = InkTheme.BRASS_LIGHT
		elif status_s != "":
			status_label = "%s(%d旬)" % [status_s, status_x]
			status_col = InkTheme.BRASS_LIGHT

		var uq: int = int(u.get("q", 0))
		var ur: int = int(u.get("r", 0))

		var card := PanelContainer.new()
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var csb := InkTheme.make_lacquer_panel(5, 2 if is_player else 1, InkTheme.LACQUER_CARD)
		csb.border_color = InkTheme.BRASS_LIGHT if is_player else fcol.lightened(0.15)
		csb.shadow_size = 2
		card.add_theme_stylebox_override("panel", csb)
		_unit_list_vbox.add_child(card)

		var hbox := HBoxContainer.new()
		hbox.add_theme_constant_override("separation", 12)
		card.add_child(hbox)

		var portrait := OfficerPortrait.new(Vector2(56, 70))
		portrait.set_officer(portrait_off, fcol, "")
		hbox.add_child(portrait)

		var vbox := VBoxContainer.new()
		vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		vbox.add_theme_constant_override("separation", 3)
		hbox.add_child(vbox)

		var l1 := _make_label("%s   [%s%s]" % [title_name, fac_name, " · 主公" if is_player else ""], InkTheme.BRASS_LIGHT if is_player else InkTheme.IVORY_TEXT, 16)
		l1.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		l1.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		vbox.add_child(l1)

		var l2_row := HBoxContainer.new()
		l2_row.add_theme_constant_override("separation", 12)
		vbox.add_child(l2_row)

		l2_row.add_child(_make_label("兵种：%s" % branch_name, InkTheme.IVORY_TEXT, 14))
		l2_row.add_child(_make_label("适性：%s" % apt_rank, InkTheme.make_aptitude_color(apt_rank), 14))
		l2_row.add_child(_make_label("兵力：%d / %d" % [troops, max_troops], InkTheme.IVORY_TEXT, 14))
		l2_row.add_child(_make_label("气力：%d" % spirit, Color("#f2d28a"), 14))

		var l3_row := HBoxContainer.new()
		l3_row.add_theme_constant_override("separation", 12)
		vbox.add_child(l3_row)

		var food_col: Color = Color("#ea7d6d") if food_xuns <= 2 else InkTheme.IVORY_TEXT
		l3_row.add_child(_make_label("粮草：%d（约 %d 旬）" % [food, food_xuns], food_col, 13))
		l3_row.add_child(_make_label("状态：%s" % status_label, status_col, 13))
		l3_row.add_child(_make_label("坐标：(%d, %d)" % [uq, ur], InkTheme.MUTED_GOLD, 13))

		var loc_btn := Button.new()
		loc_btn.text = "定位"
		loc_btn.custom_minimum_size = Vector2(76, 36)
		loc_btn.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		InkTheme.style_jade_button(loc_btn)
		loc_btn.pressed.connect(func():
			SoundEngine.play("click")
			jump_to_hex.emit(uq, ur)
			closed.emit()
			queue_free()
		)
		hbox.add_child(loc_btn)

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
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

func _update_toggle_buttons(btn_map: Dictionary, active_key: String) -> void:
	for k_v in btn_map.keys():
		var k: String = str(k_v)
		var btn: Button = btn_map[k_v]
		if k == active_key:
			InkTheme.style_primary_button(btn)
		else:
			btn.remove_theme_stylebox_override("normal")
			btn.remove_theme_stylebox_override("hover")
			btn.remove_theme_stylebox_override("pressed")
			btn.remove_theme_color_override("font_color")
			btn.remove_theme_color_override("font_hover_color")
			btn.remove_theme_color_override("font_pressed_color")

func _make_label(text: String, col: Color, font_sz: int) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", InkTheme.get_font())
	l.add_theme_font_size_override("font_size", font_sz)
	l.add_theme_color_override("font_color", col)
	return l

func _make_col_label(text: String, width: float, col: Color, align: HorizontalAlignment = HORIZONTAL_ALIGNMENT_LEFT) -> Label:
	var l := _make_label(text, col, 13)
	l.custom_minimum_size = Vector2(width, 0)
	l.horizontal_alignment = align
	l.clip_text = true
	return l

func _make_colored_bar(val: int, max_val: int, fill_col: Color) -> ProgressBar:
	var bar := ProgressBar.new()
	bar.min_value = 0
	bar.max_value = maxi(1, max_val)
	bar.value = clampi(val, 0, maxi(1, max_val))
	bar.show_percentage = false
	bar.custom_minimum_size = Vector2(120, 14)
	bar.add_theme_stylebox_override("background", InkTheme.make_progress_style(Color(0.08, 0.07, 0.06, 0.9), InkTheme.BRASS_BORDER, 3))
	bar.add_theme_stylebox_override("fill", InkTheme.make_progress_style(fill_col, fill_col.lightened(0.25), 3))
	return bar
