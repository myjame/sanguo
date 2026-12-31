class_name TitleScreen
extends Control

## 水墨卷轴主菜单（9史实剧本 / 继续存档 / 决战称霸8关 / 自建武将 / 群英宝鉴 / 退出）

signal start_campaign(scenario_id: String, faction_id: String, difficulty: String)
signal start_challenge(challenge_id: String)
signal continue_save(slot: String)
signal open_custom_heroes
signal open_codex
signal open_settings

var data: Dictionary = {}
var _scenario_idx: int = 5 # Default: 208 赤壁风云
var _faction_opt: OptionButton
var _diff_opt: OptionButton
var _sc_desc: Label
var _sc_list: ItemList

func _ready() -> void:
	anchor_left = 0.0
	anchor_top = 0.0
	anchor_right = 1.0
	anchor_bottom = 1.0
	offset_left = 0.0
	offset_top = 0.0
	offset_right = 0.0
	offset_bottom = 0.0
	_build_ui()

func _fill_parent(c: Control) -> void:
	c.anchor_left = 0.0
	c.anchor_top = 0.0
	c.anchor_right = 1.0
	c.anchor_bottom = 1.0
	c.offset_left = 0.0
	c.offset_top = 0.0
	c.offset_right = 0.0
	c.offset_bottom = 0.0

func _build_ui() -> void:
	# Ink wash parchment background with shader
	var bg := ColorRect.new()
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/ink_wash.gdshader")
	mat.set_shader_parameter("season_tint", Color(0.93, 0.89, 0.79, 1.0))
	mat.set_shader_parameter("vignette_strength", 0.25)
	bg.material = mat
	add_child(bg)
	_fill_parent(bg)

	# Decorative mountain silhouette drawn via custom Control
	var art := Control.new()
	art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	art.draw.connect(func():
		var w := art.size.x
		var h := art.size.y
		art.draw_colored_polygon(PackedVector2Array([
			Vector2(0, h), Vector2(0, h * 0.62), Vector2(w * 0.14, h * 0.44), Vector2(w * 0.30, h * 0.68),
			Vector2(w * 0.48, h * 0.42), Vector2(w * 0.68, h * 0.66), Vector2(w * 0.86, h * 0.48), Vector2(w, h * 0.60), Vector2(w, h)
		]), Color(0.32, 0.37, 0.34, 0.16))
		art.draw_colored_polygon(PackedVector2Array([
			Vector2(0, h), Vector2(0, h * 0.76), Vector2(w * 0.22, h * 0.58), Vector2(w * 0.44, h * 0.78),
			Vector2(w * 0.64, h * 0.55), Vector2(w * 0.88, h * 0.74), Vector2(w, h * 0.66), Vector2(w, h)
		]), Color(0.22, 0.26, 0.24, 0.18))
		# Vermilion sun seal
		art.draw_circle(Vector2(w * 0.82, h * 0.20), 46.0, Color(0.62, 0.20, 0.16, 0.18))
	)
	add_child(art)
	_fill_parent(art)

	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 48)
	margin.add_theme_constant_override("margin_right", 48)
	margin.add_theme_constant_override("margin_top", 30)
	margin.add_theme_constant_override("margin_bottom", 24)
	add_child(margin)
	_fill_parent(margin)

	var root_v := VBoxContainer.new()
	root_v.add_theme_constant_override("separation", 18)
	margin.add_child(root_v)

	# Title Banner
	var top := HBoxContainer.new()
	root_v.add_child(top)
	var title_v := VBoxContainer.new()
	title_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(title_v)
	var main_title := Label.new()
	main_title.text = "群 雄 志 · 三 国 策 略 战 役"
	main_title.add_theme_font_size_override("font_size", 44)
	main_title.add_theme_color_override("font_color", InkTheme.INK_DEEP)
	title_v.add_child(main_title)
	var sub := Label.new()
	sub.text = "v4.1.0 Godot 4 原生离线桌面版  |  全面对标《三国志11 威力加强版》  |  96×64 六角格无缝舆图 · 吸收合并 · 单挑舌战 · 连环火海"
	sub.add_theme_font_size_override("font_size", 15)
	sub.add_theme_color_override("font_color", InkTheme.CINNABAR)
	title_v.add_child(sub)

	var seal_panel := PanelContainer.new()
	seal_panel.add_theme_stylebox_override("panel", InkTheme.make_panel_style(InkTheme.CINNABAR, InkTheme.INK_DEEP, 2, 4))
	top.add_child(seal_panel)
	var seal_lbl := Label.new()
	seal_lbl.text = "便携单机\n典藏版"
	seal_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	seal_lbl.add_theme_color_override("font_color", InkTheme.PAPER_PANEL)
	seal_lbl.add_theme_font_size_override("font_size", 16)
	seal_panel.add_child(seal_lbl)

	# Main 2-column content
	var cols := HBoxContainer.new()
	cols.size_flags_vertical = Control.SIZE_EXPAND_FILL
	cols.add_theme_constant_override("separation", 22)
	root_v.add_child(cols)

	# Left: Scenario & Faction Selector
	var left_p := PanelContainer.new()
	left_p.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left_p.size_flags_stretch_ratio = 1.4
	cols.add_child(left_p)
	var lv := VBoxContainer.new()
	lv.add_theme_constant_override("separation", 10)
	left_p.add_child(lv)

	DialogBase.add_info(lv, "一、选择历史剧本（共 9 个剧本，含 251 英雄集结）", InkTheme.INK_DEEP, 18)
	_sc_list = ItemList.new()
	_sc_list.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_sc_list.custom_minimum_size = Vector2(0, 340)
	for sc in data.get("scenarios", []):
		var tag := " [无寿命限制]" if bool(sc.get("no_lifespan", false)) else ""
		_sc_list.add_item("%d年 · %s%s" % [int(sc["year"]), str(sc["name"]), tag])
	_sc_list.select(_scenario_idx)
	_sc_list.item_selected.connect(_on_scenario_selected)
	lv.add_child(_sc_list)

	_sc_desc = DialogBase.add_info(lv, "", InkTheme.INK_MUTED, 14)

	var opt_row := HBoxContainer.new()
	opt_row.add_theme_constant_override("separation", 12)
	lv.add_child(opt_row)
	opt_row.add_child(_make_lbl("执掌势力："))
	_faction_opt = OptionButton.new()
	_faction_opt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	opt_row.add_child(_faction_opt)
	opt_row.add_child(_make_lbl("难度："))
	_diff_opt = OptionButton.new()
	_diff_opt.add_item("初级（轻松）", 0)
	_diff_opt.add_item("上级（标准）", 1)
	_diff_opt.add_item("超级（挑战）", 2)
	_diff_opt.select(1)
	opt_row.add_child(_diff_opt)

	var start_btn := Button.new()
	start_btn.text = "起 兵 逐 鹿（开始新战役）"
	start_btn.custom_minimum_size = Vector2(0, 46)
	start_btn.add_theme_font_size_override("font_size", 19)
	InkTheme.style_primary_button(start_btn)
	start_btn.pressed.connect(func():
		var sc: Dictionary = data["scenarios"][_scenario_idx]
		var fid := str(_faction_opt.get_item_metadata(_faction_opt.selected))
		var diffs := ["easy", "standard", "super"]
		SoundEngine.play("seal")
		start_campaign.emit(str(sc["id"]), fid, diffs[_diff_opt.selected])
	)
	lv.add_child(start_btn)

	# Right: Continue / PK Challenges / Tools
	var right_p := PanelContainer.new()
	right_p.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	right_p.size_flags_stretch_ratio = 1.0
	cols.add_child(right_p)
	var rv := VBoxContainer.new()
	rv.add_theme_constant_override("separation", 8)
	right_p.add_child(rv)

	var latest := SaveManager.get_latest_save_slot()
	var cont_btn := Button.new()
	cont_btn.text = "继续上次战局（%s）" % (latest if latest != "" else "暂无存档")
	cont_btn.disabled = (latest == "")
	cont_btn.custom_minimum_size = Vector2(0, 42)
	InkTheme.style_jade_button(cont_btn)
	cont_btn.pressed.connect(func():
		SoundEngine.play("seal")
		continue_save.emit(latest)
	)
	rv.add_child(cont_btn)

	rv.add_child(HSeparator.new())
	DialogBase.add_info(rv, "二、PK 决战称霸模式（8 关独立战役微操挑战）", InkTheme.INK_DEEP, 16)
	var ch_scroll := ScrollContainer.new()
	ch_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	ch_scroll.custom_minimum_size = Vector2(0, 300)
	rv.add_child(ch_scroll)
	var ch_v := VBoxContainer.new()
	ch_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ch_v.add_theme_constant_override("separation", 5)
	ch_scroll.add_child(ch_v)
	for ch in data.get("challenges", []):
		var cb := Button.new()
		cb.text = "%s %s（限%d旬）" % [str(ch["difficulty"]), str(ch["name"]), int(ch["limit_xuns"])]
		cb.alignment = HORIZONTAL_ALIGNMENT_LEFT
		cb.tooltip_text = str(ch["objective"])
		var cid := str(ch["id"])
		cb.pressed.connect(func():
			SoundEngine.play("march")
			start_challenge.emit(cid)
		)
		ch_v.add_child(cb)

	rv.add_child(HSeparator.new())
	var tools := GridContainer.new()
	tools.columns = 2
	tools.add_theme_constant_override("h_separation", 8)
	tools.add_theme_constant_override("v_separation", 8)
	rv.add_child(tools)
	var b_hero := Button.new()
	b_hero.text = "自建新武将"
	b_hero.pressed.connect(func(): open_custom_heroes.emit())
	tools.add_child(b_hero)
	var b_codex := Button.new()
	b_codex.text = "群英宝鉴/功勋"
	b_codex.pressed.connect(func(): open_codex.emit())
	tools.add_child(b_codex)
	var b_set := Button.new()
	b_set.text = "系统设置"
	b_set.pressed.connect(func(): open_settings.emit())
	tools.add_child(b_set)
	var b_quit := Button.new()
	b_quit.text = "退出桌面端"
	b_quit.pressed.connect(func(): get_tree().quit())
	tools.add_child(b_quit)

	DialogBase.add_info(root_v, "便携存档路径：%s" % SaveManager.saves_dir, InkTheme.INK_MUTED, 13)
	_on_scenario_selected(_scenario_idx)

func _on_scenario_selected(idx: int) -> void:
	_scenario_idx = idx
	var sc: Dictionary = data["scenarios"][idx]
	_sc_desc.text = "%s\n目标：%s" % [str(sc["description"]), str(sc["objective"])]
	_faction_opt.clear()
	var i := 0
	for fid in sc.get("active_factions", []):
		var fname := str(data["factions_by_id"].get(fid, {}).get("name", fid))
		_faction_opt.add_item(fname, i)
		_faction_opt.set_item_metadata(i, str(fid))
		i += 1
	if _faction_opt.item_count > 0:
		_faction_opt.select(0)

func _make_lbl(txt: String) -> Label:
	var l := Label.new()
	l.text = txt
	return l
