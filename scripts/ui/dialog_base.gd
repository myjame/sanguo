class_name DialogBase
extends ColorRect

## 宣纸水墨居中弹窗基类（点击遮罩外侧或按关闭按钮可退出）

signal closed

var title_label: Label
var body_vbox: VBoxContainer
var panel: PanelContainer
var _center: CenterContainer

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	if _center != null:
		_center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

func _init(title_text: String = "", width: float = 820.0, height: float = 560.0) -> void:
	color = Color(0.08, 0.06, 0.04, 0.56)
	mouse_filter = Control.MOUSE_FILTER_STOP

	_center = CenterContainer.new()
	add_child(_center)
	_center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	panel = PanelContainer.new()
	panel.custom_minimum_size = Vector2(width, height)
	panel.add_theme_stylebox_override("panel", InkTheme.make_panel_style(InkTheme.PAPER_PANEL, InkTheme.INK_DEEP, 2, 8))
	_center.add_child(panel)

	var outer := VBoxContainer.new()
	outer.add_theme_constant_override("separation", 10)
	panel.add_child(outer)

	var header := HBoxContainer.new()
	outer.add_child(header)

	var seal := Label.new()
	seal.text = "印"
	seal.add_theme_color_override("font_color", InkTheme.CINNABAR)
	seal.add_theme_font_size_override("font_size", 18)
	header.add_child(seal)

	title_label = Label.new()
	title_label.text = title_text
	title_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title_label.add_theme_font_size_override("font_size", 22)
	title_label.add_theme_color_override("font_color", InkTheme.INK_DEEP)
	header.add_child(title_label)

	var close_btn := Button.new()
	close_btn.text = "关闭 (Esc)"
	close_btn.pressed.connect(func():
		SoundEngine.play("click")
		closed.emit()
		queue_free()
	)
	header.add_child(close_btn)

	var sep := HSeparator.new()
	outer.add_child(sep)

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	outer.add_child(scroll)

	body_vbox = VBoxContainer.new()
	body_vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	body_vbox.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body_vbox.add_theme_constant_override("separation", 8)
	scroll.add_child(body_vbox)

static func add_info(parent: Node, text: String, col: Color = InkTheme.INK_TEXT, font_sz: int = 15) -> Label:
	var l := Label.new()
	l.text = text
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.add_theme_color_override("font_color", col)
	l.add_theme_font_size_override("font_size", font_sz)
	parent.add_child(l)
	return l
