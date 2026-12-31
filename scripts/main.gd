extends Control

## 《群雄志》v4.5.0 主控制器（RTK11 PK 暗漆鎏金桌面交互体系）
## - 悬浮层级指令菜单（HexCommandMenu）+ 选部队即显移动范围 + 移后菜单 + 右键逐级撤销
## - 战斗悬停实时预测浮卡（CombatForecastCard）+ 多旬自动行军 + Tab 待命部队循环 + 5种地图图层
## - 大地图活地块建造与实时空间「吸收合并」箭头预览（OnMapBuildBar）

var data: Dictionary = {}
var state: Dictionary = {}

var _title_screen: TitleScreen = null
var _game_root: Control = null
var _map_view: InkMapView = null
var _minimap: MinimapView = null
var _cmd_menu: HexCommandMenu = null
var _forecast_card: CombatForecastCard = null
var _build_bar: OnMapBuildBar = null
var _turn_summary_bar: TurnSummaryBar = null
var _cutin_overlay: TacticCutInOverlay = null

var _top_date_lbl: Label = null
var _top_fac_lbl: Label = null
var _top_ap_bar: ProgressBar = null
var _top_res_lbl: Label = null
var _patrol_units_btn: Button = null
var _patrol_cities_btn: Button = null
var _layer_btns: Dictionary = {}

var _info_card_panel: PanelContainer = null
var _info_portrait: OfficerPortrait = null
var _info_text_lbl: RichTextLabel = null
var _log_box: VBoxContainer = null
var _toast_lbl: Label = null
var _cheat_bar_panel: PanelContainer = null

var _selected_sid: String = ""
var _selected_uid: String = ""
var _pending_mode: String = "" # "", "attack:<tid>", "strat:<sid>", "facility:<kind>", "waypoint"
var _pre_move_snapshot: Dictionary = {}
var _pre_move_uid: String = ""
var _tab_unit_idx: int = 0
var _city_cycle_idx: int = 0
var _toast_timer: float = 0.0
var _hof_recorded: bool = false
var _ending_shown: bool = false
var _is_capture_mode: bool = false
var _last_mouse_screen: Vector2 = Vector2(720, 430)

func _ready() -> void:
	theme = InkTheme.build_theme()
	DataRegistry.ensure_loaded()
	data = DataRegistry.to_bundle()

	var cfg: Dictionary = SaveManager.load_settings()
	SoundEngine.enabled = bool(cfg.get("sfx_enabled", true))
	SoundEngine.volume = float(cfg.get("sfx_volume", 0.65))
	SoundEngine.bgm_enabled = bool(cfg.get("bgm_enabled", true))
	SoundEngine.bgm_volume = float(cfg.get("bgm_volume", 0.28))
	SoundEngine.update_bgm_state()

	_show_title_screen()

	if OS.get_cmdline_args().has("--capture-verify"):
		_is_capture_mode = true
		call_deferred("_run_capture_verify")

func _process(delta: float) -> void:
	if _toast_timer > 0.0:
		_toast_timer -= delta
		if _toast_timer <= 0.0 and _toast_lbl != null:
			_toast_lbl.visible = false

func _input(event: InputEvent) -> void:
	if event is InputEventMouseMotion:
		_last_mouse_screen = (event as InputEventMouseMotion).position

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		var k := event as InputEventKey
		if k.keycode == KEY_F11:
			var cur := DisplayServer.window_get_mode()
			DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED if cur == DisplayServer.WINDOW_MODE_FULLSCREEN else DisplayServer.WINDOW_MODE_FULLSCREEN)
			return
		if state.is_empty() or _title_screen != null:
			return
		if get_viewport().gui_get_focus_owner() is LineEdit:
			return
		if k.keycode == KEY_F5:
			_quick_save()
		elif k.keycode == KEY_F9:
			_quick_load()
		elif k.keycode == KEY_F2 or k.keycode == KEY_QUOTELEFT:
			_open_editor_cheat()
		elif k.keycode == KEY_F1:
			_open_help_guide()
		elif k.keycode == KEY_K and (k.ctrl_pressed or k.meta_pressed):
			_open_command_palette()
		elif k.keycode == KEY_TAB:
			_cycle_idle_unit()
			get_viewport().set_input_as_handled()
		elif k.keycode == KEY_M:
			_cycle_idle_city()
		elif k.keycode == KEY_Z:
			_undo()
		elif k.keycode == KEY_ESCAPE:
			_handle_cancel_step()
		elif k.keycode == KEY_SPACE:
			_focus_home_city()

func _close_top_dialog() -> bool:
	for i in range(get_child_count() - 1, -1, -1):
		var c := get_child(i)
		if c is DialogBase:
			c.queue_free()
			return true
	return false

func _show_title_screen() -> void:
	if _game_root != null:
		_game_root.queue_free()
		_game_root = null
	if _title_screen != null:
		_title_screen.queue_free()
	_title_screen = TitleScreen.new()
	_title_screen.data = data
	_title_screen.start_campaign.connect(_on_start_campaign)
	_title_screen.start_challenge.connect(_on_start_challenge)
	_title_screen.continue_save.connect(_on_load_slot)
	_title_screen.open_custom_heroes.connect(func(): add_child(CustomHeroDialog.new(data)))
	_title_screen.open_codex.connect(func(): add_child(SaveLoadDialog.new("codex", data)))
	_title_screen.open_settings.connect(func(): add_child(SaveLoadDialog.new("settings", data)))
	add_child(_title_screen)

func _on_start_campaign(scenario_id: String, faction_id: String, difficulty: String, no_lifespan_override: int = -1) -> void:
	var custom := SaveManager.load_custom_officers()
	state = GameStateBuilder.new_campaign(scenario_id, faction_id, difficulty, data, custom)
	if no_lifespan_override >= 0:
		state["no_lifespan"] = (no_lifespan_override == 1)
	_hof_recorded = false
	_ending_shown = false
	_enter_game_view()
	_focus_home_city(false)

func _on_start_challenge(challenge_id: String) -> void:
	state = GameStateBuilder.new_challenge(challenge_id, data)
	_hof_recorded = false
	_ending_shown = false
	_enter_game_view()
	for uid in state["units"].keys():
		var u: Dictionary = state["units"][uid]
		if str(u["faction"]) == str(state["player_faction"]):
			_map_view.center_on_hex(int(u["q"]), int(u["r"]), 1.08)
			_select_hex(int(u["q"]), int(u["r"]), true)
			break

func _on_load_slot(slot: String) -> void:
	var loaded := SaveManager.load_slot(slot)
	if loaded.is_empty():
		_toast("存档不存在或已损坏。")
		return
	state = GameStateBuilder.restore_from_save(loaded["state"])
	_hof_recorded = false
	_ending_shown = false
	_enter_game_view()
	_focus_home_city(false)
	_toast("已读取存档：%s" % slot)

func _on_import_state(raw_state: Dictionary) -> void:
	if raw_state.is_empty():
		_toast("导入的战局数据无效。")
		return
	state = GameStateBuilder.restore_from_save(raw_state)
	_hof_recorded = false
	_ending_shown = false
	_enter_game_view()
	_focus_home_city(false)
	_toast("已载入外部导入战局！")

func _fill_full(c: Control) -> void:
	c.anchor_left = 0.0
	c.anchor_top = 0.0
	c.anchor_right = 1.0
	c.anchor_bottom = 1.0
	c.offset_left = 0.0
	c.offset_top = 0.0
	c.offset_right = 0.0
	c.offset_bottom = 0.0

func _enter_game_view() -> void:
	if _title_screen != null:
		_title_screen.queue_free()
		_title_screen = null
	if _game_root != null:
		_game_root.queue_free()
	_clear_pre_move()

	_game_root = Control.new()
	add_child(_game_root)
	_fill_full(_game_root)

	# 1. 全屏水墨六角格大地图
	_map_view = InkMapView.new()
	_map_view.state = state
	_map_view.data = data
	_map_view.hex_clicked.connect(_on_hex_clicked)
	_map_view.hex_hovered.connect(_on_hex_hovered)
	_game_root.add_child(_map_view)
	_fill_full(_map_view)

	# 2. RTK11 深墨暗漆鎏金顶栏
	var top_bar := PanelContainer.new()
	var tbsb := InkTheme.make_lacquer_panel(0, 2, Color(0.10, 0.09, 0.08, 0.96))
	tbsb.border_width_left = 0
	tbsb.border_width_right = 0
	tbsb.border_width_top = 0
	tbsb.content_margin_left = 12
	tbsb.content_margin_right = 12
	tbsb.content_margin_top = 6
	tbsb.content_margin_bottom = 6
	top_bar.add_theme_stylebox_override("panel", tbsb)
	_game_root.add_child(top_bar)
	top_bar.anchor_left = 0.0
	top_bar.anchor_right = 1.0
	top_bar.offset_top = 0.0
	top_bar.offset_bottom = 50.0

	var th := HBoxContainer.new()
	th.add_theme_constant_override("separation", 10)
	top_bar.add_child(th)

	_top_date_lbl = Label.new()
	_top_date_lbl.add_theme_font_size_override("font_size", 15)
	_top_date_lbl.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	th.add_child(_top_date_lbl)

	_top_fac_lbl = Label.new()
	_top_fac_lbl.add_theme_font_size_override("font_size", 14)
	_top_fac_lbl.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	th.add_child(_top_fac_lbl)

	var ap_lbl := Label.new()
	ap_lbl.text = "行动力"
	ap_lbl.add_theme_font_size_override("font_size", 12)
	ap_lbl.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
	th.add_child(ap_lbl)

	_top_ap_bar = ProgressBar.new()
	_top_ap_bar.custom_minimum_size = Vector2(96, 18)
	_top_ap_bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_top_ap_bar.add_theme_stylebox_override("background", InkTheme.make_progress_style(Color("#2a241c"), InkTheme.BRASS_BORDER, 3))
	_top_ap_bar.add_theme_stylebox_override("fill", InkTheme.make_progress_style(InkTheme.JADE, InkTheme.BRASS_LIGHT, 3))
	_top_ap_bar.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	th.add_child(_top_ap_bar)

	_top_res_lbl = Label.new()
	_top_res_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_top_res_lbl.add_theme_font_size_override("font_size", 13)
	_top_res_lbl.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	_top_res_lbl.clip_text = true
	th.add_child(_top_res_lbl)

	var add_top_btn := func(txt: String, fn: Callable, accent: bool = false):
		var b := Button.new()
		b.text = txt
		b.add_theme_font_size_override("font_size", 13)
		if accent:
			InkTheme.style_lacquer_accent_button(b)
		else:
			InkTheme.style_lacquer_button(b)
		b.pressed.connect(fn)
		th.add_child(b)

	add_top_btn.call("情报", _open_intel_ledger)
	add_top_btn.call("技巧", _open_tech_dialog)
	add_top_btn.call("外交", _open_diplomacy_dialog)
	add_top_btn.call("存档", _open_save_dialog)
	add_top_btn.call("宝鉴", func(): add_child(SaveLoadDialog.new("codex", data)))
	add_top_btn.call("秘籍", _open_editor_cheat)
	add_top_btn.call("指引", _open_help_guide)
	add_top_btn.call("菜单", _show_title_screen)
	add_top_btn.call("下一旬 ▶", _on_end_xun, true)

	# 3. 顶栏下方左侧快捷巡检与地图图层胶囊条
	var patrol_p := PanelContainer.new()
	var psb := InkTheme.make_lacquer_panel(6, 1, Color(0.11, 0.10, 0.09, 0.88))
	psb.content_margin_left = 8
	psb.content_margin_right = 8
	psb.content_margin_top = 4
	psb.content_margin_bottom = 4
	patrol_p.add_theme_stylebox_override("panel", psb)
	_game_root.add_child(patrol_p)
	patrol_p.offset_left = 12
	patrol_p.offset_top = 58

	var ph := HBoxContainer.new()
	ph.add_theme_constant_override("separation", 6)
	patrol_p.add_child(ph)

	_patrol_units_btn = Button.new()
	_patrol_units_btn.add_theme_font_size_override("font_size", 12)
	InkTheme.style_lacquer_button(_patrol_units_btn)
	_patrol_units_btn.pressed.connect(_cycle_idle_unit)
	ph.add_child(_patrol_units_btn)

	_patrol_cities_btn = Button.new()
	_patrol_cities_btn.add_theme_font_size_override("font_size", 12)
	InkTheme.style_lacquer_button(_patrol_cities_btn)
	_patrol_cities_btn.pressed.connect(_cycle_idle_city)
	ph.add_child(_patrol_cities_btn)

	var sep_l := Label.new()
	sep_l.text = " | 图层:"
	sep_l.add_theme_font_size_override("font_size", 12)
	sep_l.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
	ph.add_child(sep_l)

	_layer_btns.clear()
	for pair in [["standard","标准"], ["faction","势力"], ["troops","兵力"], ["order","治安"], ["corps","军团"]]:
		var lb := Button.new()
		lb.text = pair[1]
		lb.add_theme_font_size_override("font_size", 12)
		var mode_k: String = pair[0]
		lb.pressed.connect(func():
			_map_view.map_layer_mode = mode_k
			_refresh_layer_btns()
			_map_view.queue_redraw()
		)
		ph.add_child(lb)
		_layer_btns[mode_k] = lb
	_refresh_layer_btns()

	# 4. 左下角：RTK11 精炼暗漆目标情报卡（含武将肖像，无挤死滚动按钮！）
	_info_card_panel = PanelContainer.new()
	_info_card_panel.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(8, 2, Color(0.11, 0.10, 0.09, 0.93)))
	_game_root.add_child(_info_card_panel)
	_info_card_panel.anchor_top = 1.0
	_info_card_panel.anchor_bottom = 1.0
	_info_card_panel.offset_left = 12
	_info_card_panel.offset_right = 382
	_info_card_panel.offset_top = -170
	_info_card_panel.offset_bottom = -12

	var ih := HBoxContainer.new()
	ih.add_theme_constant_override("separation", 10)
	_info_card_panel.add_child(ih)

	_info_portrait = OfficerPortrait.new(Vector2(104, 134))
	ih.add_child(_info_portrait)

	_info_text_lbl = RichTextLabel.new()
	_info_text_lbl.bbcode_enabled = true
	_info_text_lbl.scroll_active = false
	_info_text_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_info_text_lbl.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_info_text_lbl.add_theme_font_size_override("normal_font_size", 13)
	_info_text_lbl.add_theme_color_override("default_color", InkTheme.IVORY_TEXT)
	ih.add_child(_info_text_lbl)

	# 5. 底部中央：选中部队快捷神策条（第二层作弊，仅选中部队且不在建造模式时显现）
	_cheat_bar_panel = PanelContainer.new()
	var cbsb := InkTheme.make_lacquer_panel(6, 1, Color(0.12, 0.10, 0.09, 0.90))
	cbsb.content_margin_left = 8
	cbsb.content_margin_right = 8
	cbsb.content_margin_top = 4
	cbsb.content_margin_bottom = 4
	_cheat_bar_panel.add_theme_stylebox_override("panel", cbsb)
	_cheat_bar_panel.anchor_left = 0.5
	_cheat_bar_panel.anchor_right = 0.5
	_cheat_bar_panel.anchor_top = 1.0
	_cheat_bar_panel.anchor_bottom = 1.0
	_cheat_bar_panel.offset_left = -220
	_cheat_bar_panel.offset_right = 220
	_cheat_bar_panel.offset_top = -48
	_cheat_bar_panel.offset_bottom = -12
	_cheat_bar_panel.visible = false
	_game_root.add_child(_cheat_bar_panel)
	var cb_h := HBoxContainer.new()
	cb_h.add_theme_constant_override("separation", 5)
	_cheat_bar_panel.add_child(cb_h)
	var qc_lbl := Label.new()
	qc_lbl.text = "神策:"
	qc_lbl.add_theme_font_size_override("font_size", 12)
	qc_lbl.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	cb_h.add_child(qc_lbl)
	for pair in [["spirit","满气"], ["troops","+5k兵"], ["food","补粮"], ["calm","解控"], ["stun","眩晕"], ["crush","破敌"]]:
		var qb := Button.new()
		qb.text = pair[1]
		qb.add_theme_font_size_override("font_size", 11)
		InkTheme.style_lacquer_button(qb)
		var md: String = pair[0]
		qb.pressed.connect(func():
			var msg := CheatEditorEngine.buff_unit(_selected_uid, md, state)
			SoundEngine.play("seal")
			_toast(msg)
			_refresh_all()
		)
		cb_h.add_child(qb)

	# 6. 底部中央：大地图活地块建造条（精确嵌入左下情报卡与右下小地图之间）
	_build_bar = OnMapBuildBar.new()
	_build_bar.anchor_left = 0.0
	_build_bar.anchor_right = 1.0
	_build_bar.anchor_top = 1.0
	_build_bar.anchor_bottom = 1.0
	_build_bar.offset_left = 394
	_build_bar.offset_right = -278
	_build_bar.offset_top = -132
	_build_bar.offset_bottom = -12
	_build_bar.building_picked.connect(func(kind: String):
		_map_view.build_mode_kind = kind
		_map_view.queue_redraw()
	)
	_build_bar.closed.connect(_exit_build_mode)
	_game_root.add_child(_build_bar)

	# 7. 右下角：可点击日志卷轴 + 暗漆鎏金小地图
	var right_v := VBoxContainer.new()
	right_v.anchor_left = 1.0
	right_v.anchor_right = 1.0
	right_v.anchor_top = 1.0
	right_v.anchor_bottom = 1.0
	right_v.offset_left = -266
	right_v.offset_right = -12
	right_v.offset_top = -316
	right_v.offset_bottom = -12
	right_v.add_theme_constant_override("separation", 6)
	_game_root.add_child(right_v)

	var log_p := PanelContainer.new()
	log_p.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var lsb := InkTheme.make_lacquer_panel(6, 1, Color(0.11, 0.10, 0.09, 0.90))
	lsb.content_margin_left = 6
	lsb.content_margin_right = 6
	lsb.content_margin_top = 5
	lsb.content_margin_bottom = 5
	log_p.add_theme_stylebox_override("panel", lsb)
	right_v.add_child(log_p)
	var log_scroll := ScrollContainer.new()
	log_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	log_p.add_child(log_scroll)
	_log_box = VBoxContainer.new()
	_log_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_log_box.add_theme_constant_override("separation", 2)
	log_scroll.add_child(_log_box)

	var mm_p := PanelContainer.new()
	var mmsb := InkTheme.make_lacquer_panel(5, 2, Color(0.10, 0.09, 0.08, 0.96))
	mmsb.content_margin_left = 3
	mmsb.content_margin_right = 3
	mmsb.content_margin_top = 3
	mmsb.content_margin_bottom = 3
	mm_p.add_theme_stylebox_override("panel", mmsb)
	right_v.add_child(mm_p)
	_minimap = MinimapView.new()
	_minimap.map_view = _map_view
	_minimap.jumped_to_hex.connect(func(q: int, r: int): _map_view.center_on_hex(q, r))
	mm_p.add_child(_minimap)

	# 8. 悬浮层级指令菜单 & 实时战斗预测浮卡
	_cmd_menu = HexCommandMenu.new()
	_cmd_menu.visible = false
	_cmd_menu.command_selected.connect(_on_floating_command)
	_game_root.add_child(_cmd_menu)
	_fill_full(_cmd_menu)

	_forecast_card = CombatForecastCard.new()
	_game_root.add_child(_forecast_card)

	# 9. 顶部居中提示横幅
	_toast_lbl = Label.new()
	_toast_lbl.anchor_left = 0.5
	_toast_lbl.anchor_right = 0.5
	_toast_lbl.offset_left = -280
	_toast_lbl.offset_right = 280
	_toast_lbl.offset_top = 98
	_toast_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast_lbl.add_theme_font_size_override("font_size", 15)
	_toast_lbl.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	_toast_lbl.add_theme_stylebox_override("normal", InkTheme.make_lacquer_panel(6, 1, Color(0.56, 0.16, 0.13, 0.95)))
	_toast_lbl.visible = false
	_game_root.add_child(_toast_lbl)

	# 10. 旬末军情快报条 & 暴击/特技刀锋横幅切入层
	_turn_summary_bar = TurnSummaryBar.new()
	_turn_summary_bar.jump_to_hex.connect(func(q: int, r: int):
		if _map_view != null:
			_map_view.center_on_hex(q, r, 1.05)
			_select_hex(q, r, false)
	)
	_game_root.add_child(_turn_summary_bar)

	_cutin_overlay = TacticCutInOverlay.new()
	_game_root.add_child(_cutin_overlay)

	_refresh_all()

func _refresh_layer_btns() -> void:
	for k in _layer_btns.keys():
		var b: Button = _layer_btns[k]
		if str(k) == _map_view.map_layer_mode:
			InkTheme.style_lacquer_accent_button(b)
		else:
			InkTheme.style_lacquer_button(b)

func _refresh_all() -> void:
	if _map_view == null or state.is_empty():
		return
	_map_view.state = state
	_map_view.queue_redraw()
	if _minimap != null:
		_minimap.queue_redraw()

	var pf := str(state["player_faction"])
	var fac: Dictionary = state["factions"][pf]
	var season_name := GameStateBuilder.SEASON_NAMES[GameStateBuilder.get_season(int(state["month"]))]
	var wind_name := HexMath.DIR_NAMES[clampi(int(state["wind_dir"]), 0, 5)]
	var rank_name := str(GameStateBuilder.get_rank_info(str(fac["imperial_rank"]))["name"])
	_top_date_lbl.text = "%s · %s · 风:%s" % [GameStateBuilder.format_date(state), season_name, wind_name]
	_top_fac_lbl.text = "%s(%s)" % [str(fac["name"]), rank_name]
	_top_ap_bar.max_value = maxf(1.0, float(fac["max_ap"]))
	_top_ap_bar.value = float(fac["ap"])
	var city_cnt := 0
	var tot_gold := 0
	var tot_food := 0
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if str(s["owner"]) == pf:
			if str(s["kind"]) == "city": city_cnt += 1
			tot_gold += int(s["gold"])
			tot_food += int(s["food"])
	var mode_tag := "限%d旬" % int(state["challenge_limit_xuns"]) if str(state["mode"]) == "challenge" else "%d城" % city_cnt
	_top_res_lbl.text = "  %s  技巧P:%d  金:%d  粮:%d" % [mode_tag, int(fac["tp"]), tot_gold, tot_food]

	# Patrol button counts
	var idle_u: int = _get_idle_player_units().size()
	var idle_c: int = _get_player_cities().size()
	_patrol_units_btn.text = "待命部队 (%d) [Tab]" % idle_u
	_patrol_cities_btn.text = "执掌都市 (%d) [M]" % idle_c

	# Clickable recent logs
	for c in _log_box.get_children():
		c.queue_free()
	var logs: Array = state.get("logs", [])
	for i in range(mini(logs.size(), 6)):
		var txt := str(logs[i]["text"])
		var lb := Button.new()
		lb.text = txt
		lb.alignment = HORIZONTAL_ALIGNMENT_LEFT
		lb.clip_text = false
		lb.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		lb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		lb.add_theme_font_size_override("font_size", 11)
		lb.flat = true
		lb.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
		lb.add_theme_color_override("font_hover_color", InkTheme.BRASS_LIGHT)
		lb.pressed.connect(func(): _jump_to_log_target(txt))
		_log_box.add_child(lb)

	_refresh_info_card()
	if _cheat_bar_panel != null:
		_cheat_bar_panel.visible = (_selected_uid != "" and state["units"].has(_selected_uid) and _map_view.build_mode_sid == "")

	# Achievements
	var pending_ach: Variant = state.get("pending_achievements", [])
	if pending_ach is Array and (pending_ach as Array).size() > 0:
		var newly_unlocked: Array[String] = []
		for ach_v in (pending_ach as Array):
			var aid := str(ach_v)
			if SaveManager.unlock_achievement(aid):
				var ainfo: Dictionary = data.get("achievements_by_id", {}).get(aid, {})
				newly_unlocked.append(str(ainfo.get("title", aid)))
		(pending_ach as Array).clear()
		if newly_unlocked.size() > 0:
			_toast("★ 解锁功勋：%s" % "、".join(newly_unlocked))
			SoundEngine.play("victory")

	var outcome := str(state.get("outcome", ""))
	if outcome != "":
		if not _hof_recorded:
			_hof_recorded = true
			if outcome == "victory":
				var pf_name := str(state["factions"].get(pf, {}).get("name", pf))
				SaveManager.record_hall_of_fame({
					"scenario_name": str(state.get("scenario_name", "")),
					"faction_name": pf_name,
					"player_faction": pf,
					"year": int(state.get("year", 184)),
					"turns": int(state.get("turn", 1)),
					"date": Time.get_datetime_string_from_system(false, true),
					"outcome": "一统天下" if str(state.get("mode", "campaign")) == "campaign" else "决战称霸通关",
					"cheat_used": bool(state.get("cheat_used", false)),
				})
		_toast(str(state.get("outcome_reason", "胜负已分！")))
		SoundEngine.play("victory")
		if not _ending_shown and not _is_capture_mode:
			_ending_shown = true
			var end_dlg := EndingDialog.new(state, data)
			end_dlg.return_to_title.connect(_show_title_screen)
			add_child(end_dlg)

func _refresh_info_card() -> void:
	if _selected_uid != "" and state["units"].has(_selected_uid):
		var u: Dictionary = state["units"][_selected_uid]
		var oid := str(u.get("officer_id", ""))
		var off: Dictionary = state["officers"].get(oid, {})
		var fcol := Color(str(state["factions"].get(str(u["faction"]), {}).get("color", "#5a8da8")))
		var main_sk := DataRegistry.get_skill_name(str(off.get("skill_id", ""))) if oid != "" else ""
		_info_portrait.visible = true
		_info_portrait.set_officer(off, fcol, main_sk if main_sk != "无" else "")
		var apt := CombatEngine.get_branch_aptitude(u, state)
		var sks := SkillHooks.get_unit_skill_ids(u, state)
		var sk_names: Array[String] = []
		for sk in sks:
			sk_names.append(DataRegistry.get_skill_name(sk))
		var food_xuns := int(floor(float(u["food"]) / maxf(50.0, float(u["troops"]) * 0.08)))
		var wp_note := " [赴:%d,%d]" % [int(u["waypoint"]["q"]), int(u["waypoint"]["r"])] if u.has("waypoint") else ""
		_info_text_lbl.text = "[color=#e5c878]%s (%s)[/color]%s\n兵种：%s [color=#f0c954]%s[/color]  气力：%d\n兵力：%d / %d\n兵粮：%d（约 %d 旬）\n特技：%s\n资金：%d  状态：%s" % [
			str(off.get("name", "输送队")), str(state["factions"].get(str(u["faction"]), {}).get("name", "")), wp_note,
			str(CombatEngine.BRANCH_NAMES.get(str(u["branch"]), str(u["branch"]))), apt, int(u["spirit"]),
			int(u["troops"]), int(u["max_troops"]),
			int(u["food"]), food_xuns,
			"、".join(sk_names) if sk_names.size() > 0 else "无",
			int(u["gold"]),
			("[color=#ff7a66]异常:" + str(u["status"]) + "[/color]") if str(u.get("status", "")) != "" else ("已行动" if bool(u.get("acted", false)) else "[color=#7ec868]待命[/color]")
		]
		return

	if _selected_sid != "" and state["settlements"].has(_selected_sid):
		var s: Dictionary = state["settlements"][_selected_sid]
		var owner := str(s["owner"])
		var fcol := Color(str(state["factions"][owner]["color"])) if owner != "" and state["factions"].has(owner) else Color("#7d7567")
		var fname := str(state["factions"][owner]["name"]) if owner != "" and state["factions"].has(owner) else "无主"
		var rep_off: Dictionary = {}
		var garrison_names: Array[String] = []
		for oid in state["officers"].keys():
			var o: Dictionary = state["officers"][oid]
			if str(o.get("location_id", "")) == _selected_sid and str(o.get("faction", "")) == owner and str(o.get("in_unit_id", "")) == "" and bool(o.get("alive", true)):
				if rep_off.is_empty():
					rep_off = o
				if garrison_names.size() < 4:
					garrison_names.append(str(o["name"]))
		_info_portrait.visible = true
		_info_portrait.set_officer(rep_off, fcol, "太守" if not rep_off.is_empty() else "")
		var kind_n := "都市" if str(s["kind"]) == "city" else ("雄关" if str(s["kind"]) == "pass" else "港口")
		_info_text_lbl.text = "[color=#e5c878]【%s】%s[/color] · %s (第%d军团)\n势力：%s  |  治安：%d\n兵力：%d  耐久：%d/%d\n金：%d  粮：%d  气力：%d\n驻将：%s" % [
			kind_n, str(s["name"]), str(s["region"]), int(s.get("corps_id", 1)),
			fname, int(s["public_order"]),
			int(s["troops"]), int(s["durability"]), int(s["max_durability"]),
			int(s["gold"]), int(s["food"]), int(s["spirit"]),
			"、".join(garrison_names) if garrison_names.size() > 0 else "无空闲将领"
		]
		return

	_info_portrait.visible = false
	_info_text_lbl.text = "[color=#e5c878]指挥指引[/color]\n• 左键点都市/部队：呼出层级指令菜单\n• 左键点城周地块：直接开启活地图建造与吸收合并\n• Tab 循环待命部队  |  右键逐级取消/撤销移动\n• F1 指引  |  F5/F9 快存快读  |  F2 神策编辑器  |  Ctrl+K 检索"

func _on_hex_hovered(q: int, r: int) -> void:
	if _pending_mode.begins_with("attack:") and _selected_uid != "" and state["units"].has(_selected_uid):
		var tid := _pending_mode.substr(7)
		var hk := HexMath.key(q, r)
		if _map_view.attack_hexes.has(hk):
			var fc := CombatEngine.preview_attack(_selected_uid, q, r, tid, state, data)
			_forecast_card.show_forecast(fc, _last_mouse_screen, size)
		else:
			_forecast_card.visible = false
	else:
		_forecast_card.visible = false

	if _selected_sid == "" and _selected_uid == "" and _info_text_lbl != null:
		var t := MapGenerator.get_terrain(state["terrain"], q, r)
		var ti: Dictionary = MapGenerator.TERRAIN_INFO.get(t, {})
		_info_text_lbl.text = "[color=#e5c878]地形情报 (%d,%d)[/color]\n地形：%s\n防御修正：%+d%%  |  移动消耗：%d" % [
			q, r, str(ti.get("name", t)), int(round(float(ti.get("def_bonus", 0.0)) * 100.0)), int(ti.get("move_cost", 2))
		]

func _on_hex_clicked(q: int, r: int, button: int) -> void:
	if button == MOUSE_BUTTON_RIGHT:
		_handle_cancel_step()
		return

	# Live on-map building / absorb-merge mode!
	if _map_view.build_mode_sid != "" and _map_view.build_mode_kind != "":
		var pk := HexMath.key(q, r)
		if state["plots"].has(pk) and str(state["plots"][pk]["settlement_id"]) == _map_view.build_mode_sid:
			var kind := _map_view.build_mode_kind
			var cands := DomesticEngine.get_merge_candidates(pk, kind, state)
			GameStateBuilder.push_undo(state)
			var r_build := DomesticEngine.build_or_merge(pk, kind, cands, state, data, false)
			SoundEngine.play("build" if bool(r_build["ok"]) else "click")
			if bool(r_build["ok"]):
				_map_view.spawn_vfx("capture" if cands.size() > 0 else "slash", Vector2i(q, r), Vector2i(q, r), ("合并Lv.%d!" % int(r_build.get("target_level", 2))) if cands.size() > 0 else "兴建!")
			_toast(str(r_build["msg"]))
			_refresh_all()
			return
		_exit_build_mode()
		return

	# Executing an active aiming mode (attack / strat / facility / waypoint)
	if _pending_mode != "" and _selected_uid != "" and state["units"].has(_selected_uid):
		_execute_pending_action(q, r)
		return

	# Direct move if clicking a blue reachable hex while an unmoved player unit is selected!
	if _selected_uid != "" and state["units"].has(_selected_uid):
		var u: Dictionary = state["units"][_selected_uid]
		var hk := HexMath.key(q, r)
		if str(u["faction"]) == str(state["player_faction"]) and not bool(u["moved"]) and not bool(u["acted"]) and _map_view.reachable_hexes.has(hk) and Vector2i(q, r) != Vector2i(int(u["q"]), int(u["r"])):
			_do_unit_move_with_post_menu(q, r)
			return

	_select_hex(q, r, true)

func _select_hex(q: int, r: int, open_menu: bool = false) -> void:
	_clear_pending_mode()
	_cmd_menu.hide_menu()
	_forecast_card.visible = false
	_map_view.selected_hex = Vector2i(q, r)
	_selected_uid = CombatEngine._find_unit_at(q, r, state)
	_selected_sid = CombatEngine._find_settlement_at(q, r, state)

	# Clicking directly on an owned city plot tile enters live on-map build mode!
	if _selected_sid == "" and _selected_uid == "":
		var pk := HexMath.key(q, r)
		if state["plots"].has(pk):
			var psid := str(state["plots"][pk]["settlement_id"])
			if str(state["settlements"][psid]["owner"]) == str(state["player_faction"]):
				_selected_sid = psid
				_enter_build_mode(psid, "market")
				_refresh_all()
				return

	SoundEngine.play("click")
	_refresh_all()

	var screen_pt := _map_view.world_to_screen(HexMath.hex_to_world(q, r, InkMapView.HEX_SIZE))
	if _selected_uid != "" and state["units"].has(_selected_uid):
		var u: Dictionary = state["units"][_selected_uid]
		if str(u["faction"]) == str(state["player_faction"]) and not bool(u["acted"]):
			if not bool(u["moved"]):
				var reach := Pathfinder.compute_reachable(u, state, data)
				_map_view.reachable_hexes = reach["costs"]
				_map_view.queue_redraw()
			if open_menu:
				_open_unit_command_menu(screen_pt, false)
	elif _selected_sid != "" and state["settlements"].has(_selected_sid):
		var s: Dictionary = state["settlements"][_selected_sid]
		if str(s["owner"]) == str(state["player_faction"]) and open_menu:
			_open_settlement_command_menu(screen_pt, s)

func _open_settlement_command_menu(screen_pt: Vector2, s: Dictionary) -> void:
	var is_city: bool = (str(s["kind"]) == "city")
	var items: Array = []
	if is_city:
		items.append({"label": "都市", "children": [
			{"id": "city_onmap_build", "label": "地图建造 / 吸收合并", "accent": true},
			{"id": "city_domestic_plots", "label": "内政总览 (4标签页)"},
			{"id": "city_trade_buy", "label": "购粮 (200金)"},
			{"id": "city_trade_sell", "label": "售粮 (1000粮)"},
		]})
		items.append({"label": "军事", "children": [
			{"id": "city_march", "label": "出征编成 (1主2副)", "accent": true},
			{"id": "city_recruit", "label": "征兵 (300金/20AP)"},
			{"id": "city_train", "label": "训练 (10AP)"},
			{"id": "city_patrol", "label": "巡查安民 (100金)"},
			{"id": "city_equip", "label": "兵装器械生产"},
			{"id": "city_transport", "label": "派出输送队"},
		]})
		items.append({"label": "人事", "children": [
			{"id": "city_search", "label": "搜索贤才 (20AP)"},
			{"id": "city_employ", "label": "登庸贤才 (20AP)"},
			{"id": "city_personnel", "label": "赏赐 / 调将 / 名宝"},
		]})
		items.append({"label": "计略", "children": [
			{"id": "city_plot_rumor", "label": "流言 (200金)"},
			{"id": "city_plot_drive", "label": "驱虎吞狼 (400金)"},
			{"id": "city_plot_two", "label": "二虎竞食 (400金)"},
		]})
	else:
		items.append({"id": "city_march", "label": "出征编成 (1主2副)", "accent": true})
	items.append({"label": "君主 / 外交", "children": [
		{"id": "global_tech", "label": "技巧 / PK能力研究"},
		{"id": "global_diplomacy", "label": "外交 / 俘虏 / 军团"},
	]})
	_cmd_menu.show_menu(screen_pt, "【%s】指令" % str(s["name"]), items)

func _open_unit_command_menu(screen_pt: Vector2, is_post_move: bool) -> void:
	if not state["units"].has(_selected_uid):
		return
	var u: Dictionary = state["units"][_selected_uid]
	var oid := str(u.get("officer_id", ""))
	var oname := str(state["officers"].get(oid, {}).get("name", "输送队"))
	var tac_children: Array = []
	for tac in CombatEngine.get_available_tactics(u, state):
		var td: Dictionary = tac["data"]
		tac_children.append({
			"id": "u_tactic:" + str(tac["id"]),
			"label": "%s (气%d)" % [str(td["name"]), int(td["spirit"])],
			"disabled": int(u["spirit"]) < int(td["spirit"]),
		})
	var strat_children: Array = []
	for st_id in ["fire", "stun", "misinfo", "calm", "ambush", "discord", "lightning"]:
		var sd: Dictionary = StratagemFireEngine.STRATAGEMS[st_id]
		strat_children.append({
			"id": "u_strat:" + st_id,
			"label": "%s (气%d)" % [str(sd["name"]), int(sd["spirit"])],
			"disabled": int(u["spirit"]) < int(sd["spirit"]),
		})
	var fac_children: Array = []
	for fk in ["arrow_tower", "drum_band", "camp", "fire_orb", "fire_seed", "inferno_orb", "earthwork", "stone_maze"]:
		var fd: Dictionary = FacilityEngine.FACILITIES[fk]
		fac_children.append({
			"id": "u_fac:" + fk,
			"label": "%s (%d金)" % [str(fd["name"]), int(fd["cost"])],
			"disabled": int(u["gold"]) < int(fd["cost"]),
		})

	var uq: int = int(u["q"])
	var ur: int = int(u["r"])
	var u_fac: String = str(u["faction"])
	var u_acted: bool = bool(u.get("acted", false))

	var adj_friendly_sid: String = ""
	var adj_friendly_name: String = ""
	for sid_v in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid_v]
		if str(s.get("owner", "")) == u_fac and HexMath.distance(uq, ur, int(s["q"]), int(s["r"])) <= 1:
			adj_friendly_sid = str(sid_v)
			adj_friendly_name = str(s.get("name", adj_friendly_sid))
			break

	var adj_fac_pos: Vector2i = Vector2i(-1, -1)
	var adj_fac_name: String = ""
	for fk_v in state.get("facilities", {}).keys():
		var fobj: Dictionary = state["facilities"][fk_v]
		if str(fobj.get("owner", "")) != u_fac:
			var fq: int = int(fobj.get("q", -1))
			var fr: int = int(fobj.get("r", -1))
			if HexMath.distance(uq, ur, fq, fr) <= 1:
				adj_fac_pos = Vector2i(fq, fr)
				var fkind: String = str(fobj.get("kind", ""))
				var fdef: Dictionary = FacilityEngine.FACILITIES.get(fkind, {})
				adj_fac_name = str(fdef.get("name", "设施"))
				break

	var items: Array = [{"id": "u_attack", "label": "普通攻击", "accent": true}]
	if tac_children.size() > 0:
		items.append({"label": "战法", "children": tac_children})
	items.append({"label": "计略", "children": strat_children})
	items.append({"label": "修筑", "children": fac_children})
	items.append({"id": "u_duel", "label": "阵前单挑"})
	if adj_friendly_sid != "":
		if not u_acted:
			items.append({"id": "u_resupply:" + adj_friendly_sid, "label": "前线补给 (" + adj_friendly_name + ")"})
		items.append({"id": "u_enter:" + adj_friendly_sid, "label": "入城休整 (" + adj_friendly_name + ")"})
	if adj_fac_pos.x >= 0 and not u_acted:
		items.append({"id": "u_destroy_fac:%d,%d" % [adj_fac_pos.x, adj_fac_pos.y], "label": "拆毁设施 (" + adj_fac_name + ")"})
	if not is_post_move:
		items.append({"id": "u_waypoint", "label": "远途自动行军"})
	if is_post_move and _pre_move_uid == _selected_uid:
		items.append({"id": "u_undo_move", "label": "撤销移动 (右键)"})
	items.append({"id": "u_wait", "label": "原地待机"})
	_cmd_menu.show_menu(screen_pt, "【%s】%s" % [oname, "移后指令" if is_post_move else "行动指令"], items)

func _on_floating_command(cmd_id: String) -> void:
	if cmd_id == "city_onmap_build":
		_enter_build_mode(_selected_sid, "market")
	elif cmd_id in ["city_domestic_plots", "city_equip", "city_transport", "city_personnel"]:
		var tab_idx := 0 if cmd_id == "city_domestic_plots" else (1 if cmd_id == "city_equip" else (2 if cmd_id == "city_transport" else 3))
		var d := DomesticDialog.new(_selected_sid, state, data)
		d._current_tab = tab_idx
		d._build()
		d.state_changed.connect(_refresh_all)
		d.open_onmap_build.connect(func(s_id: String): _enter_build_mode(s_id, "market"))
		add_child(d)
	elif cmd_id == "city_march":
		_open_march_dialog(_selected_sid)
	elif cmd_id == "city_recruit":
		var r := DomesticEngine.recruit(_selected_sid, state, data)
		_toast(str(r["msg"]))
		_refresh_all()
	elif cmd_id == "city_train":
		var r := DomesticEngine.train(_selected_sid, state, data)
		_toast(str(r["msg"]))
		_refresh_all()
	elif cmd_id == "city_patrol":
		var r := DomesticEngine.patrol(_selected_sid, state, data)
		_toast(str(r["msg"]))
		_refresh_all()
	elif cmd_id == "city_search":
		var r := DomesticEngine.search_city(_selected_sid, state, data)
		_toast(str(r["msg"]))
		_refresh_all()
	elif cmd_id == "city_employ":
		var d := EmployDialog.new(_selected_sid, state, data)
		d.state_changed.connect(_refresh_all)
		add_child(d)
	elif cmd_id == "city_plot_rumor":
		var d := CityPlotDialog.new(_selected_sid, state, data, "rumor")
		d.state_changed.connect(_refresh_all)
		add_child(d)
	elif cmd_id == "city_plot_drive":
		var d := CityPlotDialog.new(_selected_sid, state, data, "drive_tiger")
		d.state_changed.connect(_refresh_all)
		add_child(d)
	elif cmd_id == "city_plot_two":
		var d := CityPlotDialog.new(_selected_sid, state, data, "two_tigers")
		d.state_changed.connect(_refresh_all)
		add_child(d)
	elif cmd_id == "city_trade_buy":
		var r := DomesticEngine.trade_food(_selected_sid, true, 200, state)
		_toast(str(r["msg"]))
		_refresh_all()
	elif cmd_id == "city_trade_sell":
		var r := DomesticEngine.trade_food(_selected_sid, false, 1000, state)
		_toast(str(r["msg"]))
		_refresh_all()
	elif cmd_id == "global_tech":
		_open_tech_dialog()
	elif cmd_id == "global_diplomacy":
		_open_diplomacy_dialog()
	elif cmd_id == "u_attack":
		_enter_attack_mode("")
	elif cmd_id.begins_with("u_tactic:"):
		_enter_attack_mode(cmd_id.substr(9))
	elif cmd_id.begins_with("u_strat:"):
		_enter_strat_mode(cmd_id.substr(8))
	elif cmd_id.begins_with("u_fac:"):
		_enter_facility_mode(cmd_id.substr(6))
	elif cmd_id == "u_duel":
		_try_start_duel()
	elif cmd_id.begins_with("u_resupply:"):
		var target_sid: String = cmd_id.substr(11)
		GameStateBuilder.push_undo(state)
		var res_sup: Dictionary = CombatEngine.resupply_unit(_selected_uid, target_sid, state)
		if bool(res_sup.get("ok", false)):
			SoundEngine.play("seal")
			if state["units"].has(_selected_uid):
				var su: Dictionary = state["units"][_selected_uid]
				var fa: int = int(res_sup.get("food_added", 0))
				var sa: int = int(res_sup.get("spirit_added", 0))
				_map_view.add_floater(int(su["q"]), int(su["r"]), "补粮+%d 气+%d" % [fa, sa], InkTheme.JADE)
			_clear_pre_move()
			_clear_pending_mode()
		else:
			SoundEngine.play("click")
		_toast(str(res_sup.get("msg", "")))
		_refresh_all()
	elif cmd_id.begins_with("u_enter:"):
		var target_sid: String = cmd_id.substr(8)
		GameStateBuilder.push_undo(state)
		var res_ent: Dictionary = CombatEngine.enter_city(_selected_uid, target_sid, state)
		if bool(res_ent.get("ok", false)):
			SoundEngine.play("build")
			if state["settlements"].has(target_sid):
				var es: Dictionary = state["settlements"][target_sid]
				_map_view.add_floater(int(es["q"]), int(es["r"]), "入城休整", InkTheme.BRASS_LIGHT)
			_selected_uid = ""
			_selected_sid = target_sid
			_clear_pre_move()
			_clear_pending_mode()
		else:
			SoundEngine.play("click")
		_toast(str(res_ent.get("msg", "")))
		_refresh_all()
	elif cmd_id.begins_with("u_destroy_fac:"):
		var coord_parts: PackedStringArray = cmd_id.substr(14).split(",")
		if coord_parts.size() >= 2:
			var fq: int = int(coord_parts[0])
			var fr: int = int(coord_parts[1])
			var from_pos: Vector2i = Vector2i(fq, fr)
			if state["units"].has(_selected_uid):
				var du: Dictionary = state["units"][_selected_uid]
				from_pos = Vector2i(int(du["q"]), int(du["r"]))
			GameStateBuilder.push_undo(state)
			var res_df: Dictionary = CombatEngine.destroy_facility(_selected_uid, fq, fr, state, data)
			if bool(res_df.get("ok", false)):
				var destroyed: bool = bool(res_df.get("destroyed", false))
				SoundEngine.play("fire" if destroyed else "hit")
				var dmg_f: int = int(res_df.get("dmg", 0))
				_map_view.spawn_vfx("slash", from_pos, Vector2i(fq, fr), "拆毁!" if destroyed else ("-%d" % dmg_f))
				_clear_pre_move()
				_clear_pending_mode()
			else:
				SoundEngine.play("click")
			_toast(str(res_df.get("msg", "")))
			_refresh_all()
	elif cmd_id == "u_waypoint":
		_pending_mode = "waypoint"
		_map_view.reachable_hexes = {}
		_map_view.attack_hexes = {}
		_toast("请点击任意远方目标格设定多旬自动行军（右键取消）。")
	elif cmd_id == "u_undo_move":
		_undo_pending_move()
	elif cmd_id == "u_wait":
		if state["units"].has(_selected_uid):
			state["units"][_selected_uid]["acted"] = true
			state["units"][_selected_uid]["moved"] = true
		_clear_pre_move()
		_clear_pending_mode()
		_refresh_all()

func _do_unit_move_with_post_menu(q: int, r: int) -> void:
	var u: Dictionary = state["units"][_selected_uid]
	_pre_move_snapshot = GameStateBuilder.serialize_for_save(state)
	_pre_move_uid = _selected_uid
	var from_hex := Vector2i(int(u["q"]), int(u["r"]))
	var reach := Pathfinder.compute_reachable(u, state, data)
	var path := _reconstruct_path(reach.get("parents", {}), from_hex.x, from_hex.y, q, r)
	var res := CombatEngine.move_unit(_selected_uid, q, r, state, data)
	_map_view.reachable_hexes = {}
	_toast(str(res["msg"]))
	if bool(res["ok"]):
		_map_view.selected_hex = Vector2i(q, r)
		if not bool(res.get("delivered", false)) and state["units"].has(_selected_uid):
			if path.size() >= 2:
				_map_view.animate_unit_move(_selected_uid, path)
			_refresh_all()
			var sp := _map_view.world_to_screen(HexMath.hex_to_world(q, r, InkMapView.HEX_SIZE))
			_open_unit_command_menu(sp, true)
		else:
			_clear_pre_move()
			_refresh_all()
	else:
		_clear_pre_move()

func _undo_pending_move() -> void:
	if _pre_move_snapshot.is_empty():
		return
	var uid := _pre_move_uid
	state = GameStateBuilder.restore_from_save(_pre_move_snapshot)
	_clear_pre_move()
	_cmd_menu.hide_menu()
	if state["units"].has(uid):
		var u: Dictionary = state["units"][uid]
		_select_hex(int(u["q"]), int(u["r"]), true)
	_toast("已撤销移动，退回原格。")

func _clear_pre_move() -> void:
	_pre_move_snapshot = {}
	_pre_move_uid = ""

func _handle_cancel_step() -> void:
	if _close_top_dialog():
		return
	if _map_view.build_mode_sid != "":
		_exit_build_mode()
		return
	if _pending_mode != "":
		_clear_pending_mode()
		_forecast_card.visible = false
		_toast("已取消当前瞄准。")
		return
	if not _pre_move_snapshot.is_empty():
		_undo_pending_move()
		return
	_cmd_menu.hide_menu()
	_map_view.reachable_hexes = {}
	_map_view.attack_hexes = {}
	_selected_uid = ""
	_selected_sid = ""
	_map_view.selected_hex = Vector2i(-1, -1)
	_refresh_all()

func _enter_build_mode(sid: String, default_kind: String = "market") -> void:
	if not state["settlements"].has(sid):
		return
	_cmd_menu.hide_menu()
	_clear_pending_mode()
	_map_view.build_mode_sid = sid
	_map_view.build_mode_kind = default_kind
	_build_bar.open_for_city(str(state["settlements"][sid]["name"]), default_kind)
	if _cheat_bar_panel != null:
		_cheat_bar_panel.visible = false
	_map_view.queue_redraw()

func _exit_build_mode() -> void:
	_map_view.build_mode_sid = ""
	_map_view.build_mode_kind = ""
	_build_bar.visible = false
	_map_view.queue_redraw()
	_refresh_all()

func _enter_attack_mode(tactic_id: String) -> void:
	var u: Dictionary = state["units"][_selected_uid]
	_pending_mode = "attack:" + tactic_id
	var rng := 2 if str(u["branch"]) in ["bow", "siege"] else 1
	if tactic_id != "":
		rng = int(CombatEngine.TACTICS[tactic_id]["range"])
	_map_view.attack_hexes = {}
	_map_view.reachable_hexes = {}
	for h in HexMath.hexes_in_range(int(u["q"]), int(u["r"]), rng, false):
		_map_view.attack_hexes[HexMath.key(h.x, h.y)] = true
	_map_view.queue_redraw()
	_toast("悬停查看伤害预测，左键点击朱红格发动攻击（右键取消）。")

func _enter_strat_mode(strat_id: String) -> void:
	var u: Dictionary = state["units"][_selected_uid]
	_pending_mode = "strat:" + strat_id
	var rng := int(StratagemFireEngine.STRATAGEMS[strat_id]["range"])
	_map_view.attack_hexes = {}
	_map_view.reachable_hexes = {}
	for h in HexMath.hexes_in_range(int(u["q"]), int(u["r"]), rng, false):
		_map_view.attack_hexes[HexMath.key(h.x, h.y)] = true
	_map_view.queue_redraw()
	_toast("请点击目标格施展计略【%s】！" % str(StratagemFireEngine.STRATAGEMS[strat_id]["name"]))

func _enter_facility_mode(fac_kind: String) -> void:
	var u: Dictionary = state["units"][_selected_uid]
	_pending_mode = "facility:" + fac_kind
	_map_view.reachable_hexes = {}
	_map_view.attack_hexes = {}
	for nb in HexMath.neighbors(int(u["q"]), int(u["r"])):
		_map_view.reachable_hexes[HexMath.key(nb.x, nb.y)] = true
	_map_view.queue_redraw()
	_toast("请选择相邻空地修筑【%s】！" % str(FacilityEngine.FACILITIES[fac_kind]["name"]))

func _reconstruct_path(parents: Dictionary, start_q: int, start_r: int, end_q: int, end_r: int) -> Array[Vector2i]:
	var path: Array[Vector2i] = []
	var start_k := HexMath.key(start_q, start_r)
	var cur_k := HexMath.key(end_q, end_r)
	var guard := 0
	while cur_k != "" and guard < 64:
		path.append(HexMath.parse_key(cur_k))
		if cur_k == start_k:
			break
		cur_k = str(parents.get(cur_k, ""))
		guard += 1
	path.reverse()
	if path.is_empty() or path[0] != Vector2i(start_q, start_r):
		return [Vector2i(start_q, start_r), Vector2i(end_q, end_r)]
	return path

func _execute_pending_action(q: int, r: int) -> void:
	_forecast_card.visible = false
	var u_before: Dictionary = state["units"].get(_selected_uid, {})
	var from_hex := Vector2i(int(u_before.get("q", q)), int(u_before.get("r", r)))
	var to_hex := Vector2i(q, r)
	var u_branch := str(u_before.get("branch", ""))

	if _pending_mode == "waypoint":
		var wr := CombatEngine.set_waypoint(_selected_uid, q, r, state)
		_toast(str(wr["msg"]))
		_clear_pending_mode()
		_refresh_all()
		return

	GameStateBuilder.push_undo(state)
	if _pending_mode.begins_with("attack:"):
		var tid := _pending_mode.substr(7)
		var res := CombatEngine.execute_attack(_selected_uid, q, r, tid, state, data)
		if bool(res.get("ok", false)):
			_clear_pre_move()
		if bool(res.get("crit", false)): SoundEngine.play("crit")
		elif bool(res.get("detonated", false)): SoundEngine.play("fire")
		elif bool(res.get("captured", false)): SoundEngine.play("victory")
		else: SoundEngine.play("hit")
		if bool(res.get("ok", false)):
			if bool(res.get("detonated", false)):
				_map_view.spawn_vfx("fire", from_hex, to_hex, "连环引爆!")
			elif bool(res.get("captured", false)):
				_map_view.spawn_vfx("capture", from_hex, to_hex, "攻克城池!")
			else:
				var is_arrow: bool = (u_branch == "bow") or (tid in ["bow_fire", "bow_pierce", "bow_volley", "navy_fire", "siege_volley"])
				var dmg_val := int(res.get("damage", 0))
				_map_view.spawn_vfx("arrow" if is_arrow else "slash", from_hex, to_hex, ("-%d" % dmg_val) if dmg_val > 0 else "")
				if tid in ["bow_fire", "navy_fire"]:
					_map_view.spawn_vfx("fire", from_hex, to_hex, "")
				if bool(res.get("crit", false)):
					_map_view.spawn_vfx("crit", from_hex, to_hex, "会心一击!")
			if bool(res.get("crit", false)) or bool(res.get("assist_triggered", false)) or bool(res.get("detonated", false)):
				var c_headline: String = str(res.get("cutin_headline", ""))
				var c_quote: String = str(res.get("cutin_quote", ""))
				var c_accent: Color = InkTheme.FLAME if bool(res.get("detonated", false)) else (InkTheme.CINNABAR if bool(res.get("crit", false)) else InkTheme.GOLD)
				if c_headline == "":
					c_headline = "连环爆破！" if bool(res.get("detonated", false)) else ("会心一击！" if bool(res.get("crit", false)) else "义军连携！")
				_trigger_unit_cutin(u_before, c_headline, c_quote, c_accent)
		_toast(str(res["msg"]))
	elif _pending_mode.begins_with("strat:"):
		var sid := _pending_mode.substr(6)
		var res := StratagemFireEngine.cast(_selected_uid, sid, q, r, state, data)
		if bool(res.get("ok", false)):
			_clear_pre_move()
		SoundEngine.play("fire" if sid == "fire" else ("crit" if sid == "lightning" else "seal"))
		if bool(res.get("ok", false)):
			var chain_cnt: int = int(res.get("chain_count", 0))
			var s_resisted: bool = bool(res.get("resisted", false))
			var s_reflected: bool = bool(res.get("reflected", false))
			if sid == "fire":
				_map_view.spawn_vfx("fire", from_hex, to_hex, "连环火海!" if chain_cnt > 0 else "火计!")
			elif sid == "lightning":
				_map_view.spawn_vfx("lightning", from_hex, to_hex, "鬼门落雷!")
			elif not s_resisted and not s_reflected:
				_map_view.add_floater(q, r, str(StratagemFireEngine.STRATAGEMS[sid]["name"]) + "!", InkTheme.JADE)
			if bool(res.get("crit", false)):
				_map_view.spawn_vfx("crit", from_hex, to_hex, "神算暴击!")
			if not s_resisted and not s_reflected:
				if sid == "fire" and (chain_cnt > 0 or bool(res.get("crit", false))):
					_trigger_unit_cutin(u_before, "连环烈焰 · 火海焚天！", "借风引火，连环爆破吞没敌阵！", InkTheme.FLAME)
				elif sid == "lightning":
					_trigger_unit_cutin(u_before, "鬼门落雷 · 天罚降临！", "呼风唤雷，天地之力岂容凡夫抵挡！", Color("#5c6dc4"))
				elif bool(res.get("crit", false)):
					var s_name: String = str(StratagemFireEngine.STRATAGEMS[sid]["name"])
					_trigger_unit_cutin(u_before, "神算暴击 · %s！" % s_name, "妙算早已在吾掌中！", InkTheme.JADE)
		_toast(str(res["msg"]))
	elif _pending_mode.begins_with("facility:"):
		var fk := _pending_mode.substr(9)
		var res := FacilityEngine.build_facility(_selected_uid, fk, q, r, state)
		if bool(res.get("ok", false)):
			_clear_pre_move()
		SoundEngine.play("build")
		_toast(str(res["msg"]))
	_clear_pending_mode()
	_refresh_all()

func _try_start_duel() -> void:
	var u: Dictionary = state["units"][_selected_uid]
	for nb in HexMath.neighbors(int(u["q"]), int(u["r"])):
		var euid := CombatEngine._find_unit_at(nb.x, nb.y, state)
		if euid != "" and str(state["units"][euid]["faction"]) != str(u["faction"]):
			_clear_pre_move()
			DuelEngine.start_duel(_selected_uid, euid, state, data)
			SoundEngine.play("duel")
			var dlg := DuelDialog.new(state)
			dlg.duel_finished.connect(func():
				if bool(state.get("active_duel", {}).get("finished", false)) and str(state["active_duel"].get("winner", "")) == "attacker":
					GameStateBuilder.emit_achievement(state, "duel_hero")
				_refresh_all()
			)
			add_child(dlg)
			return
	_toast("周围1格内没有可单挑的敌军部队。")

func _clear_pending_mode() -> void:
	_pending_mode = ""
	if _map_view != null:
		_map_view.reachable_hexes = {}
		_map_view.attack_hexes = {}
		_map_view.queue_redraw()
	if _forecast_card != null:
		_forecast_card.visible = false

func _get_idle_player_units() -> Array[String]:
	var out: Array[String] = []
	var pf := str(state["player_faction"])
	for uid in state["units"].keys():
		var u: Dictionary = state["units"][uid]
		if str(u["faction"]) == pf and int(u["troops"]) > 0 and not bool(u.get("acted", false)):
			out.append(str(uid))
	return out

func _get_player_cities() -> Array[String]:
	var out: Array[String] = []
	var pf := str(state["player_faction"])
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if str(s["owner"]) == pf and str(s["kind"]) == "city":
			out.append(str(sid))
	return out

func _cycle_idle_unit() -> void:
	var units := _get_idle_player_units()
	if units.is_empty():
		_toast("当前没有待命部队。")
		return
	_tab_unit_idx = _tab_unit_idx % units.size()
	var uid := units[_tab_unit_idx]
	_tab_unit_idx += 1
	var u: Dictionary = state["units"][uid]
	_map_view.center_on_hex(int(u["q"]), int(u["r"]), 1.05)
	_select_hex(int(u["q"]), int(u["r"]), true)

func _cycle_idle_city() -> void:
	var cities := _get_player_cities()
	if cities.is_empty():
		return
	_city_cycle_idx = _city_cycle_idx % cities.size()
	var sid := cities[_city_cycle_idx]
	_city_cycle_idx += 1
	var s: Dictionary = state["settlements"][sid]
	_map_view.center_on_hex(int(s["q"]), int(s["r"]), 0.96)
	_select_hex(int(s["q"]), int(s["r"]), true)

func _jump_to_log_target(text: String) -> void:
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if text.contains(str(s["name"])):
			_map_view.center_on_hex(int(s["q"]), int(s["r"]), 1.0)
			_select_hex(int(s["q"]), int(s["r"]), false)
			return

func _on_end_xun() -> void:
	_clear_pre_move()
	_cmd_menu.hide_menu()
	_exit_build_mode()
	GameStateBuilder.push_undo(state)
	TurnEngine.end_xun(state, data, true)
	SoundEngine.play("turn")
	SaveManager.save_slot("autosave", GameStateBuilder.serialize_for_save(state))
	_refresh_all()
	if _turn_summary_bar != null:
		var hl_v: Variant = state.get("last_xun_highlights", [])
		_turn_summary_bar.show_highlights(hl_v if hl_v is Array else [])
	_toast("进入 %s" % GameStateBuilder.format_date(state))
	if not state.get("active_event", {}).is_empty():
		_show_event_dialog()

func _trigger_unit_cutin(u: Dictionary, headline: String, quote: String, accent_color: Color) -> void:
	if _cutin_overlay == null or u.is_empty():
		return
	var oid: String = str(u.get("officer_id", ""))
	var off: Dictionary = state.get("officers", {}).get(oid, {})
	if off.is_empty():
		return
	var fac_id: String = str(u.get("faction", ""))
	var fac_d: Dictionary = state.get("factions", {}).get(fac_id, {})
	var fcol: Color = Color(str(fac_d.get("color", "#5a8da8")))
	var sk_id: String = str(off.get("skill_id", ""))
	var sk_name: String = DataRegistry.get_skill_name(sk_id) if sk_id != "" else ""
	if sk_name == "无":
		sk_name = ""
	var use_quote: String = quote if quote != "" else "全军奋勇，破敌就在今日！"
	_cutin_overlay.show_cutin(off, fcol, sk_name, headline, use_quote, accent_color, 1.45)

func _show_event_dialog() -> void:
	if state.get("active_event", {}).is_empty():
		return
	var d := EventDialog.new(state, data)
	d.event_resolved.connect(_refresh_all)
	add_child(d)

func _open_march_dialog(sid: String) -> void:
	var d := MarchSetupDialog.new(sid, state, data)
	d.unit_launched.connect(func(uid: String):
		var u: Dictionary = state["units"][uid]
		_map_view.center_on_hex(int(u["q"]), int(u["r"]), 1.05)
		_select_hex(int(u["q"]), int(u["r"]), true)
	)
	add_child(d)

func _open_tech_dialog() -> void:
	var d := TechResearchDialog.new(state, data)
	d.state_changed.connect(_refresh_all)
	add_child(d)

func _open_diplomacy_dialog() -> void:
	var d := DiplomacyCorpsDialog.new(state, data)
	d.state_changed.connect(_refresh_all)
	d.open_debate.connect(func():
		var dd := DebateDialog.new(state)
		dd.debate_finished.connect(func():
			if bool(state.get("active_debate", {}).get("finished", false)) and str(state["active_debate"].get("winner", "")) == "player":
				GameStateBuilder.emit_achievement(state, "debate_master")
			_refresh_all()
		)
		add_child(dd)
	)
	add_child(d)

func _open_editor_cheat() -> void:
	var d := EditorCheatDialog.new(state, data, _selected_sid)
	d.state_changed.connect(func():
		if bool(state.get("cheat_used", false)):
			GameStateBuilder.emit_achievement(state, "divine_sandbox")
		_refresh_all()
	)
	add_child(d)

func _open_save_dialog() -> void:
	var d := SaveLoadDialog.new("save", data, state)
	d.save_requested.connect(func(slot: String):
		var ok := SaveManager.save_slot(slot, GameStateBuilder.serialize_for_save(state))
		_toast("已保存至 %s" % slot if ok else "保存失败！")
	)
	d.load_requested.connect(func(slot: String): _on_load_slot(slot))
	d.import_loaded.connect(_on_import_state)
	add_child(d)

func _open_intel_ledger() -> void:
	var d := IntelLedgerDialog.new(state, data, 0)
	d.jump_to_hex.connect(func(q: int, r: int):
		_map_view.center_on_hex(q, r, 1.05)
		_select_hex(q, r, true)
	)
	d.open_quick_search.connect(_open_command_palette)
	add_child(d)

func _open_help_guide() -> void:
	add_child(HelpGuideDialog.new())

func _open_command_palette() -> void:
	var d := CommandPaletteDialog.new(state)
	d.jump_to_hex.connect(func(q: int, r: int):
		_map_view.center_on_hex(q, r, 1.05)
		_select_hex(q, r, true)
	)
	add_child(d)

func _quick_save() -> void:
	var ok := SaveManager.save_slot("quicksave", GameStateBuilder.serialize_for_save(state))
	SoundEngine.play("seal")
	_toast("快速存档成功 (F5)" if ok else "快速存档失败！")

func _quick_load() -> void:
	_on_load_slot("quicksave")

func _undo() -> void:
	var prev := GameStateBuilder.pop_undo(state)
	if prev.is_empty():
		_toast("无可悔棋记录。")
		return
	state = prev
	_clear_pre_move()
	_refresh_all()
	_toast("已悔棋回溯上一步 (Z)")

func _focus_home_city(open_menu: bool = false) -> void:
	var pf := str(state["player_faction"])
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if str(s["owner"]) == pf and str(s["kind"]) == "city":
			_map_view.center_on_hex(int(s["q"]), int(s["r"]), 0.96)
			_select_hex(int(s["q"]), int(s["r"]), open_menu)
			return

func _toast(msg: String) -> void:
	if _toast_lbl == null:
		return
	_toast_lbl.text = "  " + msg + "  "
	_toast_lbl.visible = true
	_toast_timer = 3.2

# ---------------------------------------------------------------------------
# Phase 1 实机视觉截屏验收（6 张关键画面）
# ---------------------------------------------------------------------------
func _run_capture_verify() -> void:
	_is_capture_mode = true
	var shot_dir := OS.get_executable_path().get_base_dir().path_join("verify_shots")
	if not OS.has_feature("standalone"):
		shot_dir = ProjectSettings.globalize_path("res://verify_shots")
	DirAccess.make_dir_recursive_absolute(shot_dir)

	var capture := func(fname: String):
		for _i in range(5):
			await get_tree().process_frame
		var img := get_viewport().get_texture().get_image()
		if img != null:
			img.save_png(shot_dir.path_join(fname))
			print("[VERIFY] Saved: ", fname)

	# 1. RTK11 Watermark Landing Screen
	await capture.call("p1_01_landing.png")

	# 2. Interactive China Map Scenario & Faction Picker (208 Red Cliffs / Shu Han)
	_title_screen.show_view("new_game")
	await capture.call("p1_02_scenario_map.png")

	# 3. In-game World Map with Dark Lacquer HUD + Floating City Hierarchical Menu (Jianye)
	_on_start_campaign("red-cliffs-208", "sun-wu", "standard")
	var jy: Dictionary = state["settlements"]["jianye"]
	_map_view.center_on_hex(int(jy["q"]), int(jy["r"]), 1.05)
	_select_hex(int(jy["q"]), int(jy["r"]), true)
	if _cmd_menu != null:
		_cmd_menu._open_submenu(1) # 展开军事二级子菜单
	await capture.call("p1_03_city_menu.png")

	# 4. Live On-Map Plot Building & Spatial Absorb-Merge Arrow Preview!
	var plots: Array = jy["plot_coords"]
	var k0 := HexMath.key(int(plots[0][0]), int(plots[0][1]))
	var p0: Dictionary = state["plots"][k0]
	p0["building"] = "market"
	p0["level"] = 1
	p0["build_xuns_left"] = 0
	var adj_q := -1
	var adj_r := -1
	for nb in HexMath.neighbors(int(p0["q"]), int(p0["r"])):
		var nk := HexMath.key(nb.x, nb.y)
		if state["plots"].has(nk) and str(state["plots"][nk]["settlement_id"]) == "jianye":
			state["plots"][nk]["building"] = ""
			state["plots"][nk]["level"] = 0
			state["plots"][nk]["build_xuns_left"] = 0
			adj_q = nb.x
			adj_r = nb.y
			break
	# Also place a mint nearby for ×1.5 preview
	if adj_q >= 0:
		for nb in HexMath.neighbors(adj_q, adj_r):
			var nk := HexMath.key(nb.x, nb.y)
			if state["plots"].has(nk) and nk != k0 and str(state["plots"][nk]["settlement_id"]) == "jianye" and str(state["plots"][nk]["building"]) == "":
				state["plots"][nk]["building"] = "mint"
				state["plots"][nk]["level"] = 1
				state["plots"][nk]["build_xuns_left"] = 0
				break
	_enter_build_mode("jianye", "market")
	if adj_q >= 0:
		_map_view.hovered_hex = Vector2i(adj_q, adj_r)
	_map_view.queue_redraw()
	await capture.call("p1_04_onmap_merge.png")
	_exit_build_mode()

	# 5. Selected Unit with Blue Move Hexes + Combat Forecast Card over Enemy!
	_on_start_challenge("ch-hulao")
	var p_uid := ""
	var e_uid := ""
	for uid in state["units"].keys():
		if str(state["units"][uid]["faction"]) == "shu-han" and p_uid == "":
			p_uid = str(uid)
		elif str(state["units"][uid]["faction"]) == "dong-zhuo" and e_uid == "":
			e_uid = str(uid)
	if p_uid != "" and e_uid != "":
		var pu: Dictionary = state["units"][p_uid]
		var eu: Dictionary = state["units"][e_uid]
		eu["q"] = int(pu["q"]) + 1
		eu["r"] = int(pu["r"])
		_map_view.center_on_hex(int(pu["q"]), int(pu["r"]), 1.12)
		_select_hex(int(pu["q"]), int(pu["r"]), false)
		_enter_attack_mode("cav_break")
		_map_view.hovered_hex = Vector2i(int(eu["q"]), int(eu["r"]))
		var sp := _map_view.world_to_screen(HexMath.hex_to_world(int(eu["q"]), int(eu["r"]), InkMapView.HEX_SIZE))
		_forecast_card.show_forecast(CombatEngine.preview_attack(p_uid, int(eu["q"]), int(eu["r"]), "cav_break", state, data), sp, size)
		_map_view.queue_redraw()
	await capture.call("p1_05_unit_forecast.png")
	_clear_pending_mode()

	# 6. Chibi Live HUD with Portrait Card + Waypoint Route + Fire Chain VFX
	_on_start_challenge("ch-chibi")
	StratagemFireEngine.detonate_fire_orb(52, 45, "sun-wu", state, data)
	for uid in state["units"].keys():
		if str(state["units"][uid]["faction"]) == "sun-wu":
			CombatEngine.set_waypoint(str(uid), 49, 43, state)
			var u: Dictionary = state["units"][uid]
			_select_hex(int(u["q"]), int(u["r"]), false)
			_map_view.spawn_vfx("crit", Vector2i(int(u["q"]), int(u["r"])), Vector2i(52, 45), "火神暴击!")
			break
	await capture.call("p1_06_chibi_hud.png")

	# 7. Phase 2: Upgraded MarchSetupDialog (3 portraits + combined radar + 6-branch cards)
	_on_start_campaign("red-cliffs-208", "sun-wu", "standard", -1)
	var d_march := MarchSetupDialog.new("jianye", state, data)
	add_child(d_march)
	d_march._auto_pick_subs()
	await capture.call("p2_07_march_setup.png")
	d_march.queue_free()

	# 8. Phase 2: Upgraded DiplomacyCorpsDialog (ruler portraits + colored relation bars)
	var d_dip := DiplomacyCorpsDialog.new(state, data)
	add_child(d_dip)
	await capture.call("p2_08_diplomacy_corps.png")
	d_dip.queue_free()

	# 9. Phase 2: Upgraded DuelDialog (flanking portraits + special clash VFX)
	_on_start_challenge("ch-hulao")
	var d_p := ""
	var d_e := ""
	for uid in state["units"].keys():
		if str(state["units"][uid]["faction"]) == "shu-han" and d_p == "":
			d_p = str(uid)
		elif str(state["units"][uid]["faction"]) == "dong-zhuo" and d_e == "":
			d_e = str(uid)
	if d_p != "" and d_e != "":
		state["units"][d_e]["q"] = int(state["units"][d_p]["q"]) + 1
		state["units"][d_e]["r"] = int(state["units"][d_p]["r"])
		DuelEngine.start_duel(d_p, d_e, state, data)
		var d_duel := DuelDialog.new(state)
		add_child(d_duel)
		DuelEngine.play_round("attack", state)
		d_duel._refresh(true, "力斩！", true)
		await capture.call("p2_09_duel_portrait.png")
		d_duel.queue_free()

	# 10. Phase 2: Upgraded SaveLoadDialog Codex Officer Inspector (portrait + radar + summary)
	var d_codex := SaveLoadDialog.new("codex", data, state)
	add_child(d_codex)
	for ch in d_codex.body_vbox.get_children():
		if ch is TabContainer:
			(ch as TabContainer).current_tab = 3
			break
	await capture.call("p2_10_codex_inspector.png")
	d_codex.queue_free()

	# 11. v4.3.0: EmployDialog with AdvisorBanner & candidate radar (Red Cliffs / Sun Wu / Jianye)
	_on_start_campaign("red-cliffs-208", "sun-wu", "standard", -1)
	if state.get("settlements", {}).has("jianye"):
		state["settlements"]["jianye"]["gold"] = maxi(2000, int(state["settlements"]["jianye"].get("gold", 0)))
	var has_free: bool = false
	var cap_seed_oid: String = ""
	for oid_v in state["officers"].keys():
		var off: Dictionary = state["officers"][oid_v]
		if not bool(off.get("alive", true)):
			continue
		if str(off.get("faction", "")) == "" and str(off.get("captured_by", "")) == "":
			has_free = true
		elif str(off.get("faction", "")) != "" and str(off.get("faction", "")) != "sun-wu" and str(off.get("captured_by", "")) == "" and cap_seed_oid == "":
			cap_seed_oid = str(oid_v)
	if cap_seed_oid != "":
		state["officers"][cap_seed_oid]["captured_by"] = "sun-wu"
	if not has_free and cap_seed_oid != "":
		state["officers"][cap_seed_oid]["faction"] = ""
		state["officers"][cap_seed_oid]["captured_by"] = ""
	var d_employ := EmployDialog.new("jianye", state, data)
	add_child(d_employ)
	await capture.call("v43_11_employ_advisor.png")
	d_employ.queue_free()

	# 12. v4.3.0: CityPlotDialog (rumor / drive_tiger / two_tigers)
	var d_plot := CityPlotDialog.new("jianye", state, data, "rumor")
	add_child(d_plot)
	await capture.call("v43_12_city_plot.png")
	d_plot.queue_free()

	# 13. v4.3.0: EventDialog epic dual-portrait scroll
	var ev_list_v: Variant = data.get("historical_events", data.get("events", []))
	var ev_list: Array = ev_list_v if ev_list_v is Array else []
	if ev_list.size() > 0:
		var ev_pick: Dictionary = ev_list[0]
		for ev_cand_v in ev_list:
			var ev_cand: Dictionary = ev_cand_v
			if str(ev_cand.get("title", "")) == "舌战群儒":
				ev_pick = ev_cand
				break
		state["active_event"] = ev_pick.duplicate(true)
		var d_ev := EventDialog.new(state, data)
		add_child(d_ev)
		await capture.call("v43_13_event_scroll.png")
		d_ev.queue_free()
		state["active_event"] = {}

	# 14. v4.4.0: RTK11 TacticCutInOverlay over Chibi fiery detonation
	_on_start_challenge("ch-chibi")
	if _cmd_menu != null:
		_cmd_menu.hide_menu()
	StratagemFireEngine.detonate_fire_orb(52, 45, "sun-wu", state, data)
	_map_view.center_on_hex(52, 45, 1.08)
	_map_view.spawn_vfx("fire", Vector2i(50, 44), Vector2i(52, 45), "连环爆破!")
	var zhouyu_off: Dictionary = {}
	for oid_v in state["officers"].keys():
		var off_cand: Dictionary = state["officers"][oid_v]
		if str(off_cand.get("name", "")) == "周瑜":
			zhouyu_off = off_cand
			break
	if zhouyu_off.is_empty():
		zhouyu_off = DataRegistry.officers_by_name.get("周瑜", {})
	var wu_col: Color = Color(str(state["factions"].get("sun-wu", {}).get("color", "#9e3328")))
	_cutin_overlay.show_cutin(
		zhouyu_off,
		wu_col,
		"火神",
		"火神暴击 · 赤壁烈焰！",
		"江东烈火起，曹瞒百万舟师化作灰烬！",
		InkTheme.CINNABAR,
		5.0
	)
	await capture.call("v44_14_tactic_cutin.png")
	_cutin_overlay.hide_immediately()

	# 15. v4.4.0: TurnSummaryBar + Unit HexCommandMenu (resupply / enter / destroy facility)
	_on_start_campaign("red-cliffs-208", "sun-wu", "standard", -1)
	var jy_v44: Dictionary = state["settlements"]["jianye"]
	var jy_q: int = int(jy_v44["q"])
	var jy_r: int = int(jy_v44["r"])
	var unit_pos: Vector2i = Vector2i(-1, -1)
	var fac_pos: Vector2i = Vector2i(-1, -1)
	for nb in HexMath.neighbors(jy_q, jy_r):
		var nb_t: String = MapGenerator.get_terrain(state["terrain"], nb.x, nb.y)
		if nb_t == "mountain" or nb_t == "river":
			continue
		if CombatEngine._find_unit_at(nb.x, nb.y, state) == "" and CombatEngine._find_settlement_at(nb.x, nb.y, state) == "":
			unit_pos = nb
			break
	if unit_pos.x < 0:
		for nb in HexMath.neighbors(jy_q, jy_r):
			if CombatEngine._find_unit_at(nb.x, nb.y, state) == "" and CombatEngine._find_settlement_at(nb.x, nb.y, state) == "":
				unit_pos = nb
				break
	if unit_pos.x >= 0:
		for nb2 in HexMath.neighbors(unit_pos.x, unit_pos.y):
			var nb2_k: String = HexMath.key(nb2.x, nb2.y)
			var nb2_t: String = MapGenerator.get_terrain(state["terrain"], nb2.x, nb2.y)
			if nb2_t == "mountain" or nb2_t == "river":
				continue
			if nb2 != Vector2i(jy_q, jy_r) and CombatEngine._find_unit_at(nb2.x, nb2.y, state) == "" and CombatEngine._find_settlement_at(nb2.x, nb2.y, state) == "" and not state["facilities"].has(nb2_k):
				fac_pos = nb2
				break
		if fac_pos.x < 0:
			for nb2 in HexMath.neighbors(unit_pos.x, unit_pos.y):
				var nb2_k: String = HexMath.key(nb2.x, nb2.y)
				if nb2 != Vector2i(jy_q, jy_r) and CombatEngine._find_unit_at(nb2.x, nb2.y, state) == "" and CombatEngine._find_settlement_at(nb2.x, nb2.y, state) == "" and not state["facilities"].has(nb2_k):
					fac_pos = nb2
					break
		var lead_oid: String = ""
		for oid_v in state["officers"].keys():
			var oc: Dictionary = state["officers"][oid_v]
			if str(oc.get("faction", "")) == "sun-wu" and str(oc.get("location_id", "")) == "jianye" and str(oc.get("in_unit_id", "")) == "" and bool(oc.get("alive", true)):
				lead_oid = str(oid_v)
				break
		if lead_oid == "":
			for oid_v in state["officers"].keys():
				var oc: Dictionary = state["officers"][oid_v]
				if str(oc.get("faction", "")) == "sun-wu" and bool(oc.get("alive", true)):
					lead_oid = str(oid_v)
					break
		var demo_uid: String = "v44_demo_wu_unit"
		if lead_oid != "":
			state["officers"][lead_oid]["in_unit_id"] = demo_uid
		state["units"][demo_uid] = {
			"id": demo_uid,
			"faction": "sun-wu",
			"officer_id": lead_oid,
			"sub_officer_ids": [],
			"branch": "spear",
			"home_settlement_id": "jianye",
			"troops": 7500,
			"max_troops": 10000,
			"spirit": 92,
			"food": 5200,
			"gold": 600,
			"q": unit_pos.x,
			"r": unit_pos.y,
			"moved": false,
			"acted": false,
			"status": "",
			"status_xuns": 0,
			"cargo": {},
		}
		if fac_pos.x >= 0:
			state["facilities"][HexMath.key(fac_pos.x, fac_pos.y)] = {
				"kind": "arrow_tower",
				"owner": "cao-cao",
				"q": fac_pos.x,
				"r": fac_pos.y,
				"hp": 400,
				"max_hp": 400,
			}
		var sample_highlights: Array = [
			{"kind": "battle", "text": "建业前锋击退敌军探骑，斩获战果显著！", "q": unit_pos.x, "r": unit_pos.y},
			{"kind": "build", "text": "建业市集吸收合并晋升至 Lv.3 大市！", "q": jy_q, "r": jy_r},
			{"kind": "tech", "text": "技巧研究【火攻 · 爆药炼成】已告竣工！", "q": -1, "r": -1},
		]
		state["last_xun_highlights"] = sample_highlights
		_turn_summary_bar.show_highlights(sample_highlights)
		_map_view.center_on_hex(unit_pos.x, unit_pos.y, 1.08)
		_select_hex(unit_pos.x, unit_pos.y, true)
	await capture.call("v44_15_turn_summary_unit_menu.png")
	_cmd_menu.hide_menu()
	_turn_summary_bar.visible = false

	# 16. v4.5.0: IntelLedgerDialog - Tab 0 (Factions overview)
	_on_start_campaign("red-cliffs-208", "sun-wu", "standard", -1)
	var d_intel_fac := IntelLedgerDialog.new(state, data, 0)
	d_intel_fac.jump_to_hex.connect(func(q: int, r: int):
		_map_view.center_on_hex(q, r, 1.05)
		_select_hex(q, r, true)
	)
	d_intel_fac.open_quick_search.connect(_open_command_palette)
	add_child(d_intel_fac)
	await capture.call("v45_16_intel_factions.png")
	d_intel_fac.queue_free()

	# 17. v4.5.0: IntelLedgerDialog - Tab 2 (Officers split inspector)
	var d_intel_off := IntelLedgerDialog.new(state, data, 2)
	d_intel_off.jump_to_hex.connect(func(q: int, r: int):
		_map_view.center_on_hex(q, r, 1.05)
		_select_hex(q, r, true)
	)
	d_intel_off.open_quick_search.connect(_open_command_palette)
	add_child(d_intel_off)
	await capture.call("v45_17_intel_officers.png")
	d_intel_off.queue_free()

	# 18. v4.5.0: EndingDialog epic bamboo-scroll victory screen
	state["outcome"] = "victory"
	state["outcome_reason"] = "天下归心，四海一统！主公成就千秋帝业！"
	var d_ending := EndingDialog.new(state, data)
	d_ending.return_to_title.connect(_show_title_screen)
	add_child(d_ending)
	await capture.call("v45_18_ending_scroll.png")
	d_ending.queue_free()
	state["outcome"] = ""
	state["outcome_reason"] = ""

	# Verify portable save roundtrip
	_quick_save()
	var q_ok := not SaveManager.load_slot("quicksave").is_empty()
	print("[VERIFY] Portable save quicksave ok=", q_ok)
	print("[VERIFY] PHASE 1 + PHASE 2 + v4.3.0 + v4.4.0 + v4.5.0 (18 SHOTS) CAPTURES COMPLETE!")
	get_tree().quit(0)
