class_name InkTheme
extends RefCounted

## 中国传统水墨宣纸主题（Windows 全中文 SystemFont 回退链，杜绝方块字）

const PAPER_BG      := Color("#efe6d2")
const PAPER_PANEL   := Color("#f7f1e3")
const PAPER_DARK    := Color("#e2d4b7")
const INK_DEEP      := Color("#221e1a")
const INK_TEXT      := Color("#2f2923")
const INK_MUTED     := Color("#665c4e")
const INK_BORDER    := Color("#8c7b61")
const CINNABAR      := Color("#9e3328")
const CINNABAR_HOV  := Color("#b83e31")
const FLAME         := Color("#d95328")
const JADE          := Color("#3c6e63")
const JADE_HOV      := Color("#4c8679")
const GOLD          := Color("#b68b38")
const GOLD_HOV      := Color("#cc9f45")
const AMBER_BG      := Color("#f3e3bd")
const SHADOW_COLOR  := Color(0.08, 0.06, 0.04, 0.28)

static var _cached_font: SystemFont = null
static var _cached_theme: Theme = null

static func get_font() -> Font:
	if _cached_font == null:
		_cached_font = SystemFont.new()
		_cached_font.font_names = PackedStringArray(["KaiTi", "STKaiti", "Noto Serif SC", "SimSun", "Microsoft YaHei"])
		_cached_font.allow_system_fallback = true
		_cached_font.antialiasing = TextServer.FONT_ANTIALIASING_GRAY
	return _cached_font

static func make_panel_style(bg: Color = PAPER_PANEL, border: Color = INK_BORDER, border_w: int = 2, radius: int = 6) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(border_w)
	sb.set_corner_radius_all(radius)
	sb.shadow_color = SHADOW_COLOR
	sb.shadow_size = 6
	sb.shadow_offset = Vector2(0, 2)
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	return sb

static func make_button_style(bg: Color, border: Color, text_col: Color = PAPER_PANEL) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(4)
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 6
	sb.content_margin_bottom = 6
	return sb

static func make_progress_style(bg: Color, border: Color = INK_BORDER, radius: int = 3) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(radius)
	return sb

static func build_theme() -> Theme:
	if _cached_theme != null:
		return _cached_theme
	var t := Theme.new()
	var font := get_font()
	t.default_font = font
	t.default_font_size = 15

	# Label
	t.set_color("font_color", "Label", INK_TEXT)
	t.set_font("font", "Label", font)

	# PanelContainer
	t.set_stylebox("panel", "PanelContainer", make_panel_style(PAPER_PANEL, INK_BORDER, 2, 6))

	# Button
	t.set_font("font", "Button", font)
	t.set_stylebox("normal", "Button", make_button_style(PAPER_DARK, INK_BORDER))
	t.set_stylebox("hover", "Button", make_button_style(Color("#d8c5a1"), INK_DEEP))
	t.set_stylebox("pressed", "Button", make_button_style(Color("#c9b086"), INK_DEEP))
	t.set_stylebox("disabled", "Button", make_button_style(Color("#e8e1d3"), Color("#b8ad9b")))
	t.set_color("font_color", "Button", INK_DEEP)
	t.set_color("font_hover_color", "Button", INK_DEEP)
	t.set_color("font_pressed_color", "Button", INK_DEEP)
	t.set_color("font_disabled_color", "Button", Color("#9a9080"))

	# OptionButton
	t.set_font("font", "OptionButton", font)
	t.set_color("font_color", "OptionButton", INK_DEEP)
	t.set_color("font_hover_color", "OptionButton", INK_DEEP)
	t.set_color("font_pressed_color", "OptionButton", INK_DEEP)

	# LineEdit / TextEdit
	t.set_font("font", "LineEdit", font)
	var edit_sb := make_panel_style(Color("#fcf9f2"), INK_BORDER, 1, 3)
	edit_sb.shadow_size = 0
	t.set_stylebox("normal", "LineEdit", edit_sb)
	var edit_focus := make_panel_style(Color("#fffdf8"), CINNABAR, 1, 3)
	edit_focus.shadow_size = 0
	t.set_stylebox("focus", "LineEdit", edit_focus)
	t.set_color("font_color", "LineEdit", INK_DEEP)
	t.set_color("font_placeholder_color", "LineEdit", INK_MUTED)
	t.set_color("caret_color", "LineEdit", CINNABAR)

	# PopupMenu
	t.set_font("font", "PopupMenu", font)
	t.set_stylebox("panel", "PopupMenu", make_panel_style(PAPER_PANEL, INK_BORDER, 2, 4))
	t.set_color("font_color", "PopupMenu", INK_DEEP)
	t.set_color("font_hover_color", "PopupMenu", PAPER_PANEL)
	t.set_stylebox("hover", "PopupMenu", make_button_style(JADE, JADE))

	# ItemList
	t.set_font("font", "ItemList", font)
	t.set_stylebox("panel", "ItemList", make_panel_style(Color("#faf5e8"), INK_BORDER, 1, 4))
	t.set_color("font_color", "ItemList", INK_DEEP)
	t.set_color("font_selected_color", "ItemList", PAPER_PANEL)
	t.set_stylebox("selected", "ItemList", make_button_style(JADE, JADE))
	t.set_stylebox("selected_focus", "ItemList", make_button_style(CINNABAR, CINNABAR))

	# TabContainer
	t.set_font("font", "TabContainer", font)
	t.set_stylebox("panel", "TabContainer", make_panel_style(PAPER_PANEL, INK_BORDER, 1, 4))
	t.set_stylebox("tab_selected", "TabContainer", make_button_style(CINNABAR, INK_DEEP))
	t.set_stylebox("tab_unselected", "TabContainer", make_button_style(PAPER_DARK, INK_BORDER))
	t.set_stylebox("tab_hovered", "TabContainer", make_button_style(Color("#d5c09b"), INK_BORDER))
	t.set_color("font_selected_color", "TabContainer", PAPER_PANEL)
	t.set_color("font_unselected_color", "TabContainer", INK_DEEP)

	# RichTextLabel
	t.set_font("normal_font", "RichTextLabel", font)
	t.set_color("default_color", "RichTextLabel", INK_TEXT)

	# CheckBox
	t.set_font("font", "CheckBox", font)
	t.set_color("font_color", "CheckBox", INK_DEEP)
	t.set_color("font_hover_color", "CheckBox", INK_DEEP)

	# ProgressBar
	t.set_font("font", "ProgressBar", font)
	t.set_stylebox("background", "ProgressBar", make_progress_style(PAPER_DARK, INK_BORDER, 3))
	t.set_stylebox("fill", "ProgressBar", make_progress_style(JADE, INK_DEEP, 3))
	t.set_color("font_color", "ProgressBar", INK_DEEP)

	_cached_theme = t
	return t

static func style_primary_button(btn: Button) -> void:
	btn.add_theme_font_override("font", get_font())
	btn.add_theme_stylebox_override("normal", make_button_style(CINNABAR, Color("#6e1f17")))
	btn.add_theme_stylebox_override("hover", make_button_style(CINNABAR_HOV, Color("#6e1f17")))
	btn.add_theme_stylebox_override("pressed", make_button_style(Color("#80261d"), Color("#52150f")))
	btn.add_theme_color_override("font_color", PAPER_PANEL)
	btn.add_theme_color_override("font_hover_color", Color.WHITE)
	btn.add_theme_color_override("font_pressed_color", PAPER_PANEL)

static func style_jade_button(btn: Button) -> void:
	btn.add_theme_font_override("font", get_font())
	btn.add_theme_stylebox_override("normal", make_button_style(JADE, Color("#274941")))
	btn.add_theme_stylebox_override("hover", make_button_style(JADE_HOV, Color("#274941")))
	btn.add_theme_stylebox_override("pressed", make_button_style(Color("#2d574d"), Color("#1e3832")))
	btn.add_theme_color_override("font_color", PAPER_PANEL)
	btn.add_theme_color_override("font_hover_color", Color.WHITE)
	btn.add_theme_color_override("font_pressed_color", PAPER_PANEL)

static func style_gold_button(btn: Button) -> void:
	btn.add_theme_font_override("font", get_font())
	btn.add_theme_stylebox_override("normal", make_button_style(GOLD, Color("#73561c")))
	btn.add_theme_stylebox_override("hover", make_button_style(GOLD_HOV, Color("#73561c")))
	btn.add_theme_stylebox_override("pressed", make_button_style(Color("#947028"), Color("#574115")))
	btn.add_theme_color_override("font_color", PAPER_PANEL)
	btn.add_theme_color_override("font_hover_color", Color.WHITE)
	btn.add_theme_color_override("font_pressed_color", PAPER_PANEL)

static func style_bonus_plot_button(btn: Button) -> void:
	btn.add_theme_font_override("font", get_font())
	btn.add_theme_stylebox_override("normal", make_button_style(AMBER_BG, GOLD))
	btn.add_theme_stylebox_override("hover", make_button_style(Color("#ecd398"), Color("#8c6a24")))
	btn.add_theme_stylebox_override("pressed", make_button_style(Color("#e0c27d"), Color("#73561c")))
	btn.add_theme_color_override("font_color", INK_DEEP)
	btn.add_theme_color_override("font_hover_color", INK_DEEP)
	btn.add_theme_color_override("font_pressed_color", INK_DEEP)
