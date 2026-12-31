class_name HexCommandMenu
extends Control

## RTK11 PK 经典悬浮暗漆鎏金层级指令菜单（锚定在都市/部队旁，支持一级分类 + 右侧展开二级子菜单）

signal command_selected(cmd_id: String)
signal dismissed

var _main_panel: PanelContainer
var _sub_panel: PanelContainer
var _main_vbox: VBoxContainer
var _sub_vbox: VBoxContainer
var _anchor_pos: Vector2 = Vector2.ZERO
var _items: Array = []
var _open_sub_idx: int = -1

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

func show_menu(anchor_screen_pos: Vector2, title_text: String, items: Array) -> void:
	_anchor_pos = anchor_screen_pos
	_items = items
	_open_sub_idx = -1
	_rebuild_panels(title_text)
	visible = true

func hide_menu() -> void:
	visible = false
	_open_sub_idx = -1
	if _sub_panel != null:
		_sub_panel.visible = false

func _rebuild_panels(title_text: String) -> void:
	for c in get_children():
		c.queue_free()
	_main_panel = PanelContainer.new()
	_main_panel.custom_minimum_size = Vector2(168, 0)
	var sb := InkTheme.make_lacquer_panel(6, 2, Color(0.11, 0.10, 0.09, 0.95))
	sb.content_margin_left = 8
	sb.content_margin_right = 8
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	_main_panel.add_theme_stylebox_override("panel", sb)
	add_child(_main_panel)

	_main_vbox = VBoxContainer.new()
	_main_vbox.add_theme_constant_override("separation", 4)
	_main_panel.add_child(_main_vbox)

	if title_text != "":
		var tl := Label.new()
		tl.text = title_text
		tl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		tl.add_theme_font_size_override("font_size", 14)
		tl.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
		_main_vbox.add_child(tl)
		var sep := HSeparator.new()
		_main_vbox.add_child(sep)

	for i in range(_items.size()):
		var it: Dictionary = _items[i]
		var has_sub: bool = it.has("children") and (it["children"] as Array).size() > 0
		var b := Button.new()
		b.text = str(it.get("label", "")) + ("  ▸" if has_sub else "")
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		b.custom_minimum_size = Vector2(150, 32)
		b.add_theme_font_size_override("font_size", 13)
		b.disabled = bool(it.get("disabled", false))
		if bool(it.get("accent", false)):
			InkTheme.style_lacquer_accent_button(b)
		else:
			InkTheme.style_lacquer_button(b)
		var idx: int = i
		var cid: String = str(it.get("id", ""))
		if has_sub:
			b.pressed.connect(func():
				SoundEngine.play("click")
				_open_submenu(idx)
			)
			b.mouse_entered.connect(func(): _open_submenu(idx))
		else:
			b.pressed.connect(func():
				SoundEngine.play("click")
				hide_menu()
				command_selected.emit(cid)
			)
		_main_vbox.add_child(b)

	_sub_panel = PanelContainer.new()
	_sub_panel.custom_minimum_size = Vector2(196, 0)
	_sub_panel.add_theme_stylebox_override("panel", sb)
	_sub_panel.visible = false
	add_child(_sub_panel)
	_sub_vbox = VBoxContainer.new()
	_sub_vbox.add_theme_constant_override("separation", 4)
	_sub_panel.add_child(_sub_vbox)

	call_deferred("_position_panels")

func _open_submenu(idx: int) -> void:
	if idx < 0 or idx >= _items.size():
		return
	var children: Array = _items[idx].get("children", [])
	if children.is_empty():
		_sub_panel.visible = false
		return
	_open_sub_idx = idx
	for c in _sub_vbox.get_children():
		c.queue_free()
	var sub_title := Label.new()
	sub_title.text = str(_items[idx].get("label", ""))
	sub_title.add_theme_font_size_override("font_size", 13)
	sub_title.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	_sub_vbox.add_child(sub_title)
	for ch in children:
		var cb := Button.new()
		cb.text = str(ch.get("label", ""))
		cb.alignment = HORIZONTAL_ALIGNMENT_LEFT
		cb.custom_minimum_size = Vector2(180, 31)
		cb.add_theme_font_size_override("font_size", 13)
		cb.disabled = bool(ch.get("disabled", false))
		cb.tooltip_text = str(ch.get("hint", ""))
		if bool(ch.get("accent", false)):
			InkTheme.style_lacquer_accent_button(cb)
		else:
			InkTheme.style_lacquer_button(cb)
		var cid: String = str(ch.get("id", ""))
		cb.pressed.connect(func():
			SoundEngine.play("click")
			hide_menu()
			command_selected.emit(cid)
		)
		_sub_vbox.add_child(cb)
	_sub_panel.visible = true
	call_deferred("_position_subpanel")

func _position_panels() -> void:
	if _main_panel == null or not is_instance_valid(_main_panel):
		return
	var vp: Vector2 = size if size.x > 100.0 else Vector2(1440, 860)
	var ms: Vector2 = _main_panel.get_combined_minimum_size()
	var px: float = clampf(_anchor_pos.x + 28.0, 14.0, maxf(14.0, vp.x - ms.x - 220.0))
	var py: float = clampf(_anchor_pos.y - ms.y * 0.4, 96.0, maxf(96.0, vp.y - ms.y - 24.0))
	_main_panel.position = Vector2(px, py)
	_position_subpanel()

func _position_subpanel() -> void:
	if _sub_panel == null or not is_instance_valid(_sub_panel) or not _sub_panel.visible:
		return
	var vp: Vector2 = size if size.x > 100.0 else Vector2(1440, 860)
	var ms: Vector2 = _main_panel.get_combined_minimum_size()
	var ss: Vector2 = _sub_panel.get_combined_minimum_size()
	var sx: float = _main_panel.position.x + ms.x + 6.0
	if sx + ss.x > vp.x - 14.0:
		sx = maxf(14.0, _main_panel.position.x - ss.x - 6.0)
	var sy: float = clampf(_main_panel.position.y + float(maxi(0, _open_sub_idx)) * 26.0, 96.0, maxf(96.0, vp.y - ss.y - 20.0))
	_sub_panel.position = Vector2(sx, sy)
