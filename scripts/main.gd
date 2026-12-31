extends Control

## 《群雄志》v4.1.0 主控制器（整合水墨六角格大地图、平滑行军/VFX、功勋名人堂、全部11PK交互面板与 9 图 --capture-verify 实机视觉自检）

var data: Dictionary = {}
var state: Dictionary = {}

var _title_screen: TitleScreen = null
var _game_root: Control = null
var _map_view: InkMapView = null
var _minimap: MinimapView = null

var _top_date_lbl: Label = null
var _top_res_lbl: Label = null
var _sel_info_lbl: Label = null
var _log_lbl: RichTextLabel = null
var _action_box: VBoxContainer = null
var _toast_lbl: Label = null
var _cheat_bar: HBoxContainer = null

var _selected_sid: String = ""
var _selected_uid: String = ""
var _pending_mode: String = "" # "", "move", "attack", "tactic:<id>", "strat:<id>", "facility:<id>"
var _toast_timer: float = 0.0
var _hof_recorded: bool = false

func _ready() -> void:
	theme = InkTheme.build_theme()
	DataRegistry.ensure_loaded()
	data = DataRegistry.to_bundle()

	var cfg := SaveManager.load_settings()
	SoundEngine.enabled = bool(cfg.get("sfx_enabled", true))
	SoundEngine.volume = float(cfg.get("sfx_volume", 0.65))

	_show_title_screen()

	if OS.get_cmdline_args().has("--capture-verify"):
		call_deferred("_run_capture_verify")

func _process(delta: float) -> void:
	if _toast_timer > 0.0:
		_toast_timer -= delta
		if _toast_timer <= 0.0 and _toast_lbl != null:
			_toast_lbl.visible = false

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		var k := event as InputEventKey
		if k.keycode == KEY_F11:
			var cur := DisplayServer.window_get_mode()
			DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED if cur == DisplayServer.WINDOW_MODE_FULLSCREEN else DisplayServer.WINDOW_MODE_FULLSCREEN)
			return
		if state.is_empty():
			return
		if k.keycode == KEY_F5:
			_quick_save()
		elif k.keycode == KEY_F9:
			_quick_load()
		elif k.keycode == KEY_F2 or k.keycode == KEY_QUOTELEFT:
			_open_editor_cheat()
		elif k.keycode == KEY_K and (k.ctrl_pressed or k.meta_pressed):
			_open_command_palette()
		elif k.keycode == KEY_Z and not (get_viewport().gui_get_focus_owner() is LineEdit):
			_undo()
		elif k.keycode == KEY_ESCAPE:
			_clear_pending_mode()
			_close_top_dialog()
		elif k.keycode == KEY_SPACE and not (get_viewport().gui_get_focus_owner() is LineEdit):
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

func _on_start_campaign(scenario_id: String, faction_id: String, difficulty: String) -> void:
	var custom := SaveManager.load_custom_officers()
	state = GameStateBuilder.new_campaign(scenario_id, faction_id, difficulty, data, custom)
	_hof_recorded = false
	_enter_game_view()
	_focus_home_city()

func _on_start_challenge(challenge_id: String) -> void:
	state = GameStateBuilder.new_challenge(challenge_id, data)
	_hof_recorded = false
	_enter_game_view()
	# Center on first player unit
	for uid in state["units"].keys():
		var u: Dictionary = state["units"][uid]
		if u["faction"] == state["player_faction"]:
			_map_view.center_on_hex(int(u["q"]), int(u["r"]), 1.05)
			_select_hex(int(u["q"]), int(u["r"]))
			break

func _on_load_slot(slot: String) -> void:
	var loaded := SaveManager.load_slot(slot)
	if loaded.is_empty():
		_toast("存档不存在或已损坏。")
		return
	state = GameStateBuilder.restore_from_save(loaded["state"])
	_hof_recorded = false
	_enter_game_view()
	_focus_home_city()
	_toast("已读取存档：%s" % slot)

func _on_import_state(raw_state: Dictionary) -> void:
	if raw_state.is_empty():
		_toast("导入的战局数据无效。")
		return
	state = GameStateBuilder.restore_from_save(raw_state)
	_hof_recorded = false
	_enter_game_view()
	_focus_home_city()
	_toast("已载入外部导入战局！")

func _enter_game_view() -> void:
	if _title_screen != null:
		_title_screen.queue_free()
		_title_screen = null
	if _game_root != null:
		_game_root.queue_free()

	_game_root = Control.new()
	_game_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_game_root)

	# Fullscreen hex map
	_map_view = InkMapView.new()
	_map_view.set_anchors_preset(Control.PRESET_FULL_RECT)
	_map_view.state = state
	_map_view.data = data
	_map_view.hex_clicked.connect(_on_hex_clicked)
	_map_view.hex_hovered.connect(_on_hex_hovered)
	_game_root.add_child(_map_view)

	# Top Desktop HUD bar
	var top_bar := PanelContainer.new()
	top_bar.anchor_right = 1.0
	top_bar.offset_bottom = 52
	top_bar.add_theme_stylebox_override("panel", InkTheme.make_panel_style(Color(0.95, 0.92, 0.84, 0.95), InkTheme.INK_DEEP, 2, 0))
	_game_root.add_child(top_bar)

	var th := HBoxContainer.new()
	th.add_theme_constant_override("separation", 10)
	top_bar.add_child(th)

	_top_date_lbl = Label.new()
	_top_date_lbl.add_theme_font_size_override("font_size", 15)
	_top_date_lbl.add_theme_color_override("font_color", InkTheme.CINNABAR)
	th.add_child(_top_date_lbl)

	_top_res_lbl = Label.new()
	_top_res_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_top_res_lbl.add_theme_font_size_override("font_size", 13)
	_top_res_lbl.clip_text = true
	th.add_child(_top_res_lbl)

	var add_top_btn := func(txt: String, fn: Callable, style: String = "normal"):
		var b := Button.new()
		b.text = txt
		b.add_theme_font_size_override("font_size", 13)
		if style == "primary":
			InkTheme.style_primary_button(b)
		elif style == "jade":
			InkTheme.style_jade_button(b)
		b.pressed.connect(fn)
		th.add_child(b)

	add_top_btn.call("检索", _open_command_palette)
	add_top_btn.call("悔棋", _undo)
	add_top_btn.call("技巧", _open_tech_dialog, "jade")
	add_top_btn.call("外交", _open_diplomacy_dialog)
	add_top_btn.call("存档", _open_save_dialog)
	add_top_btn.call("宝鉴", func(): add_child(SaveLoadDialog.new("codex", data)))
	add_top_btn.call("秘籍", _open_editor_cheat)
	add_top_btn.call("菜单", _show_title_screen)
	add_top_btn.call("下一旬 ▶", _on_end_xun, "primary")

	# Left-bottom detail & contextual command panel
	var side_p := PanelContainer.new()
	side_p.anchor_top = 1.0
	side_p.anchor_bottom = 1.0
	side_p.offset_left = 12
	side_p.offset_top = -370
	side_p.offset_right = 330
	side_p.offset_bottom = -12
	side_p.add_theme_stylebox_override("panel", InkTheme.make_panel_style(Color(0.96, 0.93, 0.86, 0.94), InkTheme.INK_BORDER, 2, 6))
	_game_root.add_child(side_p)

	var sv := VBoxContainer.new()
	sv.add_theme_constant_override("separation", 6)
	side_p.add_child(sv)

	_sel_info_lbl = Label.new()
	_sel_info_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_sel_info_lbl.add_theme_font_size_override("font_size", 14)
	sv.add_child(_sel_info_lbl)

	sv.add_child(HSeparator.new())
	var act_scroll := ScrollContainer.new()
	act_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	sv.add_child(act_scroll)
	_action_box = VBoxContainer.new()
	_action_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_action_box.add_theme_constant_override("separation", 5)
	act_scroll.add_child(_action_box)

	# Bottom-center quick unit cheat strip (2nd layer cheat)
	var cb_panel := PanelContainer.new()
	cb_panel.anchor_left = 0.5
	cb_panel.anchor_right = 0.5
	cb_panel.anchor_top = 1.0
	cb_panel.anchor_bottom = 1.0
	cb_panel.offset_left = -260
	cb_panel.offset_right = 260
	cb_panel.offset_top = -54
	cb_panel.offset_bottom = -12
	cb_panel.visible = false
	_game_root.add_child(cb_panel)
	_cheat_bar = HBoxContainer.new()
	_cheat_bar.add_theme_constant_override("separation", 6)
	cb_panel.add_child(_cheat_bar)
	var qc_lbl := Label.new()
	qc_lbl.text = "神策:"
	qc_lbl.add_theme_color_override("font_color", InkTheme.CINNABAR)
	_cheat_bar.add_child(qc_lbl)
	for pair in [["spirit","满气120"], ["troops","神兵+5k"], ["food","补粮3万"], ["calm","解异常"], ["stun","眩晕敌"], ["crush","破敌"]]:
		var qb := Button.new()
		qb.text = pair[1]
		var md: String = pair[0]
		qb.pressed.connect(func():
			var msg := CheatEditorEngine.buff_unit(_selected_uid, md, state)
			SoundEngine.play("seal")
			_toast(msg)
			_refresh_all()
		)
		_cheat_bar.add_child(qb)

	# Right-bottom: log + clickable minimap
	var right_v := VBoxContainer.new()
	right_v.anchor_left = 1.0
	right_v.anchor_right = 1.0
	right_v.anchor_top = 1.0
	right_v.anchor_bottom = 1.0
	right_v.offset_left = -244
	right_v.offset_right = -12
	right_v.offset_top = -310
	right_v.offset_bottom = -12
	right_v.add_theme_constant_override("separation", 6)
	_game_root.add_child(right_v)

	var log_p := PanelContainer.new()
	log_p.size_flags_vertical = Control.SIZE_EXPAND_FILL
	log_p.add_theme_stylebox_override("panel", InkTheme.make_panel_style(Color(0.96, 0.93, 0.86, 0.90), InkTheme.INK_BORDER, 1, 5))
	right_v.add_child(log_p)
	_log_lbl = RichTextLabel.new()
	_log_lbl.add_theme_font_size_override("normal_font_size", 12)
	log_p.add_child(_log_lbl)

	_minimap = MinimapView.new()
	_minimap.map_view = _map_view
	_minimap.jumped_to_hex.connect(func(q, r): _map_view.center_on_hex(q, r))
	right_v.add_child(_minimap)

	# Floating toast
	_toast_lbl = Label.new()
	_toast_lbl.anchor_left = 0.5
	_toast_lbl.anchor_right = 0.5
	_toast_lbl.offset_left = -260
	_toast_lbl.offset_right = 260
	_toast_lbl.offset_top = 64
	_toast_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast_lbl.add_theme_font_size_override("font_size", 16)
	_toast_lbl.add_theme_color_override("font_color", InkTheme.PAPER_PANEL)
	_toast_lbl.add_theme_stylebox_override("normal", InkTheme.make_panel_style(InkTheme.CINNABAR, InkTheme.INK_DEEP, 1, 5))
	_toast_lbl.visible = false
	_game_root.add_child(_toast_lbl)

	_refresh_all()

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
	_top_date_lbl.text = "%s [%s · 风向:%s]" % [GameStateBuilder.format_date(state), season_name, wind_name]
	var city_cnt := 0
	var tot_gold := 0
	var tot_food := 0
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if s["owner"] == pf:
			if s["kind"] == "city": city_cnt += 1
			tot_gold += int(s["gold"])
			tot_food += int(s["food"])
	var mode_tag := "限%d旬" % int(state["challenge_limit_xuns"]) if str(state["mode"]) == "challenge" else "%d城" % city_cnt
	_top_res_lbl.text = "%s (%s · %s)  AP:%d/%d  技巧P:%d  金:%d  粮:%d" % [
		fac["name"], rank_name, mode_tag, int(fac["ap"]), int(fac["max_ap"]), int(fac["tp"]), tot_gold, tot_food
	]

	# Recent log lines
	var lines: PackedStringArray = []
	var logs: Array = state.get("logs", [])
	for i in range(mini(logs.size(), 8)):
		lines.append(str(logs[i]["text"]))
	_log_lbl.text = "\n".join(lines)

	_refresh_selection_panel()

	# Consume pending achievements emitted by core engines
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

	# Check outcome banner & record Hall of Fame on victory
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

func _refresh_selection_panel() -> void:
	for c in _action_box.get_children():
		c.queue_free()
	var cb_parent := _cheat_bar.get_parent() as Control
	cb_parent.visible = (_selected_uid != "" and state["units"].has(_selected_uid))

	if _selected_uid != "" and state["units"].has(_selected_uid):
		var u: Dictionary = state["units"][_selected_uid]
		var oid := str(u.get("officer_id", ""))
		var oname := str(state["officers"].get(oid, {}).get("name", "输送队"))
		var apt := CombatEngine.get_branch_aptitude(u, state)
		var f_name := str(state["factions"].get(u["faction"], {}).get("name", ""))
		var sks := SkillHooks.get_unit_skill_ids(u, state)
		var sk_names: Array[String] = []
		for sk in sks:
			sk_names.append(DataRegistry.get_skill_name(sk))
		_sel_info_lbl.text = "【部队】%s（%s）\n兵种：%s (适性%s)  特技：%s\n兵力：%d / %d  气力：%d  粮草：%d  资金：%d\n位置：(%d,%d)  状态：%s" % [
			oname, f_name, CombatEngine.BRANCH_NAMES.get(u["branch"], u["branch"]), apt,
			"、".join(sk_names) if sk_names.size() > 0 else "无",
			int(u["troops"]), int(u["max_troops"]), int(u["spirit"]), int(u["food"]), int(u["gold"]),
			int(u["q"]), int(u["r"]), "异常:" + str(u["status"]) if str(u["status"]) != "" else ("已行动" if bool(u["acted"]) else "待命")
		]
		if str(u["faction"]) == str(state["player_faction"]) and not bool(u["acted"]):
			_add_act_btn("移动", func(): _enter_move_mode(), "jade")
			_add_act_btn("普通攻击", func(): _enter_attack_mode(""), "primary")
			for tac in CombatEngine.get_available_tactics(u, state):
				var tid := str(tac["id"])
				var td: Dictionary = tac["data"]
				_add_act_btn("战法 · %s (气%d)" % [td["name"], int(td["spirit"])], func(): _enter_attack_mode(tid), "primary")
			for st_id in ["fire", "stun", "misinfo", "calm", "ambush", "discord", "lightning"]:
				var sd: Dictionary = StratagemFireEngine.STRATAGEMS[st_id]
				_add_act_btn("计略 · %s (气%d)" % [sd["name"], int(sd["spirit"])], func(): _enter_strat_mode(st_id))
			for fk in ["arrow_tower", "drum_band", "camp", "fire_orb", "fire_seed", "inferno_orb", "earthwork", "stone_maze"]:
				var fd: Dictionary = FacilityEngine.FACILITIES[fk]
				_add_act_btn("修筑 · %s (%d金)" % [fd["name"], int(fd["cost"])], func(): _enter_facility_mode(fk))
			_add_act_btn("阵前单挑（相邻敌军）", func(): _try_start_duel())
		return

	if _selected_sid != "" and state["settlements"].has(_selected_sid):
		var s: Dictionary = state["settlements"][_selected_sid]
		var owner := str(s["owner"])
		var fname := str(state["factions"][owner]["name"]) if owner != "" and state["factions"].has(owner) else "无主"
		var kind_n := "都市" if s["kind"] == "city" else ("雄关" if s["kind"] == "pass" else "港口")
		_sel_info_lbl.text = "【%s】%s（%s · %s）\n势力：%s  |  军团：%d\n兵力：%d  耐久：%d/%d\n金：%d  粮：%d  治安：%d  气力：%d\n%s" % [
			kind_n, s["name"], s["region"], s["landmark_seal"], fname, int(s.get("corps_id", 1)),
			int(s["troops"]), int(s["durability"]), int(s["max_durability"]),
			int(s["gold"]), int(s["food"]), int(s["public_order"]), int(s["spirit"]),
			str(s.get("landmark_verse", ""))
		]
		if owner == str(state["player_faction"]):
			if str(s["kind"]) == "city":
				_add_act_btn("内政建设 & 吸收合并", func(): _open_domestic_dialog(_selected_sid), "jade")
			_add_act_btn("出征编成（1主2副）", func(): _open_march_dialog(_selected_sid), "primary")
			if str(s["kind"]) == "city":
				_add_act_btn("快捷征兵 (300金)", func():
					var r := DomesticEngine.recruit(_selected_sid, state, data)
					_toast(str(r["msg"]))
					_refresh_all()
				)
				_add_act_btn("快捷巡查 (100金)", func():
					var r := DomesticEngine.patrol(_selected_sid, state, data)
					_toast(str(r["msg"]))
					_refresh_all()
				)
				_add_act_btn("快捷训练 (10AP)", func():
					var r := DomesticEngine.train(_selected_sid, state, data)
					_toast(str(r["msg"]))
					_refresh_all()
				)
		return

	_sel_info_lbl.text = "点击大地图上的都市、关隘、港口或部队以指挥。\n\n操作提示：\n• 滚轮缩放 / 右键拖拽 / WASD 平移\n• F5/F9 快存快读  |  Z 悔棋\n• Ctrl+K 检索  |  F2 神策秘籍与编辑器"

func _add_act_btn(txt: String, fn: Callable, style: String = "normal") -> void:
	var b := Button.new()
	b.text = txt
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	if style == "primary": InkTheme.style_primary_button(b)
	elif style == "jade": InkTheme.style_jade_button(b)
	b.pressed.connect(fn)
	_action_box.add_child(b)

func _on_hex_hovered(q: int, r: int) -> void:
	if _selected_sid == "" and _selected_uid == "" and _sel_info_lbl != null:
		var t := MapGenerator.get_terrain(state["terrain"], q, r)
		var ti: Dictionary = MapGenerator.TERRAIN_INFO.get(t, {})
		_sel_info_lbl.text = "坐标 (%d,%d)  地形：%s  防御修正：%+d%%\n移动消耗：%d" % [
			q, r, str(ti.get("name", t)), int(round(float(ti.get("def_bonus", 0.0)) * 100.0)), int(ti.get("move_cost", 2))
		]

func _on_hex_clicked(q: int, r: int, button: int) -> void:
	if button == MOUSE_BUTTON_RIGHT:
		_clear_pending_mode()
		_toast("已取消当前指令。")
		return
	if _pending_mode != "" and _selected_uid != "":
		_execute_pending_action(q, r)
		return
	_select_hex(q, r)

func _select_hex(q: int, r: int) -> void:
	_clear_pending_mode()
	_map_view.selected_hex = Vector2i(q, r)
	_selected_uid = CombatEngine._find_unit_at(q, r, state)
	_selected_sid = CombatEngine._find_settlement_at(q, r, state)
	# If clicking a city plot tile, open that city's selection
	if _selected_sid == "" and _selected_uid == "":
		var pk := HexMath.key(q, r)
		if state["plots"].has(pk):
			_selected_sid = str(state["plots"][pk]["settlement_id"])
	SoundEngine.play("click")
	_refresh_all()

func _enter_move_mode() -> void:
	var u: Dictionary = state["units"][_selected_uid]
	_pending_mode = "move"
	var reach := Pathfinder.compute_reachable(u, state, data)
	_map_view.reachable_hexes = reach["costs"]
	_map_view.attack_hexes = {}
	_map_view.queue_redraw()
	_toast("请点击蓝色高亮格移动部队（右键取消）。")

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
	_toast("请点击朱红高亮格发动攻击/战法（右键取消）。")

func _enter_strat_mode(strat_id: String) -> void:
	var u: Dictionary = state["units"][_selected_uid]
	_pending_mode = "strat:" + strat_id
	var rng := int(StratagemFireEngine.STRATAGEMS[strat_id]["range"])
	_map_view.attack_hexes = {}
	_map_view.reachable_hexes = {}
	for h in HexMath.hexes_in_range(int(u["q"]), int(u["r"]), rng, false):
		_map_view.attack_hexes[HexMath.key(h.x, h.y)] = true
	_map_view.queue_redraw()
	_toast("请点击目标格施展计略【%s】！" % StratagemFireEngine.STRATAGEMS[strat_id]["name"])

func _enter_facility_mode(fac_kind: String) -> void:
	var u: Dictionary = state["units"][_selected_uid]
	_pending_mode = "facility:" + fac_kind
	_map_view.reachable_hexes = {}
	_map_view.attack_hexes = {}
	for nb in HexMath.neighbors(int(u["q"]), int(u["r"])):
		_map_view.reachable_hexes[HexMath.key(nb.x, nb.y)] = true
	_map_view.queue_redraw()
	_toast("请选择相邻空地修筑【%s】！" % FacilityEngine.FACILITIES[fac_kind]["name"])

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
	GameStateBuilder.push_undo(state)
	var u_before: Dictionary = state["units"].get(_selected_uid, {})
	var from_hex := Vector2i(int(u_before.get("q", q)), int(u_before.get("r", r)))
	var to_hex := Vector2i(q, r)
	var u_branch := str(u_before.get("branch", ""))

	if _pending_mode == "move":
		var reach: Dictionary = Pathfinder.compute_reachable(u_before, state, data) if not u_before.is_empty() else {"parents": {}}
		var path := _reconstruct_path(reach.get("parents", {}), from_hex.x, from_hex.y, q, r)
		var res := CombatEngine.move_unit(_selected_uid, q, r, state, data)
		_toast(str(res["msg"]))
		if bool(res["ok"]):
			_map_view.selected_hex = Vector2i(q, r)
			if not bool(res.get("delivered", false)) and state["units"].has(_selected_uid) and path.size() >= 2:
				_map_view.animate_unit_move(_selected_uid, path)
	elif _pending_mode.begins_with("attack:"):
		var tid := _pending_mode.substr(7)
		var res := CombatEngine.execute_attack(_selected_uid, q, r, tid, state, data)
		if bool(res.get("crit", false)):
			SoundEngine.play("crit")
		elif bool(res.get("detonated", false)):
			SoundEngine.play("fire")
		elif bool(res.get("captured", false)):
			SoundEngine.play("victory")
		else:
			SoundEngine.play("hit")
		if bool(res.get("ok", false)):
			if bool(res.get("detonated", false)):
				_map_view.spawn_vfx("fire", from_hex, to_hex, "连环引爆!")
			elif bool(res.get("captured", false)):
				_map_view.spawn_vfx("capture", from_hex, to_hex, "攻克城池!")
			else:
				var is_arrow: bool = (u_branch == "bow") or (tid in ["bow_fire", "bow_pierce", "bow_volley", "navy_fire", "siege_volley"])
				var dmg_val := int(res.get("damage", 0))
				var dmg_lbl := ("-%d" % dmg_val) if dmg_val > 0 else ""
				_map_view.spawn_vfx("arrow" if is_arrow else "slash", from_hex, to_hex, dmg_lbl)
				if tid in ["bow_fire", "navy_fire"]:
					_map_view.spawn_vfx("fire", from_hex, to_hex, "")
				if bool(res.get("crit", false)):
					_map_view.spawn_vfx("crit", from_hex, to_hex, "会心一击!")
		_toast(str(res["msg"]))
	elif _pending_mode.begins_with("strat:"):
		var sid := _pending_mode.substr(6)
		var res := StratagemFireEngine.cast(_selected_uid, sid, q, r, state, data)
		SoundEngine.play("fire" if sid == "fire" else ("crit" if sid == "lightning" else "seal"))
		if bool(res.get("ok", false)):
			if sid == "fire":
				var flbl := "连环火海!" if int(res.get("chain_count", 0)) > 0 else ("识破" if bool(res.get("resisted", false)) else "火计!")
				_map_view.spawn_vfx("fire", from_hex, to_hex, flbl)
			elif sid == "lightning":
				_map_view.spawn_vfx("lightning", from_hex, to_hex, "鬼门落雷!")
			elif not bool(res.get("resisted", false)) and not bool(res.get("reflected", false)):
				_map_view.add_floater(q, r, str(StratagemFireEngine.STRATAGEMS[sid]["name"]) + "!", InkTheme.JADE)
			if bool(res.get("crit", false)):
				_map_view.spawn_vfx("crit", from_hex, to_hex, "神算暴击!")
		_toast(str(res["msg"]))
	elif _pending_mode.begins_with("facility:"):
		var fk := _pending_mode.substr(9)
		var res := FacilityEngine.build_facility(_selected_uid, fk, q, r, state)
		SoundEngine.play("build")
		_toast(str(res["msg"]))
	_clear_pending_mode()
	_refresh_all()

func _try_start_duel() -> void:
	var u: Dictionary = state["units"][_selected_uid]
	for nb in HexMath.neighbors(int(u["q"]), int(u["r"])):
		var euid := CombatEngine._find_unit_at(nb.x, nb.y, state)
		if euid != "" and state["units"][euid]["faction"] != u["faction"]:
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

func _on_end_xun() -> void:
	GameStateBuilder.push_undo(state)
	TurnEngine.end_xun(state, data, true)
	SoundEngine.play("turn")
	SaveManager.save_slot("autosave", GameStateBuilder.serialize_for_save(state))
	_refresh_all()
	_toast("进入 %s" % GameStateBuilder.format_date(state))
	if not state.get("active_event", {}).is_empty():
		_show_event_dialog()

func _show_event_dialog() -> void:
	var ev: Dictionary = state["active_event"]
	var d := DialogBase.new("历史事件 · " + str(ev["title"]), 640.0, 380.0)
	DialogBase.add_info(d.body_vbox, str(ev["description"]), InkTheme.INK_TEXT, 15)
	for ch in ev.get("choices", []):
		var b := Button.new()
		b.text = "%s — %s" % [ch["label"], ch["description"]]
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		var cid := str(ch["id"])
		b.pressed.connect(func():
			TurnEngine.resolve_event(cid, state)
			_refresh_all()
			d.queue_free()
		)
		d.body_vbox.add_child(b)
	add_child(d)

func _open_domestic_dialog(sid: String) -> void:
	var d := DomesticDialog.new(sid, state, data)
	d.state_changed.connect(_refresh_all)
	add_child(d)

func _open_march_dialog(sid: String) -> void:
	var d := MarchSetupDialog.new(sid, state, data)
	d.unit_launched.connect(func(uid):
		_selected_uid = uid
		_selected_sid = ""
		var u: Dictionary = state["units"][uid]
		_map_view.selected_hex = Vector2i(int(u["q"]), int(u["r"]))
		_refresh_all()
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
	d.save_requested.connect(func(slot):
		var ok := SaveManager.save_slot(slot, GameStateBuilder.serialize_for_save(state))
		_toast("已保存至 %s" % slot if ok else "保存失败！")
	)
	d.load_requested.connect(func(slot): _on_load_slot(slot))
	d.import_loaded.connect(_on_import_state)
	add_child(d)

func _open_command_palette() -> void:
	var d := CommandPaletteDialog.new(state)
	d.jump_to_hex.connect(func(q, r):
		_map_view.center_on_hex(q, r, 1.05)
		_select_hex(q, r)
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
	_refresh_all()
	_toast("已悔棋回溯上一步 (Z)")

func _focus_home_city() -> void:
	var pf := str(state["player_faction"])
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if s["owner"] == pf and s["kind"] == "city":
			_map_view.center_on_hex(int(s["q"]), int(s["r"]), 0.92)
			_select_hex(int(s["q"]), int(s["r"]))
			return

func _toast(msg: String) -> void:
	if _toast_lbl == null:
		return
	_toast_lbl.text = "  " + msg + "  "
	_toast_lbl.visible = true
	_toast_timer = 3.2

# ---------------------------------------------------------------------------
# Automated visual screenshot capture (9 views) & portable save verification
# ---------------------------------------------------------------------------
func _run_capture_verify() -> void:
	var shot_dir := OS.get_executable_path().get_base_dir().path_join("verify_shots")
	if not OS.has_feature("standalone"):
		shot_dir = ProjectSettings.globalize_path("res://verify_shots")
	DirAccess.make_dir_recursive_absolute(shot_dir)

	var capture := func(fname: String, wait_frames: int = 4):
		for _i in range(wait_frames):
			await get_tree().process_frame
		var img := get_viewport().get_texture().get_image()
		if img != null:
			img.save_png(shot_dir.path_join(fname))
			print("[VERIFY] Saved screenshot: ", fname)

	# 1. Title screen (水墨主菜单)
	await capture.call("01_title.png", 5)

	# 2. Upgraded ink-wash world map around Yangtze / Jianye with mint/granary aura links & Lv.3 building
	_on_start_campaign("red-cliffs-208", "sun-wu", "standard")
	var jianye: Dictionary = state["settlements"]["jianye"]
	jianye["gold"] = 8000
	var jplots: Array = jianye.get("plot_coords", [])
	# Launch one visible Sun Wu vanguard unit near Jianye first so we know its tile and avoid covering Lv.3 plots
	var wu_oid := DomesticEngine._pick_idle_officer("jianye", state)
	var unit_hex_k := ""
	if wu_oid != "":
		var lres := CombatEngine.launch_unit("jianye", wu_oid, [], "spear", 4000, 8000, 500, state, data)
		if bool(lres.get("ok", false)) and state["units"].has(lres["unit_id"]):
			var lu: Dictionary = state["units"][lres["unit_id"]]
			unit_hex_k = HexMath.key(int(lu["q"]), int(lu["r"]))
	# Place adjacent market(Lv.3)+mint and farm(Lv.2)+granary pairs away from unit hex so golden aura links & Lv.3 star are unobstructed
	var used_pk: Dictionary = {}
	if unit_hex_k != "":
		used_pk[unit_hex_k] = true
	var pair_placed := 0
	for pc in jplots:
		var pk := HexMath.key(int(pc[0]), int(pc[1]))
		if used_pk.has(pk) or not state["plots"].has(pk):
			continue
		for nb in HexMath.neighbors(int(pc[0]), int(pc[1])):
			var nk := HexMath.key(nb.x, nb.y)
			if used_pk.has(nk) or not state["plots"].has(nk):
				continue
			if str(state["plots"][nk]["settlement_id"]) != "jianye":
				continue
			if pair_placed == 0:
				state["plots"][pk]["building"] = "market"
				state["plots"][pk]["level"] = 3
				state["plots"][pk]["build_xuns_left"] = 0
				state["plots"][nk]["building"] = "mint"
				state["plots"][nk]["level"] = 1
				state["plots"][nk]["build_xuns_left"] = 0
				used_pk[pk] = true
				used_pk[nk] = true
				pair_placed += 1
				break
			elif pair_placed == 1:
				state["plots"][pk]["building"] = "farm"
				state["plots"][pk]["level"] = 2
				state["plots"][pk]["build_xuns_left"] = 0
				state["plots"][nk]["building"] = "granary"
				state["plots"][nk]["level"] = 1
				state["plots"][nk]["build_xuns_left"] = 0
				used_pk[pk] = true
				used_pk[nk] = true
				pair_placed += 1
				break
		if pair_placed >= 2:
			break
	_select_hex(int(jianye["q"]), int(jianye["r"]))
	_map_view.center_on_hex(int(jianye["q"]), int(jianye["r"]), 1.15)
	_refresh_all()
	await capture.call("02_world_map.png", 5)

	# Portable save + standalone JSON export/import roundtrip test
	_quick_save()
	var loaded := SaveManager.load_slot("quicksave")
	var exp_path := SaveManager.saves_dir.path_join("verify_export_tmp.json")
	var exp_ok := SaveManager.export_to_path(exp_path, GameStateBuilder.serialize_for_save(state))
	var imp_raw := SaveManager.import_from_path(exp_path)
	DirAccess.remove_absolute(exp_path)
	print("[VERIFY] Portable save dir=", SaveManager.saves_dir, " quick_ok=", not loaded.is_empty(), " json_io_ok=", exp_ok and not imp_raw.is_empty())

	# 3. 4-Tab Domestic / Personnel / Transport dialog (4 标签内政与人事/输送面板)
	_open_domestic_dialog("jianye")
	await capture.call("03_domestic_merge.png", 5)
	_close_top_dialog()

	# 4. PK 60-node chained ability research tree tab (PK 60 节点带连线锁链能力研究树标签页)
	state["factions"]["sun-wu"]["tp"] = 2800
	state["factions"]["sun-wu"]["unlocked_abilities"]["a1"] = 3
	state["factions"]["sun-wu"]["unlocked_abilities"]["a2"] = 2
	state["factions"]["sun-wu"]["unlocked_abilities"]["a3"] = 2
	state["factions"]["sun-wu"]["active_ability"] = {"id": "a4", "xuns_left": 1}
	var tech_dlg := TechResearchDialog.new(state, data)
	tech_dlg.state_changed.connect(_refresh_all)
	add_child(tech_dlg)
	if tech_dlg._tabs != null:
		tech_dlg._tabs.current_tab = 1
	await capture.call("04_tech_chain.png", 5)
	_close_top_dialog()

	# 5. Challenge Chibi inferno + live arrow volley & crit VFX (赤壁火海 + 箭雨/暴击 VFX)
	_on_start_challenge("ch-chibi")
	StratagemFireEngine.detonate_fire_orb(52, 45, "sun-wu", state, data)
	_refresh_all()
	_map_view.center_on_hex(53, 45, 1.18)
	_map_view.spawn_vfx("arrow", Vector2i(51, 46), Vector2i(55, 44), "-1280")
	_map_view.spawn_vfx("fire", Vector2i(51, 46), Vector2i(52, 45), "")
	_map_view.spawn_vfx("crit", Vector2i(51, 46), Vector2i(52, 44), "火神暴击!")
	await capture.call("05_chibi_vfx.png", 4)

	# 6. Interactive Duel Arena dialog (带水墨演武场画布的单挑弹窗)
	var e_demo_uid := ""
	for uid in state["units"].keys():
		if state["units"][uid]["faction"] != state["player_faction"]:
			e_demo_uid = uid
			break
	if e_demo_uid != "" and _selected_uid != "" and state["units"].has(_selected_uid):
		var pu: Dictionary = state["units"][_selected_uid]
		state["units"][e_demo_uid]["q"] = int(pu["q"]) + 1
		state["units"][e_demo_uid]["r"] = int(pu["r"])
		DuelEngine.start_duel(_selected_uid, e_demo_uid, state, data)
		DuelEngine.play_round("attack", state)
		DuelEngine.play_round("spirit", state)
		var duel_dlg := DuelDialog.new(state)
		add_child(duel_dlg)
		if duel_dlg._arena != null:
			duel_dlg._arena.sync_duel(state["active_duel"], true, "必杀·烈火斩!", true)
	await capture.call("06_duel_arena.png", 3)
	_close_top_dialog()

	# 7. Interactive Debate Hall dialog (带水墨议事殿画布的舌战弹窗)
	var p_deb_oid := ""
	var e_deb_oid := ""
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		if str(off["name"]) == "周瑜":
			p_deb_oid = oid
		elif str(off["name"]) == "曹操":
			e_deb_oid = oid
	if p_deb_oid == "":
		p_deb_oid = DomesticEngine._pick_idle_officer("jianye", state)
	if e_deb_oid == "":
		e_deb_oid = DomesticEngine._pick_idle_officer("xuchang", state)
	if p_deb_oid != "" and e_deb_oid != "":
		DebateEngine.start_debate(p_deb_oid, e_deb_oid, "alliance", "cao-wei", state, data)
		DebateEngine.play_card(0, state)
		state["active_debate"]["player_rage"] = 2
		var deb_dlg := DebateDialog.new(state)
		add_child(deb_dlg)
		if deb_dlg._arena != null:
			deb_dlg._arena.sync_debate(state["active_debate"], true, "大喝·舌战群儒!", true)
	await capture.call("07_debate_hall.png", 3)
	_close_top_dialog()

	# 8. Diplomacy (truce/surrender/reinforce) + Corps 2-4 dialog (外交劝降/停战/请援 + 第 2-4 军团管理弹窗)
	_on_start_campaign("red-cliffs-208", "sun-wu", "standard")
	DiplomacyCorpsEngine.set_alliance("sun-wu", "shu-han", 24, state)
	DiplomacyCorpsEngine.create_corps(2, "sun-wu", "supply", "", ["kuaiji"], state)
	_refresh_all()
	_open_diplomacy_dialog()
	await capture.call("08_diplomacy_corps.png", 5)
	_close_top_dialog()

	# 9. F2 Cheat & PK Built-in Editor dialog (F2 神策秘籍与 PK 内置编辑器)
	_open_editor_cheat()
	await capture.call("09_editor_cheat.png", 5)
	_close_top_dialog()

	print("[VERIFY] ALL 9 CAPTURES COMPLETE!")
	get_tree().quit(0)
