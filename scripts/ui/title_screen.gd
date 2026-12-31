class_name TitleScreen
extends Control

## RTK11 PK 风格三段式水墨卷轴主界面：
## 1) landing: 全屏流动水墨远山 + 竖排暗漆鎏金菜单
## 2) new_game: 9大剧本 + 交互式中国版图点城选势力 + 君主肖像/五维雷达
## 3) challenge: 8关 PK 决战称霸双将对阵选关页

signal start_campaign(scenario_id: String, faction_id: String, difficulty: String, no_lifespan_override: int)
signal start_challenge(challenge_id: String)
signal continue_save(slot: String)
signal open_custom_heroes
signal open_codex
signal open_settings

var data: Dictionary = {}
var _view_mode: String = "landing" # "landing" | "new_game" | "challenge"
var _content_root: Control = null
var _scenario_idx: int = 5 # 208 赤壁风云
var _selected_faction: String = "shu-han"
var _selected_difficulty: String = "standard"
var _no_lifespan_override: int = -1 # -1=按剧本默认, 0=强制开启寿命, 1=强制无寿命
var _selected_challenge_idx: int = 0
var _terrain_cache: PackedStringArray = PackedStringArray()
var _anim_t: float = 0.0
var _art_bg: Control = null

func _ready() -> void:
	anchor_left = 0.0
	anchor_top = 0.0
	anchor_right = 1.0
	anchor_bottom = 1.0
	offset_left = 0.0
	offset_top = 0.0
	offset_right = 0.0
	offset_bottom = 0.0
	if data.has("settlements"):
		_terrain_cache = MapGenerator.generate_terrain(data["settlements"])
	_build_shell()
	show_view("landing")

func _process(delta: float) -> void:
	_anim_t += delta
	if _art_bg != null and is_instance_valid(_art_bg):
		_art_bg.queue_redraw()

func _fill_parent(c: Control) -> void:
	c.anchor_left = 0.0
	c.anchor_top = 0.0
	c.anchor_right = 1.0
	c.anchor_bottom = 1.0
	c.offset_left = 0.0
	c.offset_top = 0.0
	c.offset_right = 0.0
	c.offset_bottom = 0.0

func _build_shell() -> void:
	var bg := ColorRect.new()
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/ink_wash.gdshader")
	mat.set_shader_parameter("season_tint", Color(0.93, 0.89, 0.79, 1.0))
	mat.set_shader_parameter("vignette_strength", 0.28)
	bg.material = mat
	add_child(bg)
	_fill_parent(bg)

	_art_bg = Control.new()
	_art_bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_art_bg.draw.connect(_draw_ink_backdrop)
	add_child(_art_bg)
	_fill_parent(_art_bg)

	_content_root = Control.new()
	add_child(_content_root)
	_fill_parent(_content_root)

func _draw_ink_backdrop() -> void:
	var w: float = _art_bg.size.x
	var h: float = _art_bg.size.y
	if w < 10.0 or h < 10.0:
		return
	var drift: float = sin(_anim_t * 0.35) * 18.0
	# 朱砂旭日
	_art_bg.draw_circle(Vector2(w * 0.28, h * 0.24), minf(w, h) * 0.11, Color(0.62, 0.20, 0.16, 0.22))
	_art_bg.draw_arc(Vector2(w * 0.28, h * 0.24), minf(w, h) * 0.118, 0.0, TAU, 48, Color(0.72, 0.58, 0.31, 0.24), 1.5)
	# 三层青绿水墨远山
	_art_bg.draw_colored_polygon(PackedVector2Array([
		Vector2(0, h), Vector2(0, h * 0.58), Vector2(w * 0.12, h * 0.42), Vector2(w * 0.26, h * 0.62),
		Vector2(w * 0.42, h * 0.38), Vector2(w * 0.60, h * 0.60), Vector2(w * 0.78, h * 0.44), Vector2(w * 0.92, h * 0.54),
		Vector2(w, h * 0.50), Vector2(w, h)
	]), Color(0.28, 0.36, 0.34, 0.16))
	_art_bg.draw_colored_polygon(PackedVector2Array([
		Vector2(0, h), Vector2(0, h * 0.70), Vector2(w * 0.18, h * 0.52), Vector2(w * 0.35, h * 0.72),
		Vector2(w * 0.52, h * 0.49), Vector2(w * 0.72, h * 0.68), Vector2(w * 0.88, h * 0.56), Vector2(w, h * 0.66), Vector2(w, h)
	]), Color(0.20, 0.26, 0.24, 0.20))
	_art_bg.draw_colored_polygon(PackedVector2Array([
		Vector2(0, h), Vector2(0, h * 0.82), Vector2(w * 0.24, h * 0.68), Vector2(w * 0.48, h * 0.84),
		Vector2(w * 0.70, h * 0.66), Vector2(w * 0.90, h * 0.80), Vector2(w, h * 0.76), Vector2(w, h)
	]), Color(0.14, 0.16, 0.15, 0.22))
	# 飘墨云雾带
	_art_bg.draw_rect(Rect2(w * 0.05 + drift, h * 0.62, w * 0.38, 22), Color(0.96, 0.93, 0.86, 0.16))
	_art_bg.draw_rect(Rect2(w * 0.46 - drift * 0.8, h * 0.54, w * 0.36, 18), Color(0.96, 0.93, 0.86, 0.13))

func show_view(mode: String) -> void:
	_view_mode = mode
	for c in _content_root.get_children():
		c.queue_free()
	if mode == "landing":
		_build_landing()
	elif mode == "new_game":
		_sync_default_faction_for_scenario()
		_build_new_game()
	elif mode == "challenge":
		_build_challenge()

# ---------------------------------------------------------------------------
# 视图 1：RTK11 水墨卷轴主界面（landing）
# ---------------------------------------------------------------------------
func _build_landing() -> void:
	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 72)
	margin.add_theme_constant_override("margin_right", 84)
	margin.add_theme_constant_override("margin_top", 56)
	margin.add_theme_constant_override("margin_bottom", 40)
	_content_root.add_child(margin)
	_fill_parent(margin)

	var hbox := HBoxContainer.new()
	hbox.add_theme_constant_override("separation", 48)
	margin.add_child(hbox)

	# 左侧宏大书法标题与印鉴
	var left_v := VBoxContainer.new()
	left_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left_v.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	left_v.add_theme_constant_override("separation", 18)
	hbox.add_child(left_v)

	var seal_row := HBoxContainer.new()
	seal_row.add_theme_constant_override("separation", 12)
	left_v.add_child(seal_row)
	var seal_p := PanelContainer.new()
	var ssb := StyleBoxFlat.new()
	ssb.bg_color = InkTheme.CINNABAR
	ssb.border_color = InkTheme.BRASS_LIGHT
	ssb.set_border_width_all(2)
	ssb.set_corner_radius_all(4)
	ssb.content_margin_left = 10
	ssb.content_margin_right = 10
	ssb.content_margin_top = 4
	ssb.content_margin_bottom = 4
	seal_p.add_theme_stylebox_override("panel", ssb)
	seal_row.add_child(seal_p)
	var seal_l := Label.new()
	seal_l.text = "威力加强典藏版 · v4.5"
	seal_l.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	seal_l.add_theme_font_size_override("font_size", 15)
	seal_p.add_child(seal_l)

	var title := Label.new()
	title.text = "群 雄 志"
	title.add_theme_font_size_override("font_size", 86)
	title.add_theme_color_override("font_color", InkTheme.INK_DEEP)
	left_v.add_child(title)

	var sub_title := Label.new()
	sub_title.text = "三 国 策 略 战 役"
	sub_title.add_theme_font_size_override("font_size", 32)
	sub_title.add_theme_color_override("font_color", InkTheme.CINNABAR)
	left_v.add_child(sub_title)

	var tagline := Label.new()
	tagline.text = "对标《三国志11 威力加强版》  ·  原生离线便携桌面客户端\n96×64 无缝六角格中国舆图  |  吸收合并  |  单挑舌战  |  连环火海"
	tagline.add_theme_font_size_override("font_size", 17)
	tagline.add_theme_color_override("font_color", Color("#473d31"))
	left_v.add_child(tagline)

	# 右侧 RTK11 经典竖排暗漆鎏金菜单卡片
	var menu_p := PanelContainer.new()
	menu_p.custom_minimum_size = Vector2(360, 0)
	menu_p.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var msb := InkTheme.make_lacquer_panel(10, 2, Color(0.11, 0.10, 0.09, 0.90))
	msb.content_margin_left = 24
	msb.content_margin_right = 24
	msb.content_margin_top = 24
	msb.content_margin_bottom = 22
	menu_p.add_theme_stylebox_override("panel", msb)
	hbox.add_child(menu_p)

	var mv := VBoxContainer.new()
	mv.add_theme_constant_override("separation", 12)
	menu_p.add_child(mv)

	var mhead := Label.new()
	mhead.text = "— 霸 业 启 程 —"
	mhead.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	mhead.add_theme_font_size_override("font_size", 18)
	mhead.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	mv.add_child(mhead)

	var add_mbtn := func(txt: String, sub: String, primary: bool, disabled_flag: bool, fn: Callable):
		var b := Button.new()
		b.text = txt if sub == "" else "%s\n%s" % [txt, sub]
		b.custom_minimum_size = Vector2(0, 56 if sub != "" else 44)
		b.add_theme_font_size_override("font_size", 17 if primary else 15)
		b.disabled = disabled_flag
		if primary:
			InkTheme.style_lacquer_accent_button(b)
		else:
			InkTheme.style_lacquer_button(b)
		b.pressed.connect(fn)
		mv.add_child(b)

	var latest := SaveManager.get_latest_save_slot()
	var latest_sub := "暂无本地存档"
	if latest != "":
		for info in SaveManager.list_slots():
			if str(info.get("slot", "")) == latest and not bool(info.get("empty", false)):
				var fname := str(data.get("factions_by_id", {}).get(str(info.get("player_faction", "")), {}).get("name", str(info.get("player_faction", ""))))
				latest_sub = "%s · %d年%d月 · %s" % [str(info.get("scenario_name", "")), int(info.get("year", 0)), int(info.get("month", 0)), fname]
				break

	add_mbtn.call("新  游  戏", "9 大历史剧本 · 版图点城选势力", true, false, func():
		SoundEngine.play("seal")
		show_view("new_game")
	)
	add_mbtn.call("继  续  战  局", latest_sub, false, latest == "", func():
		SoundEngine.play("seal")
		continue_save.emit(latest)
	)
	add_mbtn.call("决  战  称  霸", "8 关经典名战微操挑战", false, false, func():
		SoundEngine.play("march")
		show_view("challenge")
	)
	add_mbtn.call("新 武 将 登 录", "", false, false, func():
		SoundEngine.play("click")
		open_custom_heroes.emit()
	)
	add_mbtn.call("群英宝鉴 · 功勋殿", "", false, false, func():
		SoundEngine.play("click")
		open_codex.emit()
	)
	add_mbtn.call("系  统  设  置", "", false, false, func():
		SoundEngine.play("click")
		open_settings.emit()
	)
	add_mbtn.call("退  出  游  戏", "", false, false, func():
		get_tree().quit()
	)

	var foot := Label.new()
	foot.text = "便携存档目录：%s" % SaveManager.saves_dir
	foot.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	foot.add_theme_font_size_override("font_size", 11)
	foot.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
	mv.add_child(foot)

# ---------------------------------------------------------------------------
# 视图 2：RTK11 剧本与交互式中国版图选势力页（new_game）
# ---------------------------------------------------------------------------
func _sync_default_faction_for_scenario() -> void:
	var scenarios: Array = data.get("scenarios", [])
	if scenarios.is_empty():
		return
	_scenario_idx = clampi(_scenario_idx, 0, scenarios.size() - 1)
	var sc: Dictionary = scenarios[_scenario_idx]
	var afs: Array = sc.get("active_factions", [])
	if not afs.has(_selected_faction) and afs.size() > 0:
		_selected_faction = "shu-han" if afs.has("shu-han") else ("cao-wei" if afs.has("cao-wei") else str(afs[0]))

func _build_new_game() -> void:
	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 24)
	margin.add_theme_constant_override("margin_right", 24)
	margin.add_theme_constant_override("margin_top", 18)
	margin.add_theme_constant_override("margin_bottom", 18)
	_content_root.add_child(margin)
	_fill_parent(margin)

	var root_v := VBoxContainer.new()
	root_v.add_theme_constant_override("separation", 12)
	margin.add_child(root_v)

	# 暗漆顶栏
	var bar := PanelContainer.new()
	bar.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(6, 2))
	root_v.add_child(bar)
	var bh := HBoxContainer.new()
	bar.add_child(bh)
	var bt := Label.new()
	bt.text = "选择历史剧本与执掌势力  （直接点击中国版图上任意都市即可切换势力！）"
	bt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bt.add_theme_font_size_override("font_size", 19)
	bt.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	bh.add_child(bt)
	var back_b := Button.new()
	back_b.text = "← 返回主菜单"
	InkTheme.style_lacquer_button(back_b)
	back_b.pressed.connect(func():
		SoundEngine.play("click")
		show_view("landing")
	)
	bh.add_child(back_b)

	# 三栏主体
	var cols := HBoxContainer.new()
	cols.size_flags_vertical = Control.SIZE_EXPAND_FILL
	cols.add_theme_constant_override("separation", 14)
	root_v.add_child(cols)

	# 左栏：9 剧本竖排卡片
	var left_p := PanelContainer.new()
	left_p.custom_minimum_size = Vector2(265, 0)
	left_p.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(6, 2))
	cols.add_child(left_p)
	var l_scroll := ScrollContainer.new()
	l_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	left_p.add_child(l_scroll)
	var lv := VBoxContainer.new()
	lv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	lv.add_theme_constant_override("separation", 6)
	l_scroll.add_child(lv)
	var lh := Label.new()
	lh.text = "九大历史剧本"
	lh.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	lh.add_theme_font_size_override("font_size", 16)
	lv.add_child(lh)

	var scenarios: Array = data.get("scenarios", [])
	for i in range(scenarios.size()):
		var sc: Dictionary = scenarios[i]
		var tag := " [无寿命]" if bool(sc.get("no_lifespan", false)) else ""
		var sb_btn := Button.new()
		sb_btn.text = "%d年 · %s%s" % [int(sc["year"]), str(sc["name"]), tag]
		sb_btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		sb_btn.custom_minimum_size = Vector2(0, 44)
		if i == _scenario_idx:
			InkTheme.style_lacquer_accent_button(sb_btn)
		else:
			InkTheme.style_lacquer_button(sb_btn)
		var captured_i: int = i
		sb_btn.pressed.connect(func():
			_scenario_idx = captured_i
			_no_lifespan_override = -1
			_sync_default_faction_for_scenario()
			SoundEngine.play("click")
			_build_new_game_refresh()
		)
		lv.add_child(sb_btn)

	var cur_sc: Dictionary = scenarios[_scenario_idx]

	# 中栏：交互式中国版图预览画布
	var mid_p := PanelContainer.new()
	mid_p.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	mid_p.size_flags_vertical = Control.SIZE_EXPAND_FILL
	mid_p.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(6, 2, Color(0.14, 0.13, 0.11, 0.94)))
	cols.add_child(mid_p)
	var mid_v := VBoxContainer.new()
	mid_v.size_flags_vertical = Control.SIZE_EXPAND_FILL
	mid_v.add_theme_constant_override("separation", 6)
	mid_p.add_child(mid_v)

	var sc_banner := Label.new()
	sc_banner.text = "【%d年 · %s】 %s" % [int(cur_sc["year"]), str(cur_sc["name"]), str(cur_sc["description"])]
	sc_banner.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	sc_banner.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	sc_banner.add_theme_font_size_override("font_size", 13)
	mid_v.add_child(sc_banner)

	var map_ctrl := _ChinaPickerMap.new()
	map_ctrl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	map_ctrl.size_flags_vertical = Control.SIZE_EXPAND_FILL
	map_ctrl.custom_minimum_size = Vector2(460, 380)
	map_ctrl.setup(data, _terrain_cache, cur_sc, _selected_faction)
	map_ctrl.faction_picked.connect(func(fid: String):
		_selected_faction = fid
		SoundEngine.play("click")
		_build_new_game_refresh()
	)
	mid_v.add_child(map_ctrl)

	# 底部势力快捷切换条
	var fac_strip := HFlowContainer.new()
	fac_strip.add_theme_constant_override("h_separation", 6)
	fac_strip.add_theme_constant_override("v_separation", 5)
	mid_v.add_child(fac_strip)
	for fid in cur_sc.get("active_factions", []):
		var fdef: Dictionary = data["factions_by_id"].get(str(fid), {})
		var fb := Button.new()
		fb.text = str(fdef.get("name", fid))
		fb.add_theme_font_size_override("font_size", 12)
		if str(fid) == _selected_faction:
			InkTheme.style_lacquer_accent_button(fb)
		else:
			InkTheme.style_lacquer_button(fb)
		var cfid: String = str(fid)
		fb.pressed.connect(func():
			_selected_faction = cfid
			SoundEngine.play("click")
			_build_new_game_refresh()
		)
		fac_strip.add_child(fb)

	# 右栏：君主肖像 + 五维雷达 + 势力详情 + 起兵按钮
	var right_p := PanelContainer.new()
	right_p.custom_minimum_size = Vector2(345, 0)
	right_p.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(6, 2))
	cols.add_child(right_p)
	var rv := VBoxContainer.new()
	rv.size_flags_vertical = Control.SIZE_EXPAND_FILL
	rv.add_theme_constant_override("separation", 10)
	right_p.add_child(rv)

	var fdef: Dictionary = data["factions_by_id"].get(_selected_faction, {})
	var fcol := Color(str(fdef.get("color", "#5a8da8")))
	var leader_name: String = str(cur_sc.get("leaders", {}).get(_selected_faction, fdef.get("leader", "")))
	var leader_off: Dictionary = data["officers_by_name"].get(leader_name, {})
	var leader_sk: String = str(data["skills_by_id"].get(str(leader_off.get("skill_id", "")), {}).get("name", ""))

	var head_l := Label.new()
	head_l.text = "%s  「%s」" % [str(fdef.get("name", _selected_faction)), str(fdef.get("epithet", ""))]
	head_l.add_theme_font_size_override("font_size", 20)
	head_l.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	rv.add_child(head_l)

	var pr_row := HBoxContainer.new()
	pr_row.add_theme_constant_override("separation", 10)
	rv.add_child(pr_row)
	var portrait := OfficerPortrait.new(Vector2(118, 146))
	portrait.set_officer(leader_off, fcol, leader_sk)
	pr_row.add_child(portrait)

	var radar := StatRadarView.new(Vector2(180, 146))
	radar.set_stats(leader_off.get("stats", {}), leader_off.get("aptitudes", {}))
	pr_row.add_child(radar)

	# 计算该势力城数、将领数与代表名将
	var holdings: Array = cur_sc.get("holdings", {}).get(_selected_faction, [])
	var city_names: Array[String] = []
	var tot_troops: int = 0
	for cid in holdings:
		var sd: Dictionary = data["settlements_by_id"].get(str(cid), {})
		if not sd.is_empty():
			city_names.append(str(sd["name"]))
			tot_troops += int(sd.get("base_troops", 0))
	var ov: Dictionary = cur_sc.get("officer_overrides", {})
	var fac_offs: Array = []
	for o in data["officers"]:
		var on: String = str(o["name"])
		var ofac: String = str(ov.get(on, o.get("default_faction", "")))
		if ofac == _selected_faction:
			fac_offs.append(o)
	fac_offs.sort_custom(func(a, b):
		var sa: int = int(a["stats"]["leadership"]) + int(a["stats"]["might"]) + int(a["stats"]["intellect"])
		var sb: int = int(b["stats"]["leadership"]) + int(b["stats"]["might"]) + int(b["stats"]["intellect"])
		return sa > sb
	)
	var rep_names: Array[String] = []
	for i in range(mini(6, fac_offs.size())):
		rep_names.append(str(fac_offs[i]["name"]))

	var stat_lbl := Label.new()
	stat_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	stat_lbl.text = "君主：%s  |  城池：%d 座  |  兵力：约 %d\n领地：%s\n名将（%d人）：%s" % [
		leader_name, holdings.size(), tot_troops,
		"、".join(city_names.slice(0, mini(6, city_names.size()))) + (" 等" if city_names.size() > 6 else ""),
		fac_offs.size(), "、".join(rep_names) if rep_names.size() > 0 else "待招揽"
	]
	stat_lbl.add_theme_font_size_override("font_size", 13)
	stat_lbl.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	rv.add_child(stat_lbl)

	var diff_row := HBoxContainer.new()
	diff_row.add_theme_constant_override("separation", 6)
	rv.add_child(diff_row)
	for pair in [["easy", "初级"], ["standard", "上级"], ["super", "超级"]]:
		var db := Button.new()
		db.text = pair[1]
		db.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		if _selected_difficulty == pair[0]:
			InkTheme.style_lacquer_accent_button(db)
		else:
			InkTheme.style_lacquer_button(db)
		var cd: String = pair[0]
		db.pressed.connect(func():
			_selected_difficulty = cd
			_build_new_game_refresh()
		)
		diff_row.add_child(db)

	var life_cb := CheckBox.new()
	life_cb.text = "无寿命限制（名将永不老死）"
	life_cb.button_pressed = (bool(cur_sc.get("no_lifespan", false)) if _no_lifespan_override == -1 else (_no_lifespan_override == 1))
	InkTheme.style_lacquer_checkbox(life_cb)
	life_cb.toggled.connect(func(v: bool): _no_lifespan_override = 1 if v else 0)
	rv.add_child(life_cb)

	var spacer := Control.new()
	spacer.size_flags_vertical = Control.SIZE_EXPAND_FILL
	rv.add_child(spacer)

	var go_b := Button.new()
	go_b.text = "起 兵 逐 鹿（开始战役）"
	go_b.custom_minimum_size = Vector2(0, 52)
	go_b.add_theme_font_size_override("font_size", 19)
	InkTheme.style_lacquer_accent_button(go_b)
	go_b.pressed.connect(func():
		SoundEngine.play("march")
		start_campaign.emit(str(cur_sc["id"]), _selected_faction, _selected_difficulty, _no_lifespan_override)
	)
	rv.add_child(go_b)

func _build_new_game_refresh() -> void:
	show_view("new_game")

# ---------------------------------------------------------------------------
# 视图 3：PK 决战称霸双将对阵选关页（challenge）
# ---------------------------------------------------------------------------
func _build_challenge() -> void:
	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 36)
	margin.add_theme_constant_override("margin_right", 36)
	margin.add_theme_constant_override("margin_top", 24)
	margin.add_theme_constant_override("margin_bottom", 24)
	_content_root.add_child(margin)
	_fill_parent(margin)

	var root_v := VBoxContainer.new()
	root_v.add_theme_constant_override("separation", 14)
	margin.add_child(root_v)

	var bar := PanelContainer.new()
	bar.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(6, 2))
	root_v.add_child(bar)
	var bh := HBoxContainer.new()
	bar.add_child(bh)
	var bt := Label.new()
	bt.text = "PK 决战称霸模式（8 关经典战役微操挑战）"
	bt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bt.add_theme_font_size_override("font_size", 21)
	bt.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	bh.add_child(bt)
	var back_b := Button.new()
	back_b.text = "← 返回主菜单"
	InkTheme.style_lacquer_button(back_b)
	back_b.pressed.connect(func(): show_view("landing"))
	bh.add_child(back_b)

	var cols := HBoxContainer.new()
	cols.size_flags_vertical = Control.SIZE_EXPAND_FILL
	cols.add_theme_constant_override("separation", 18)
	root_v.add_child(cols)

	var challenges: Array = data.get("challenges", [])
	var lp := PanelContainer.new()
	lp.custom_minimum_size = Vector2(360, 0)
	lp.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(6, 2))
	cols.add_child(lp)
	var lv := VBoxContainer.new()
	lv.add_theme_constant_override("separation", 8)
	lp.add_child(lv)
	for i in range(challenges.size()):
		var ch: Dictionary = challenges[i]
		var cb := Button.new()
		cb.text = "%s  %s  （限 %d 旬）" % [str(ch["difficulty"]), str(ch["name"]), int(ch["limit_xuns"])]
		cb.alignment = HORIZONTAL_ALIGNMENT_LEFT
		cb.custom_minimum_size = Vector2(0, 48)
		if i == _selected_challenge_idx:
			InkTheme.style_lacquer_accent_button(cb)
		else:
			InkTheme.style_lacquer_button(cb)
		var ci: int = i
		cb.pressed.connect(func():
			_selected_challenge_idx = ci
			SoundEngine.play("click")
			show_view("challenge")
		)
		lv.add_child(cb)

	var ch: Dictionary = challenges[clampi(_selected_challenge_idx, 0, challenges.size() - 1)]
	var rp := PanelContainer.new()
	rp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	rp.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(8, 2))
	cols.add_child(rp)
	var rv := VBoxContainer.new()
	rv.add_theme_constant_override("separation", 16)
	rp.add_child(rv)

	var ct := Label.new()
	ct.text = "%s · %d年  %s" % [str(ch["name"]), int(ch["year"]), str(ch["difficulty"])]
	ct.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	ct.add_theme_font_size_override("font_size", 28)
	ct.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	rv.add_child(ct)

	var p_units: Array = ch.get("player_units", [])
	var e_units: Array = ch.get("enemy_units", [])
	var p_name := str(p_units[0]["officer"]) if p_units.size() > 0 else ""
	var e_name := str(e_units[0]["officer"]) if e_units.size() > 0 else ""
	var p_off: Dictionary = data["officers_by_name"].get(p_name, {})
	var e_off: Dictionary = data["officers_by_name"].get(e_name, {})
	var p_col := Color(str(data["factions_by_id"].get(str(ch["player_faction"]), {}).get("color", "#4fa597")))
	var e_col := Color(str(data["factions_by_id"].get(str(ch["enemy_faction"]), {}).get("color", "#b83e31")))

	var vs_row := HBoxContainer.new()
	vs_row.alignment = BoxContainer.ALIGNMENT_CENTER
	vs_row.add_theme_constant_override("separation", 36)
	rv.add_child(vs_row)
	var pp := OfficerPortrait.new(Vector2(150, 186))
	pp.set_officer(p_off, p_col, str(data["skills_by_id"].get(str(p_off.get("skill_id", "")), {}).get("name", "")))
	vs_row.add_child(pp)
	var vs_l := Label.new()
	vs_l.text = "VS"
	vs_l.add_theme_font_size_override("font_size", 38)
	vs_l.add_theme_color_override("font_color", InkTheme.CINNABAR_HOV)
	vs_row.add_child(vs_l)
	var ep := OfficerPortrait.new(Vector2(150, 186))
	ep.set_officer(e_off, e_col, str(data["skills_by_id"].get(str(e_off.get("skill_id", "")), {}).get("name", "")))
	vs_row.add_child(ep)

	var obj_l := Label.new()
	obj_l.text = "胜利目标：%s\n限定旬数：%d 旬  |  我方出战：%d 队  |  敌方守军：%d 队  |  预置设施：%d 处" % [
		str(ch["objective"]), int(ch["limit_xuns"]), p_units.size(), e_units.size(), ch.get("facilities", []).size()
	]
	obj_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	obj_l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	obj_l.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	obj_l.add_theme_font_size_override("font_size", 16)
	rv.add_child(obj_l)

	var go_c := Button.new()
	go_c.text = "立  即  出  战"
	go_c.custom_minimum_size = Vector2(0, 54)
	go_c.add_theme_font_size_override("font_size", 20)
	InkTheme.style_lacquer_accent_button(go_c)
	var ch_id := str(ch["id"])
	go_c.pressed.connect(func():
		SoundEngine.play("march")
		start_challenge.emit(ch_id)
	)
	rv.add_child(go_c)

# ---------------------------------------------------------------------------
# 内部交互式中国版图选势力画布
# ---------------------------------------------------------------------------
class _ChinaPickerMap extends Control:
	signal faction_picked(faction_id: String)

	var _data: Dictionary = {}
	var _terrain: PackedStringArray = PackedStringArray()
	var _scenario: Dictionary = {}
	var _selected_fac: String = ""
	var _owner_map: Dictionary = {}
	var _city_pts: Array = []
	var _hovered_city: Dictionary = {}
	var _hover_pos: Vector2 = Vector2.ZERO
	var _map_tex: ImageTexture = null

	func _notification(what: int) -> void:
		if what == NOTIFICATION_MOUSE_EXIT and not _hovered_city.is_empty():
			_hovered_city = {}
			queue_redraw()

	func setup(p_data: Dictionary, p_terrain: PackedStringArray, p_sc: Dictionary, p_fac: String) -> void:
		_data = p_data
		var rebuild_tex: bool = (_terrain != p_terrain) or (_map_tex == null)
		_terrain = p_terrain
		_scenario = p_sc
		_selected_fac = p_fac
		_owner_map.clear()
		for fid in p_sc.get("holdings", {}).keys():
			for cid in p_sc["holdings"][fid]:
				_owner_map[str(cid)] = str(fid)
		if rebuild_tex and not _terrain.is_empty():
			_build_terrain_texture()
		queue_redraw()

	func _build_terrain_texture() -> void:
		var img := Image.create(HexMath.MAP_W, HexMath.MAP_H, false, Image.FORMAT_RGBA8)
		for r in range(HexMath.MAP_H):
			for q in range(HexMath.MAP_W):
				var t: String = _terrain[r * HexMath.MAP_W + q]
				var col := Color("#b6c199")
				match t:
					"river": col = Color("#588898")
					"ford": col = Color("#87abaa")
					"mountain": col = Color("#6d7064")
					"cliffroad": col = Color("#9b8b70")
					"forest": col = Color("#65845c")
					"swamp": col = Color("#849782")
					"poison": col = Color("#7a6680")
					"sand": col = Color("#d8c190")
					"waste": col = Color("#c7b896")
					"road": col = Color("#d7c9a6")
					"settlement": col = Color("#c8b48e")
				var shade: float = float(((q * 13 + r * 29 + (q ^ r) * 7) % 9) - 4) * 0.008
				col = Color(
					clampf(col.r + shade, 0.0, 1.0),
					clampf(col.g + shade, 0.0, 1.0),
					clampf(col.b + shade * 0.8, 0.0, 1.0),
					1.0
				)
				img.set_pixel(q, r, col)
		_map_tex = ImageTexture.create_from_image(img)

	func _find_city_near(pos: Vector2, max_dist: float) -> Dictionary:
		var best: Dictionary = {}
		var best_d: float = max_dist
		for cp_v in _city_pts:
			var cp: Dictionary = cp_v
			var d: float = pos.distance_to(cp["pos"] as Vector2)
			if d < best_d:
				best_d = d
				best = cp
		return best

	func _gui_input(event: InputEvent) -> void:
		if event is InputEventMouseMotion:
			var mm := event as InputEventMouseMotion
			_hover_pos = mm.position
			var hit: Dictionary = _find_city_near(mm.position, 22.0)
			var prev_id: String = str(_hovered_city.get("id", ""))
			var cur_id: String = str(hit.get("id", ""))
			if prev_id != cur_id or not hit.is_empty():
				_hovered_city = hit
				queue_redraw()
		elif event is InputEventMouseButton:
			var mb := event as InputEventMouseButton
			if mb.pressed and mb.button_index == MOUSE_BUTTON_LEFT:
				var hit: Dictionary = _find_city_near(mb.position, 26.0)
				var owner: String = str(hit.get("owner", ""))
				if owner != "":
					faction_picked.emit(owner)

	func _draw() -> void:
		var w: float = size.x
		var h: float = size.y
		if w < 20.0 or h < 20.0 or _terrain.is_empty():
			return
		var font: Font = InkTheme.get_font()
		draw_rect(Rect2(Vector2.ZERO, size), Color("#ddd1b6"), true)
		if _map_tex != null:
			draw_texture_rect(_map_tex, Rect2(Vector2.ZERO, size), false)
		else:
			var fx: float = w / float(HexMath.MAP_W)
			var fy: float = h / float(HexMath.MAP_H)
			for r in range(HexMath.MAP_H):
				for q in range(HexMath.MAP_W):
					var t: String = _terrain[r * HexMath.MAP_W + q]
					var col := Color("#b6c199")
					if t == "river": col = Color("#588898")
					elif t == "mountain": col = Color("#6d7064")
					elif t == "forest": col = Color("#65845c")
					elif t == "sand": col = Color("#d8c190")
					elif t == "road": col = Color("#d7c9a6")
					draw_rect(Rect2(float(q) * fx, float(r) * fy, fx + 0.5, fy + 0.5), col)

		# Subtle Xuan-paper border vignette inside map canvas
		draw_rect(Rect2(0.0, 0.0, w, 12.0), Color(0.16, 0.13, 0.09, 0.16), true)
		draw_rect(Rect2(0.0, h - 12.0, w, 12.0), Color(0.16, 0.13, 0.09, 0.16), true)
		draw_rect(Rect2(0.0, 0.0, 12.0, h), Color(0.16, 0.13, 0.09, 0.16), true)
		draw_rect(Rect2(w - 12.0, 0.0, 12.0, h), Color(0.16, 0.13, 0.09, 0.16), true)

		var sx: float = w / float(HexMath.MAP_W)
		var sy: float = h / float(HexMath.MAP_H)
		_city_pts.clear()
		var facs: Dictionary = _data.get("factions_by_id", {})
		var hov_id: String = str(_hovered_city.get("id", ""))

		# Pass 1: Soft territory aura halos for owned cities
		for s_v in _data.get("settlements", []):
			var s: Dictionary = s_v
			if str(s["kind"]) != "city":
				continue
			var sid: String = str(s["id"])
			var owner: String = str(_owner_map.get(sid, ""))
			if owner == "" or not facs.has(owner):
				continue
			var pos := Vector2((float(s["q"]) + 0.5) * sx, (float(s["r"]) + 0.5) * sy)
			var col := Color(str(facs[owner]["color"]))
			var is_sel: bool = (owner == _selected_fac)
			var aura_r: float = (34.0 if str(s.get("size", "")) == "large" else 26.0) * (1.12 if is_sel else 1.0)
			draw_circle(pos, aura_r, Color(col.r, col.g, col.b, 0.16 if is_sel else 0.10))
			draw_circle(pos, aura_r * 0.62, Color(col.r, col.g, col.b, 0.24 if is_sel else 0.15))

		# Pass 2: City dots, selection/hover rings & labels
		for s_v in _data.get("settlements", []):
			var s: Dictionary = s_v
			if str(s["kind"]) != "city":
				continue
			var sid: String = str(s["id"])
			var owner: String = str(_owner_map.get(sid, ""))
			var pos := Vector2((float(s["q"]) + 0.5) * sx, (float(s["r"]) + 0.5) * sy)
			_city_pts.append({
				"id": sid,
				"pos": pos,
				"owner": owner,
				"name": str(s["name"]),
				"base_troops": int(s.get("base_troops", 0)),
			})
			var is_sel: bool = (owner != "" and owner == _selected_fac)
			var is_hov: bool = (sid == hov_id)
			var col := Color(str(facs[owner]["color"])) if owner != "" and facs.has(owner) else Color("#7d7567")
			if is_sel:
				draw_circle(pos, 11.5, Color(0.95, 0.80, 0.32, 0.42))
				draw_arc(pos, 12.0, 0.0, TAU, 18, InkTheme.BRASS_LIGHT, 2.0)
			if is_hov:
				draw_circle(pos, 14.5, Color(1.0, 0.94, 0.68, 0.36))
				draw_arc(pos, 15.0, 0.0, TAU, 20, Color("#fff5c8"), 2.2)
			var dot_r: float = 7.0 if is_hov else (6.2 if is_sel else 4.8)
			draw_circle(pos, dot_r, col)
			draw_arc(pos, dot_r, 0.0, TAU, 14, Color("#1e1a16"), 1.3)
			var cn: String = str(s["name"])
			if is_sel or is_hov or str(s["size"]) == "large":
				draw_string_outline(font, pos + Vector2(-12.0, -9.0), cn, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, 3, Color("#15110d"))
				draw_string(font, pos + Vector2(-12.0, -9.0), cn, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("#fff7d6") if (is_sel or is_hov) else Color("#f2e8d2"))

		# Pass 3: Dark-lacquer hover tooltip
		if not _hovered_city.is_empty():
			var cname: String = str(_hovered_city.get("name", ""))
			var cowner: String = str(_hovered_city.get("owner", ""))
			var fname: String = "空城"
			if cowner != "" and facs.has(cowner):
				fname = str(facs[cowner].get("name", cowner))
			var btroops: int = int(_hovered_city.get("base_troops", 0))
			var tip: String = "%s · %s · 兵力 %d" % [cname, fname, btroops]
			var fs: int = 12
			var tw: float = font.get_string_size(tip, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
			var bw: float = tw + 16.0
			var bh: float = 24.0
			var tp: Vector2 = _hover_pos + Vector2(14.0, 14.0)
			if tp.x + bw > w - 8.0:
				tp.x = _hover_pos.x - bw - 12.0
			if tp.y + bh > h - 8.0:
				tp.y = _hover_pos.y - bh - 10.0
			tp.x = clampf(tp.x, 6.0, maxf(6.0, w - bw - 6.0))
			tp.y = clampf(tp.y, 6.0, maxf(6.0, h - bh - 6.0))
			var tip_rect := Rect2(tp, Vector2(bw, bh))
			draw_rect(tip_rect, Color(0.10, 0.09, 0.08, 0.93), true)
			draw_rect(tip_rect, InkTheme.BRASS_LIGHT, false, 1.2)
			draw_string(font, tp + Vector2(8.0, 16.5), tip, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, InkTheme.IVORY_TEXT)

		draw_rect(Rect2(Vector2.ZERO, size), InkTheme.BRASS_BORDER, false, 2.0)
