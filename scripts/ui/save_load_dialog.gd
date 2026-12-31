class_name SaveLoadDialog
extends DialogBase

## 22槽位便携存档管理 / 群英宝鉴百科与功勋 / 系统设置 弹窗

signal save_requested(slot: String)
signal load_requested(slot: String)

var mode: String # "save" | "codex" | "settings"
var data: Dictionary

func _init(p_mode: String, p_data: Dictionary) -> void:
	mode = p_mode
	data = p_data
	var title := "便携本地存档管理（22槽位）" if mode == "save" else ("群英宝鉴 · 功勋殿" if mode == "codex" else "系统设置")
	super._init(title, 860.0, 580.0)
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

func _build_saves() -> void:
	DialogBase.add_info(body_vbox, "当前便携存档目录：%s（%s）" % [SaveManager.saves_dir, "绿色便携模式" if SaveManager.is_portable else "系统回退目录"], InkTheme.JADE, 14)
	for info in SaveManager.list_slots():
		var slot := str(info["slot"])
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		body_vbox.add_child(row)
		var lbl := Label.new()
		if bool(info.get("empty", false)):
			lbl.text = "[%s] —— 空 ——" % slot
		else:
			var tag := " [神策]" if bool(info.get("cheat_used", false)) else ""
			lbl.text = "[%s] %s · %d年%d月 · %s%s (%s)" % [slot, str(info.get("scenario_name", "")), int(info.get("year", 0)), int(info.get("month", 0)), str(info.get("player_faction", "")), tag, str(info.get("saved_at", ""))]
		lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(lbl)

		var sb := Button.new()
		sb.text = "保存"
		sb.pressed.connect(func():
			save_requested.emit(slot)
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
	tabs.custom_minimum_size = Vector2(0, 460)
	body_vbox.add_child(tabs)

	var a_v := VBoxContainer.new()
	a_v.name = "功勋殿 (14项)"
	tabs.add_child(a_v)
	var store := SaveManager.load_achievements()
	var unlocked: Dictionary = store.get("unlocked", {})
	for ach in data.get("achievements", []):
		var got := unlocked.has(str(ach["id"]))
		DialogBase.add_info(a_v, "%s [%s] %s — %s" % ["★" if got else "☆", ach["glyph"], ach["title"], ach["description"]], InkTheme.CINNABAR if got else InkTheme.INK_MUTED, 14)

	var s_v := VBoxContainer.new()
	s_v.name = "68种唯一特技"
	tabs.add_child(s_v)
	for sk in data.get("skills", []):
		DialogBase.add_info(s_v, "【%s】(%s) %s" % [sk["name"], sk["category"], sk["summary"]], InkTheme.INK_TEXT, 13)

	var o_v := VBoxContainer.new()
	o_v.name = "217位史实名将"
	tabs.add_child(o_v)
	for o in data.get("officers", []):
		var st: Dictionary = o["stats"]
		var sk_n := str(data["skills_by_id"].get(str(o.get("skill_id", "")), {}).get("name", "无"))
		DialogBase.add_info(o_v, "%s  统%d 武%d 智%d 政%d 魅%d  [%s]" % [o["name"], int(st["leadership"]), int(st["might"]), int(st["intellect"]), int(st["politics"]), int(st["charisma"]), sk_n], InkTheme.INK_TEXT, 13)

func _build_settings() -> void:
	var cfg := SaveManager.load_settings()
	var cb_sfx := CheckBox.new()
	cb_sfx.text = "启用本地程序化古风音效"
	cb_sfx.button_pressed = bool(cfg.get("sfx_enabled", true))
	cb_sfx.toggled.connect(func(v):
		cfg["sfx_enabled"] = v
		SoundEngine.enabled = v
		SaveManager.save_settings(cfg)
	)
	body_vbox.add_child(cb_sfx)

	var vol_lbl := Label.new()
	vol_lbl.text = "音效音量：%d%%" % int(round(float(cfg.get("sfx_volume", 0.65)) * 100.0))
	body_vbox.add_child(vol_lbl)
	var vol := HSlider.new()
	vol.min_value = 0.0
	vol.max_value = 1.0
	vol.step = 0.05
	vol.value = float(cfg.get("sfx_volume", 0.65))
	vol.value_changed.connect(func(v):
		cfg["sfx_volume"] = v
		SoundEngine.volume = v
		vol_lbl.text = "音效音量：%d%%" % int(round(v * 100.0))
		SaveManager.save_settings(cfg)
	)
	body_vbox.add_child(vol)
	DialogBase.add_info(body_vbox, "渲染后端：Godot 4.8 GL Compatibility  |  便携目录：%s" % SaveManager.saves_dir, InkTheme.INK_MUTED, 13)
