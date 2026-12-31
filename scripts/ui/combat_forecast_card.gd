class_name CombatForecastCard
extends PanelContainer

## 战斗/战法悬停预测浮卡（实时显示预计敌损、反击损、耐久损、兵种克制、会心暴击与战法特效）

var _lbl: RichTextLabel

func _init() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	visible = false
	custom_minimum_size = Vector2(276, 0)
	size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	var sb := InkTheme.make_lacquer_panel(6, 2, Color(0.11, 0.09, 0.08, 0.96))
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	add_theme_stylebox_override("panel", sb)

	_lbl = RichTextLabel.new()
	_lbl.bbcode_enabled = true
	_lbl.fit_content = true
	_lbl.scroll_active = false
	_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_lbl.custom_minimum_size = Vector2(252, 0)
	_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_lbl.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_lbl.add_theme_font_size_override("normal_font_size", 13)
	_lbl.add_theme_color_override("default_color", InkTheme.IVORY_TEXT)
	add_child(_lbl)

func show_forecast(forecast: Dictionary, screen_pos: Vector2, vp_size: Vector2) -> void:
	if not bool(forecast.get("valid", false)):
		visible = false
		return
	var crit_tag := "  [color=#f0c954]★ 会心必暴击![/color]" if bool(forecast.get("crit", false)) else ""
	var txt := "[color=#e5c878]⚔ %s · %s (适性%s)[/color]%s\n" % [
		str(forecast.get("attacker_name", "")), str(forecast.get("tactic_name", "")),
		str(forecast.get("aptitude", "B")), crit_tag
	]
	txt += "目标：%s\n" % str(forecast.get("defender_name", ""))
	txt += "预计敌损：[color=#ff7a66]-%d[/color]   预计反击：[color=#f2c97d]-%d[/color]\n" % [
		int(forecast.get("est_damage", 0)), int(forecast.get("est_counter", 0))
	]
	if int(forecast.get("est_dur_damage", 0)) > 0:
		txt += "预计耐久：[color=#e5c878]-%d[/color]\n" % int(forecast.get("est_dur_damage", 0))
	var cl := str(forecast.get("counter_label", ""))
	if cl != "":
		txt += "[color=#6ec9b8]%s[/color]  " % cl
	var en := str(forecast.get("effect_note", ""))
	if en != "":
		txt += "[color=#d9cba8]%s[/color]" % en
	_lbl.text = txt
	visible = true
	size = Vector2(276, 0)
	reset_size()
	var est_sz := Vector2(276.0, maxf(108.0, get_combined_minimum_size().y))
	var px: float = clampf(screen_pos.x + 24.0, 12.0, maxf(12.0, vp_size.x - est_sz.x - 16.0))
	var py: float = clampf(screen_pos.y - est_sz.y - 14.0, 98.0, maxf(98.0, vp_size.y - est_sz.y - 20.0))
	position = Vector2(px, py)
	call_deferred("_refit_pos", screen_pos, vp_size)

func _refit_pos(screen_pos: Vector2, vp_size: Vector2) -> void:
	if not visible:
		return
	size = Vector2(276, 0)
	reset_size()
	var sz := Vector2(maxf(276.0, size.x), maxf(96.0, size.y))
	var px: float = clampf(screen_pos.x + 24.0, 12.0, maxf(12.0, vp_size.x - sz.x - 16.0))
	var py: float = clampf(screen_pos.y - sz.y - 14.0, 98.0, maxf(98.0, vp_size.y - sz.y - 20.0))
	position = Vector2(px, py)
