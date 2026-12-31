class_name DebateDialog
extends DialogBase

## 交互式文臣舌战弹窗（水墨议事殿画布、竹简长案、话题灯笼、狂怒红焰、辩词冲击波）

signal debate_finished

var state: Dictionary
var _arena: DebateArenaCanvas
var _info: Label
var _p_portrait: OfficerPortrait
var _e_portrait: OfficerPortrait
var _p_lbl: Label
var _e_lbl: Label
var _p_bar: ProgressBar
var _e_bar: ProgressBar
var _log_box: RichTextLabel
var _card_row: HBoxContainer

## 水墨议事殿动态画布（竹简长案 + 左右文臣剪影朱印 + 话题灯笼 + 狂怒红焰 + 辩词冲击波）
class DebateArenaCanvas extends Control:
	var player_name: String = ""
	var enemy_name: String = ""
	var player_int: int = 80
	var enemy_int: int = 80
	var player_hp: int = 100
	var enemy_hp: int = 100
	var player_rage: int = 0
	var enemy_rage: int = 0
	var topic: String = "道理"
	var wave_timer: float = 0.0
	var wave_duration: float = 0.50
	var wave_text: String = ""
	var wave_is_special: bool = false
	var anim_time: float = 0.0
	var finished: bool = false
	var winner: String = ""

	func _init() -> void:
		custom_minimum_size = Vector2(0, 165)
		size_flags_horizontal = Control.SIZE_EXPAND_FILL

	func sync_debate(d: Dictionary, trigger_wave: bool = false, p_wave_text: String = "", p_special: bool = false) -> void:
		if d.is_empty():
			return
		player_name = str(d.get("player_name", ""))
		enemy_name = str(d.get("enemy_name", ""))
		player_int = int(d.get("player_int", 0))
		enemy_int = int(d.get("enemy_int", 0))
		player_hp = int(d.get("player_hp", 100))
		enemy_hp = int(d.get("enemy_hp", 100))
		player_rage = int(d.get("player_rage", 0))
		enemy_rage = int(d.get("enemy_rage", 0))
		topic = str(d.get("topic", "道理"))
		finished = bool(d.get("finished", false))
		winner = str(d.get("winner", ""))
		if trigger_wave:
			wave_timer = wave_duration
			wave_text = p_wave_text
			wave_is_special = p_special
		queue_redraw()

	func _process(delta: float) -> void:
		anim_time += delta
		var need_redraw: bool = false
		if wave_timer > 0.0:
			wave_timer = maxf(0.0, wave_timer - delta)
			need_redraw = true
		# Animate flickering rage flames & gentle lantern sway
		if player_rage >= 2 or enemy_rage >= 2:
			need_redraw = true
		if need_redraw:
			queue_redraw()

	func _draw() -> void:
		var w: float = maxf(size.x, 420.0)
		var h: float = maxf(size.y, 165.0)
		var font: Font = InkTheme.get_font()
		var wp: float = clampf(wave_timer / wave_duration, 0.0, 1.0)

		# 1. Council hall backdrop (议事殿宣纸与梁柱)
		draw_rect(Rect2(0, 0, w, h), Color("#f2e8d4"), true)
		draw_rect(Rect2(0, 0, w, 26), Color("#463b2f"), true) # top beam
		draw_line(Vector2(0, 26), Vector2(w, 26), InkTheme.GOLD, 1.5)
		# Side pillars
		draw_rect(Rect2(8, 26, 12, h - 26), Color("#59493a"), true)
		draw_rect(Rect2(w - 20, 26, 12, h - 26), Color("#59493a"), true)
		# Subtle inner screen frame
		draw_rect(Rect2(w * 0.16, 36, w * 0.68, h - 78), Color("#ebe0c6"), true)
		draw_rect(Rect2(w * 0.16, 36, w * 0.68, h - 78), InkTheme.INK_BORDER, false, 1.0)

		# 2. Central hanging Topic Lantern (当前话题灯笼)
		var topic_col: Color = InkTheme.JADE
		if topic == "时事":
			topic_col = InkTheme.CINNABAR
		elif topic == "故事":
			topic_col = InkTheme.GOLD
		var lx: float = w * 0.5
		var sway: float = sin(anim_time * 2.2) * 2.5
		draw_line(Vector2(lx, 26), Vector2(lx + sway, 46), InkTheme.INK_DEEP, 2.0)
		# Lantern glow
		draw_circle(Vector2(lx + sway, 68), 32.0, Color(topic_col.r, topic_col.g, topic_col.b, 0.16))
		# Lantern body
		draw_rect(Rect2(lx + sway - 28, 48, 56, 38), topic_col, true)
		draw_rect(Rect2(lx + sway - 28, 48, 56, 38), InkTheme.INK_DEEP, false, 1.5)
		draw_rect(Rect2(lx + sway - 18, 45, 36, 5), InkTheme.INK_DEEP, true)
		draw_rect(Rect2(lx + sway - 18, 84, 36, 5), InkTheme.INK_DEEP, true)
		draw_string(font, Vector2(lx + sway - 26, 73), topic, HORIZONTAL_ALIGNMENT_CENTER, 52, 18, InkTheme.PAPER_PANEL)
		draw_string(font, Vector2(lx - 45, 102), "当前话题", HORIZONTAL_ALIGNMENT_CENTER, 90, 11, InkTheme.INK_MUTED)

		# 3. Rage aura flames behind debaters (when rage >= 2)
		var left_x: float = w * 0.24
		var right_x: float = w * 0.76
		var base_y: float = h - 38.0
		if player_rage >= 2:
			_draw_rage_flames(Vector2(left_x, base_y), player_rage)
		if enemy_rage >= 2:
			_draw_rage_flames(Vector2(right_x, base_y), enemy_rage)

		# 4. Left & Right robed strategist silhouettes (文臣剪影)
		_draw_strategist(Vector2(left_x, base_y), 1.0, InkTheme.JADE)
		_draw_strategist(Vector2(right_x, base_y), -1.0, InkTheme.CINNABAR)

		# 5. Bamboo-slip long council table (竹简长案)
		var tbl_y: float = h - 38.0
		draw_rect(Rect2(w * 0.10, tbl_y, w * 0.80, 10), Color("#7d6241"), true)
		draw_rect(Rect2(w * 0.10, tbl_y + 10, w * 0.80, 22), Color("#5c462e"), true)
		draw_rect(Rect2(w * 0.10, tbl_y, w * 0.80, 32), InkTheme.INK_DEEP, false, 1.5)
		# Bamboo slip strips resting on table
		for bx in [w * 0.36, w * 0.44, w * 0.56, w * 0.64]:
			draw_rect(Rect2(bx - 16, tbl_y - 5, 32, 8), Color("#d7bc84"), true)
			for si in range(5):
				var sx: float = bx - 12 + float(si) * 6.0
				draw_line(Vector2(sx, tbl_y - 5), Vector2(sx, tbl_y + 3), InkTheme.INK_BORDER, 1.0)

		# 6. Name朱印 seals & rage pips
		_draw_name_seal(Vector2(34, 42), player_name, player_int, player_rage, InkTheme.JADE, true, font)
		_draw_name_seal(Vector2(w - 174, 42), enemy_name, enemy_int, enemy_rage, InkTheme.CINNABAR, false, font)

		# 7. Argument shockwave animation when card is played
		if wp > 0.0:
			var prog: float = 1.0 - wp
			var src_x: float = left_x + 36.0
			var dst_x: float = right_x - 36.0
			var cur_x: float = lerpf(src_x, dst_x, prog)
			var wave_y: float = base_y - 44.0
			var w_col: Color = Color(InkTheme.CINNABAR.r, InkTheme.CINNABAR.g, InkTheme.CINNABAR.b, wp) if wave_is_special else Color(topic_col.r, topic_col.g, topic_col.b, wp)
			for r_i in range(3):
				var rad: float = 16.0 + float(r_i) * 14.0 + prog * 22.0
				draw_arc(Vector2(cur_x, wave_y), rad, -PI * 0.42, PI * 0.42, 16, w_col, 4.0 * wp + 1.5, true)
			if wave_text != "":
				var lift: float = prog * 14.0
				var fsz: int = 30 if wave_is_special else 24
				var pos := Vector2(w * 0.5 - 130.0, wave_y - 12.0 - lift)
				var alpha: float = minf(1.0, wp * 1.9)
				draw_string_outline(font, pos, wave_text, HORIZONTAL_ALIGNMENT_CENTER, 260.0, fsz, 5, Color(1.0, 0.96, 0.88, alpha))
				draw_string(font, pos, wave_text, HORIZONTAL_ALIGNMENT_CENTER, 260.0, fsz, Color(w_col.r, w_col.g, w_col.b, alpha))

		if finished:
			var msg: String = "舌战大捷！" if winner == "player" else "舌战惜败！"
			var mcol: Color = InkTheme.JADE if winner == "player" else InkTheme.CINNABAR
			draw_rect(Rect2(w * 0.5 - 105, h * 0.5 - 22, 210, 42), Color(0.97, 0.94, 0.87, 0.94), true)
			draw_rect(Rect2(w * 0.5 - 105, h * 0.5 - 22, 210, 42), mcol, false, 2.0)
			draw_string(font, Vector2(w * 0.5 - 95, h * 0.5 + 7), msg, HORIZONTAL_ALIGNMENT_CENTER, 190, 22, mcol)

		draw_rect(Rect2(1, 1, w - 2, h - 2), InkTheme.INK_BORDER, false, 1.5)

	func _draw_rage_flames(base: Vector2, rage: int) -> void:
		var count: int = 7 if rage >= 3 else 5
		var height_base: float = 82.0 if rage >= 3 else 62.0
		for i in range(count):
			var ox: float = (float(i) - float(count - 1) * 0.5) * 11.0
			var flicker: float = sin(anim_time * 12.0 + float(i) * 1.7) * 9.0
			var tip_y: float = -height_base - flicker - (10.0 if i % 2 == 0 else 0.0)
			var col: Color = Color(0.86, 0.24, 0.14, 0.48 if rage >= 3 else 0.34)
			var pts := PackedVector2Array([
				base + Vector2(ox - 10, 0),
				base + Vector2(ox + flicker * 0.35, tip_y),
				base + Vector2(ox + 10, 0),
			])
			draw_colored_polygon(pts, col)
			var inner := PackedVector2Array([
				base + Vector2(ox - 5, 0),
				base + Vector2(ox + flicker * 0.2, tip_y * 0.6),
				base + Vector2(ox + 5, 0),
			])
			draw_colored_polygon(inner, Color(0.98, 0.72, 0.24, 0.42))

	func _draw_strategist(foot: Vector2, facing: float, robe_col: Color) -> void:
		var p := func(x: float, y: float) -> Vector2:
			return foot + Vector2(x * facing, y)
		# Scholar robe
		var robe := PackedVector2Array([
			p.call(-22, 0), p.call(-16, -42), p.call(14, -42), p.call(24, 0)
		])
		draw_colored_polygon(robe, Color("#2b2622"))
		# Inner sash trim
		var sash := PackedVector2Array([
			p.call(-6, -42), p.call(6, -42), p.call(10, 0), p.call(-2, 0)
		])
		draw_colored_polygon(sash, robe_col)
		# Head & scholar cap (冠)
		draw_circle(p.call(0, -52), 10.0, Color("#2b2622"))
		var cap := PackedVector2Array([
			p.call(-10, -58), p.call(-12, -68), p.call(8, -68), p.call(10, -58)
		])
		draw_colored_polygon(cap, Color("#1f1b18"))
		# Feather fan / scroll held forward
		draw_line(p.call(12, -30), p.call(30, -44), InkTheme.PAPER_PANEL, 2.5)
		var fan := PackedVector2Array([
			p.call(22, -46), p.call(36, -54), p.call(34, -36)
		])
		draw_colored_polygon(fan, InkTheme.PAPER_PANEL)

	func _draw_name_seal(pos: Vector2, cname: String, intel: int, rage: int, col: Color, is_left: bool, font: Font) -> void:
		var seal_x: float = pos.x if is_left else pos.x + 112.0
		var glyph: String = cname.substr(0, 1) if cname.length() > 0 else "士"
		draw_rect(Rect2(seal_x, pos.y, 26, 26), col, true)
		draw_rect(Rect2(seal_x, pos.y, 26, 26), InkTheme.INK_DEEP, false, 1.0)
		draw_string(font, Vector2(seal_x, pos.y + 19), glyph, HORIZONTAL_ALIGNMENT_CENTER, 26, 15, InkTheme.PAPER_PANEL)

		var txt_x: float = pos.x + 32.0 if is_left else pos.x
		var align := HORIZONTAL_ALIGNMENT_LEFT if is_left else HORIZONTAL_ALIGNMENT_RIGHT
		draw_string(font, Vector2(txt_x, pos.y + 14), "%s (智%d)" % [cname, intel], align, 106, 14, InkTheme.INK_DEEP)
		var rage_txt: String = "怒 %d/3%s" % [rage, " 狂!" if rage >= 2 else ""]
		var rage_col: Color = InkTheme.FLAME if rage >= 2 else InkTheme.INK_MUTED
		draw_string(font, Vector2(txt_x, pos.y + 30), rage_txt, align, 106, 12, rage_col)

func _init(p_state: Dictionary) -> void:
	state = p_state
	super._init("文 臣 舌 战 · 纵横交锋", 840.0, 650.0)
	_build_shell()
	_refresh(false, "", false)

func _build_shell() -> void:
	for c in body_vbox.get_children():
		c.queue_free()

	_arena = DebateArenaCanvas.new()
	body_vbox.add_child(_arena)

	_info = DialogBase.add_info(body_vbox, "", InkTheme.CINNABAR, 15)
	_info.add_theme_font_override("font", InkTheme.get_font())

	var bars := HBoxContainer.new()
	bars.add_theme_constant_override("separation", 12)
	body_vbox.add_child(bars)

	_p_portrait = OfficerPortrait.new(Vector2(76, 94))
	bars.add_child(_p_portrait)

	var lv := VBoxContainer.new()
	lv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	lv.alignment = BoxContainer.ALIGNMENT_CENTER
	bars.add_child(lv)
	_p_lbl = DialogBase.add_info(lv, "", InkTheme.JADE, 13)
	_p_bar = ProgressBar.new()
	_p_bar.max_value = 100
	_p_bar.custom_minimum_size = Vector2(0, 20)
	_p_bar.add_theme_stylebox_override("fill", InkTheme.make_progress_style(InkTheme.JADE, InkTheme.INK_DEEP, 3))
	lv.add_child(_p_bar)

	var rv := VBoxContainer.new()
	rv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	rv.alignment = BoxContainer.ALIGNMENT_CENTER
	bars.add_child(rv)
	_e_lbl = DialogBase.add_info(rv, "", InkTheme.CINNABAR, 13)
	_e_bar = ProgressBar.new()
	_e_bar.max_value = 100
	_e_bar.custom_minimum_size = Vector2(0, 20)
	_e_bar.add_theme_stylebox_override("fill", InkTheme.make_progress_style(InkTheme.CINNABAR, InkTheme.INK_DEEP, 3))
	rv.add_child(_e_bar)

	_e_portrait = OfficerPortrait.new(Vector2(76, 94))
	bars.add_child(_e_portrait)

	_log_box = RichTextLabel.new()
	_log_box.custom_minimum_size = Vector2(0, 150)
	_log_box.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_log_box.scroll_following = true
	body_vbox.add_child(_log_box)

	_card_row = HBoxContainer.new()
	_card_row.add_theme_constant_override("separation", 8)
	body_vbox.add_child(_card_row)

func _refresh(trigger_wave: bool, wave_txt: String, is_special: bool) -> void:
	var d: Dictionary = state.get("active_debate", {})
	if d.is_empty():
		return

	_arena.sync_debate(d, trigger_wave, wave_txt, is_special)

	var find_off := func(fname: String) -> Dictionary:
		for oid in state["officers"].keys():
			var o: Dictionary = state["officers"][oid]
			if str(o.get("name", "")) == fname:
				return o
		return {"name": fname}
	var p_off: Dictionary = find_off.call(str(d["player_name"]))
	var e_off: Dictionary = find_off.call(str(d["enemy_name"]))
	var p_col := Color(str(state["factions"].get(str(p_off.get("faction", "")), {}).get("color", "#3c6e63")))
	var e_col := Color(str(state["factions"].get(str(e_off.get("faction", "")), {}).get("color", "#9e3328")))
	_p_portrait.set_officer(p_off, p_col, DataRegistry.get_skill_name(str(p_off.get("skill_id", ""))))
	_e_portrait.set_officer(e_off, e_col, DataRegistry.get_skill_name(str(e_off.get("skill_id", ""))))

	_info.text = "当前话题：【%s】  |  第 %d 合  |  %s(智%d·怒%d/3) VS %s(智%d·怒%d/3)" % [
		str(d["topic"]), int(d["round"]), str(d["player_name"]), int(d["player_int"]), int(d["player_rage"]),
		str(d["enemy_name"]), int(d["enemy_int"]), int(d["enemy_rage"])
	]
	_p_lbl.text = "%s 心神 %d/100" % [str(d["player_name"]), int(d["player_hp"])]
	_p_bar.value = int(d["player_hp"])
	_e_lbl.text = "%s 心神 %d/100" % [str(d["enemy_name"]), int(d["enemy_hp"])]
	_e_bar.value = int(d["enemy_hp"])
	_log_box.text = "\n".join(PackedStringArray(d.get("log", [])))

	for c in _card_row.get_children():
		c.queue_free()

	if not bool(d.get("finished", false)):
		var hand: Array = d.get("hand", [])
		for i in range(hand.size()):
			var card: Dictionary = hand[i]
			var cb := Button.new()
			cb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			cb.custom_minimum_size = Vector2(0, 62)
			var is_sp: bool = str(card.get("special", "")) != ""
			var card_lbl: String = str(card["label"])
			var card_topic: String = str(card["topic"])
			cb.text = "%s\n[%s]" % [card_lbl, card_topic]
			if is_sp:
				InkTheme.style_primary_button(cb)
			elif card_topic == str(d["topic"]):
				InkTheme.style_jade_button(cb)
			var idx: int = i
			var wave_label: String = (card_lbl + "！") if is_sp else ("%s·%s" % [card_topic, card_lbl])
			cb.pressed.connect(func():
				SoundEngine.play("seal" if is_sp else "click")
				DebateEngine.play_card(idx, state)
				_refresh(true, wave_label, is_sp)
			)
			_card_row.add_child(cb)
	else:
		var done := Button.new()
		done.text = "论战结束 · 返回"
		done.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		done.custom_minimum_size = Vector2(0, 44)
		InkTheme.style_primary_button(done)
		done.pressed.connect(func():
			state["active_debate"] = {}
			debate_finished.emit()
			closed.emit()
			queue_free()
		)
		_card_row.add_child(done)
