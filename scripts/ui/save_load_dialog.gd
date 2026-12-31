class_name SaveLoadDialog
extends DialogBase

## 22槽位便携存档管理（含独立JSON导入导出） / 群英宝鉴百科（含名人堂与名将检索） / 系统设置 弹窗

signal save_requested(slot: String)
signal load_requested(slot: String)
signal import_loaded(state_dict: Dictionary)

var mode: String # "save" | "codex" | "settings"
var data: Dictionary
var state: Dictionary
var _status_lbl: Label
var _status_msg: String = ""
var _status_col: Color = InkTheme.JADE
var _io_path_text: String = "export_backup.sanguo.json"
var _officer_search_text: String = ""

func _init(p_mode: String, p_data: Dictionary, p_state: Dictionary = {}) -> void:
	mode = p_mode
	data = p_data
	state = p_state
	var title: String = "便携本地存档管理（22槽位）" if mode == "save" else ("群英宝鉴 · 功勋与名人堂" if mode == "codex" else "系统设置")
	super._init(title, 920.0, 640.0)
	_build()

func _build() -> void:
	for c in body_vbox.get_children():
		c.queue_free()
	if mode == "save":
		_build_saves()
	elif mode == "codex":
		_build_codex()
	else:
		_build_settings()

func _resolve_live_state() -> Dictionary:
	if not state.is_empty():
		return state
	var p: Node = get_parent()
	if p != null:
		var ps: Variant = p.get("state")
		if ps is Dictionary and not (ps as Dictionary).is_empty():
			return ps as Dictionary
	return {}

func _resolve_io_path(raw: String) -> String:
	var trimmed: String = raw.strip_edges()
	if trimmed == "":
		trimmed = "export_backup.sanguo.json"
	if trimmed.is_absolute_path() or trimmed.contains(":\\") or trimmed.contains(":/"):
		return trimmed
	if SaveManager.saves_dir == "":
		SaveManager.init_saves_dir()
	return SaveManager.saves_dir.path_join(trimmed)

func _build_saves() -> void:
	DialogBase.add_info(
		body_vbox,
		"当前便携存档目录：%s（%s）" % [SaveManager.saves_dir, "绿色便携模式" if SaveManager.is_portable else "系统回退目录"],
		InkTheme.JADE, 14
	)

	if _status_msg != "":
		_status_lbl = DialogBase.add_info(body_vbox, _status_msg, _status_col, 14)
	else:
		_status_lbl = DialogBase.add_info(body_vbox, "支持一键将当前战局导出为独立 JSON 文件，或从外部便携文件校验导入。", InkTheme.INK_MUTED, 13)

	# Portable JSON Export / Import Bar
	var io_panel := PanelContainer.new()
	io_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	io_panel.add_theme_stylebox_override("panel", InkTheme.make_panel_style(InkTheme.PAPER_BG, InkTheme.INK_BORDER, 1, 5))
	body_vbox.add_child(io_panel)

	var io_v := VBoxContainer.new()
	io_v.add_theme_constant_override("separation", 6)
	io_panel.add_child(io_v)

	var path_row := HBoxContainer.new()
	path_row.add_theme_constant_override("separation", 8)
	io_v.add_child(path_row)

	var path_lbl := Label.new()
	path_lbl.text = "独立文件名/路径："
	path_lbl.add_theme_font_override("font", InkTheme.get_font())
	path_row.add_child(path_lbl)

	var path_edit := LineEdit.new()
	path_edit.text = _io_path_text
	path_edit.placeholder_text = "默认 saves/export_backup.sanguo.json，可填自定义文件名或绝对路径"
	path_edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	path_edit.text_changed.connect(func(v: String): _io_path_text = v)
	path_row.add_child(path_edit)

	var io_btn_row := HBoxContainer.new()
	io_btn_row.add_theme_constant_override("separation", 10)
	io_v.add_child(io_btn_row)

	var exp_btn := Button.new()
	exp_btn.text = "导出当前战局到独立 JSON"
	InkTheme.style_jade_button(exp_btn)
	exp_btn.pressed.connect(func():
		var abs_path: String = _resolve_io_path(path_edit.text)
		var live: Dictionary = _resolve_live_state()
		if live.is_empty():
			_status_msg = "未检测到进行中的战局，请先进入战局后再导出。"
			_status_col = InkTheme.CINNABAR
			_build()
			return
		var payload_state: Dictionary = GameStateBuilder.serialize_for_save(live)
		var ok: bool = SaveManager.export_to_path(abs_path, payload_state)
		SoundEngine.play("seal" if ok else "click")
		if ok:
			_status_msg = "已成功导出战局至：%s" % abs_path
			_status_col = InkTheme.JADE
		else:
			_status_msg = "导出失败，请检查路径写入权限：%s" % abs_path
			_status_col = InkTheme.CINNABAR
		_build()
	)
	io_btn_row.add_child(exp_btn)

	var imp_btn := Button.new()
	imp_btn.text = "从独立 JSON 导入战局"
	InkTheme.style_primary_button(imp_btn)
	imp_btn.pressed.connect(func():
		var abs_path: String = _resolve_io_path(path_edit.text)
		var raw: Dictionary = SaveManager.import_from_path(abs_path)
		if raw.is_empty() or not (raw.get("state", null) is Dictionary):
			SoundEngine.play("click")
			_status_msg = "导入失败：文件不存在或存档校验未通过（%s）。" % abs_path
			_status_col = InkTheme.CINNABAR
			_build()
			return
		SoundEngine.play("seal")
		var loaded_state: Dictionary = raw["state"]
		_status_msg = "成功导入独立战局：%s" % abs_path
		_status_col = InkTheme.JADE
		var has_listener: bool = import_loaded.get_connections().size() > 0
		import_loaded.emit(loaded_state)
		if has_listener:
			closed.emit()
			queue_free()
		else:
			_build()
	)
	io_btn_row.add_child(imp_btn)

	body_vbox.add_child(HSeparator.new())

	for info in SaveManager.list_slots():
		var slot: String = str(info["slot"])
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		body_vbox.add_child(row)
		var lbl := Label.new()
		if bool(info.get("empty", false)):
			lbl.text = "[%s] —— 空 ——" % slot
		else:
			var tag: String = " [神策]" if bool(info.get("cheat_used", false)) else ""
			lbl.text = "[%s] %s · %d年%d月 · %s%s (%s)" % [
				slot, str(info.get("scenario_name", "")), int(info.get("year", 0)),
				int(info.get("month", 0)), str(info.get("player_faction", "")), tag, str(info.get("saved_at", ""))
			]
		lbl.add_theme_font_override("font", InkTheme.get_font())
		lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(lbl)

		var sb := Button.new()
		sb.text = "保存"
		sb.pressed.connect(func():
			save_requested.emit(slot)
			_status_msg = "已请求保存至槽位 [%s]。" % slot
			_status_col = InkTheme.JADE
			_build()
		)
		row.add_child(sb)

		var lb := Button.new()
		lb.text = "读取"
		lb.disabled = bool(info.get("empty", false))
		lb.pressed.connect(func():
			load_requested.emit(slot)
			closed.emit()
			queue_free()
		)
		row.add_child(lb)

func _build_codex() -> void:
	var tabs := TabContainer.new()
	tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	tabs.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tabs.custom_minimum_size = Vector2(0, 490)
	body_vbox.add_child(tabs)

	var store: Dictionary = SaveManager.load_achievements()

	# Sub-tab 1: 功勋殿 (14项)
	var a_scroll := ScrollContainer.new()
	a_scroll.name = "功勋殿 (14项)"
	tabs.add_child(a_scroll)
	var a_v := VBoxContainer.new()
	a_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	a_v.add_theme_constant_override("separation", 6)
	a_scroll.add_child(a_v)
	var unlocked: Dictionary = store.get("unlocked", {})
	for ach in data.get("achievements", []):
		var got: bool = unlocked.has(str(ach["id"]))
		DialogBase.add_info(
			a_v,
			"%s [%s] %s — %s" % ["★" if got else "☆", str(ach["glyph"]), str(ach["title"]), str(ach["description"])],
			InkTheme.CINNABAR if got else InkTheme.INK_MUTED, 14
		)

	# Sub-tab 2: 名人堂战纪
	var h_scroll := ScrollContainer.new()
	h_scroll.name = "名人堂战纪"
	tabs.add_child(h_scroll)
	var h_v := VBoxContainer.new()
	h_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h_v.add_theme_constant_override("separation", 8)
	h_scroll.add_child(h_v)
	var hof: Array = store.get("hall_of_fame", [])
	if hof.is_empty():
		DialogBase.add_info(h_v, "暂无通关战纪。完成剧本一统天下或决战称霸后，战绩将永载名人堂竹简。", InkTheme.INK_MUTED, 14)
	else:
		DialogBase.add_info(h_v, "共收录 %d 条通关战纪（按最新记录排列）：" % hof.size(), InkTheme.CINNABAR, 15)
		for i in range(hof.size()):
			var entry_var: Variant = hof[i]
			if not (entry_var is Dictionary):
				continue
			var entry: Dictionary = entry_var
			var card := PanelContainer.new()
			card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			card.add_theme_stylebox_override("panel", InkTheme.make_panel_style(InkTheme.PAPER_BG, InkTheme.INK_BORDER, 1, 5))
			h_v.add_child(card)
			var sc_name: String = str(entry.get("scenario_name", entry.get("scenario", "未知剧本")))
			var fac_name: String = str(entry.get("faction_name", entry.get("player_faction", "未知势力")))
			var dt: String = str(entry.get("date", entry.get("recorded_at", entry.get("saved_at", ""))))
			var yr: String = str(entry.get("year", ""))
			var turns: String = str(entry.get("turns", entry.get("turn", "")))
			var cheat_tag: String = " [神策]" if bool(entry.get("cheat_used", false)) else ""
			var outcome: String = str(entry.get("outcome", entry.get("title", "通关")))
			var summary: String = "第 %d 席 · 【%s】%s  |  势力：%s  |  结局：%s%s" % [
				i + 1, sc_name, (" (%s年)" % yr if yr != "" else ""), fac_name, outcome, cheat_tag
			]
			if turns != "" or dt != "":
				summary += "\n耗时：%s 回合   时间：%s" % [turns if turns != "" else "-", dt if dt != "" else "-"]
			DialogBase.add_info(card, summary, InkTheme.INK_DEEP, 14)

	# Sub-tab 3: 68种唯一特技
	var s_scroll := ScrollContainer.new()
	s_scroll.name = "68种唯一特技"
	tabs.add_child(s_scroll)
	var s_v := VBoxContainer.new()
	s_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	s_v.add_theme_constant_override("separation", 5)
	s_scroll.add_child(s_v)
	for sk in data.get("skills", []):
		DialogBase.add_info(s_v, "【%s】(%s) %s" % [str(sk["name"]), str(sk["category"]), str(sk["summary"])], InkTheme.INK_TEXT, 13)

	# Sub-tab 4: 217位史实名将（左右分栏：左侧检索列表 + 右侧暗漆鎏金名将检视器）
	var o_wrap := HBoxContainer.new()
	o_wrap.name = "217位史实名将"
	o_wrap.add_theme_constant_override("separation", 12)
	tabs.add_child(o_wrap)

	var o_left := VBoxContainer.new()
	o_left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	o_left.size_flags_vertical = Control.SIZE_EXPAND_FILL
	o_left.add_theme_constant_override("separation", 8)
	o_wrap.add_child(o_left)

	var search_row := HBoxContainer.new()
	search_row.add_theme_constant_override("separation", 8)
	o_left.add_child(search_row)

	var s_lbl := Label.new()
	s_lbl.text = "检索："
	s_lbl.add_theme_font_override("font", InkTheme.get_font())
	search_row.add_child(s_lbl)

	var search_edit := LineEdit.new()
	search_edit.text = _officer_search_text
	search_edit.placeholder_text = "输入姓名、字号或特技名过滤（如：关羽、云长、神算）"
	search_edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	search_row.add_child(search_edit)

	var count_lbl := Label.new()
	count_lbl.add_theme_font_override("font", InkTheme.get_font())
	count_lbl.add_theme_color_override("font_color", InkTheme.INK_MUTED)
	search_row.add_child(count_lbl)

	var clear_b := Button.new()
	clear_b.text = "清空"
	search_row.add_child(clear_b)

	var off_list := ItemList.new()
	off_list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	off_list.size_flags_vertical = Control.SIZE_EXPAND_FILL
	off_list.custom_minimum_size = Vector2(380, 390)
	o_left.add_child(off_list)

	# 右侧暗漆鎏金名将检视器
	var insp_p := PanelContainer.new()
	insp_p.custom_minimum_size = Vector2(348, 0)
	insp_p.size_flags_vertical = Control.SIZE_EXPAND_FILL
	insp_p.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(8, 2, Color(0.11, 0.10, 0.09, 0.96)))
	o_wrap.add_child(insp_p)

	var insp_v := VBoxContainer.new()
	insp_v.add_theme_constant_override("separation", 10)
	insp_p.add_child(insp_v)

	var insp_top := HBoxContainer.new()
	insp_top.add_theme_constant_override("separation", 10)
	insp_v.add_child(insp_top)

	var insp_portrait := OfficerPortrait.new(Vector2(116, 144))
	insp_top.add_child(insp_portrait)

	var insp_radar := StatRadarView.new(Vector2(184, 144))
	insp_top.add_child(insp_radar)

	var insp_lbl := RichTextLabel.new()
	insp_lbl.bbcode_enabled = true
	insp_lbl.size_flags_vertical = Control.SIZE_EXPAND_FILL
	insp_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	insp_lbl.add_theme_font_size_override("normal_font_size", 14)
	insp_lbl.add_theme_color_override("default_color", InkTheme.IVORY_TEXT)
	insp_v.add_child(insp_lbl)

	var all_officers: Array = data.get("officers", [])
	var skills_by_id: Dictionary = data.get("skills_by_id", {})
	var facs_by_id: Dictionary = data.get("factions_by_id", {})

	var show_officer := func(o: Dictionary):
		if o.is_empty():
			insp_portrait.clear_officer()
			insp_radar.set_stats({}, {})
			insp_lbl.text = "未选择武将"
			return
		var sk_id: String = str(o.get("skill_id", ""))
		var sk_def: Dictionary = skills_by_id.get(sk_id, {})
		var sk_n: String = str(sk_def.get("name", "无"))
		var sk_sum: String = str(sk_def.get("summary", "无特殊效果"))
		var dfac_id: String = str(o.get("default_faction", "unaffiliated"))
		var fdef: Dictionary = facs_by_id.get(dfac_id, {})
		var fcol := Color(str(fdef.get("color", "#5a8da8")))
		var fname: String = str(fdef.get("name", "在野"))
		var courtesy: String = str(o.get("courtesy_name", ""))
		insp_portrait.set_officer(o, fcol, sk_n if sk_n != "无" else "")
		insp_radar.set_stats(o.get("stats", {}), o.get("aptitudes", {}))
		insp_lbl.text = "[color=#e5c878][font_size=18]%s[/font_size][/color]%s\n生卒：%d — %d 年  |  相性：%d\n默认归属：%s\n唯一特技：[color=#f0c954]【%s】[/color]\n[color=#d9cba8]%s[/color]" % [
			str(o.get("name", "")),
			("（字" + courtesy + "）" if courtesy != "" else ""),
			int(o.get("born", 0)), int(o.get("died", 0)),
			int(o.get("affinity_value", 75)),
			fname,
			sk_n,
			sk_sum
		]

	off_list.item_selected.connect(func(idx: int):
		var meta: Variant = off_list.get_item_metadata(idx)
		if meta is Dictionary:
			show_officer.call(meta as Dictionary)
	)

	var apply_filter := func(q: String):
		_officer_search_text = q
		var kw: String = q.strip_edges().to_lower()
		off_list.clear()
		var matched: int = 0
		for o in all_officers:
			var st: Dictionary = o.get("stats", {})
			var sk_n: String = str(skills_by_id.get(str(o.get("skill_id", "")), {}).get("name", "无"))
			var courtesy: String = str(o.get("courtesy_name", ""))
			var key_str: String = (str(o["name"]) + "|" + courtesy + "|" + sk_n).to_lower()
			if kw != "" and not key_str.contains(kw):
				continue
			var row_txt: String = "%s%s  统%d 武%d 智%d  [%s]" % [
				str(o["name"]), ("·" + courtesy if courtesy != "" else ""),
				int(st.get("leadership", 0)), int(st.get("might", 0)), int(st.get("intellect", 0)), sk_n
			]
			off_list.add_item(row_txt)
			off_list.set_item_metadata(matched, o)
			matched += 1
		count_lbl.text = "%d / %d" % [matched, all_officers.size()]
		if matched > 0:
			off_list.select(0)
			show_officer.call(off_list.get_item_metadata(0))
		else:
			show_officer.call({})

	search_edit.text_changed.connect(func(v: String): apply_filter.call(v))
	clear_b.pressed.connect(func():
		search_edit.text = ""
		apply_filter.call("")
	)
	apply_filter.call(_officer_search_text)

func _build_settings() -> void:
	var cfg: Dictionary = SaveManager.load_settings()
	var cb_sfx := CheckBox.new()
	cb_sfx.text = "启用本地程序化古风音效"
	cb_sfx.button_pressed = bool(cfg.get("sfx_enabled", true))
	cb_sfx.toggled.connect(func(v: bool):
		cfg["sfx_enabled"] = v
		SoundEngine.enabled = v
		SaveManager.save_settings(cfg)
	)
	body_vbox.add_child(cb_sfx)

	var vol_lbl := Label.new()
	vol_lbl.add_theme_font_override("font", InkTheme.get_font())
	vol_lbl.text = "音效音量：%d%%" % int(round(float(cfg.get("sfx_volume", 0.65)) * 100.0))
	body_vbox.add_child(vol_lbl)
	var vol := HSlider.new()
	vol.min_value = 0.0
	vol.max_value = 1.0
	vol.step = 0.05
	vol.value = float(cfg.get("sfx_volume", 0.65))
	vol.value_changed.connect(func(v: float):
		cfg["sfx_volume"] = v
		SoundEngine.volume = v
		vol_lbl.text = "音效音量：%d%%" % int(round(v * 100.0))
		SaveManager.save_settings(cfg)
	)
	body_vbox.add_child(vol)

	body_vbox.add_child(HSeparator.new())
	var cb_bgm := CheckBox.new()
	cb_bgm.text = "启用柔和古风背景音乐（五声音阶古筝循环）"
	cb_bgm.button_pressed = bool(cfg.get("bgm_enabled", true))
	cb_bgm.toggled.connect(func(v: bool):
		cfg["bgm_enabled"] = v
		SoundEngine.bgm_enabled = v
		SoundEngine.update_bgm_state()
		SaveManager.save_settings(cfg)
	)
	body_vbox.add_child(cb_bgm)

	var bvol_lbl := Label.new()
	bvol_lbl.add_theme_font_override("font", InkTheme.get_font())
	bvol_lbl.text = "背景音乐音量：%d%%" % int(round(float(cfg.get("bgm_volume", 0.28)) * 100.0))
	body_vbox.add_child(bvol_lbl)
	var bvol := HSlider.new()
	bvol.min_value = 0.0
	bvol.max_value = 1.0
	bvol.step = 0.04
	bvol.value = float(cfg.get("bgm_volume", 0.28))
	bvol.value_changed.connect(func(v: float):
		cfg["bgm_volume"] = v
		SoundEngine.bgm_volume = v
		bvol_lbl.text = "背景音乐音量：%d%%" % int(round(v * 100.0))
		SoundEngine.update_bgm_state()
		SaveManager.save_settings(cfg)
	)
	body_vbox.add_child(bvol)
	DialogBase.add_info(body_vbox, "渲染后端：Godot 4.8 GL Compatibility  |  便携目录：%s" % SaveManager.saves_dir, InkTheme.INK_MUTED, 13)
