class_name DuelDialog
extends DialogBase

## 交互式武将单挑演出弹窗（水墨演武场画布、骑马剪影、朱砂斗志珠、刀光挥砍动画、副将车轮战）

signal duel_finished

var state: Dictionary
var _arena: DuelArenaCanvas
var _info: Label
var _atk_portrait: OfficerPortrait
var _def_portrait: OfficerPortrait
var _atk_lbl: Label
var _def_lbl: Label
var _atk_bar: ProgressBar
var _def_bar: ProgressBar
var _log_box: RichTextLabel
var _action_row: HBoxContainer

## 水墨演武场动态画布（宣纸远山 + 左右披甲骑将剪影 + 斗志珠 + 0.45s 挥砍刀光火花与毛笔招式名）
class DuelArenaCanvas extends Control:
	var atk_name: String = ""
	var def_name: String = ""
	var atk_hp: int = 100
	var def_hp: int = 100
	var atk_spirit: int = 1
	var def_spirit: int = 1
	var atk_might: int = 80
	var def_might: int = 80
	var flash_timer: float = 0.0
	var flash_duration: float = 0.45
	var move_text: String = ""
	var is_special: bool = false
	var anim_time: float = 0.0
	var finished: bool = false
	var winner: String = ""

	func _init() -> void:
		custom_minimum_size = Vector2(0, 175)
		size_flags_horizontal = Control.SIZE_EXPAND_FILL

	func sync_duel(d: Dictionary, trigger_anim: bool = false, p_move_text: String = "", p_special: bool = false) -> void:
		if d.is_empty():
			return
		var af: Dictionary = d["atk_team"][int(d["atk_idx"])]
		var df: Dictionary = d["def_team"][int(d["def_idx"])]
		atk_name = str(af["name"])
		def_name = str(df["name"])
		atk_might = int(af["might"])
		def_might = int(df["might"])
		atk_hp = int(d["atk_hp"])
		def_hp = int(d["def_hp"])
		atk_spirit = int(d["atk_spirit"])
		def_spirit = int(d["def_spirit"])
		finished = bool(d.get("finished", false))
		winner = str(d.get("winner", ""))
		if trigger_anim:
			flash_timer = flash_duration
			move_text = p_move_text
			is_special = p_special
		queue_redraw()

	func _process(delta: float) -> void:
		anim_time += delta
		var need_redraw: bool = false
		if flash_timer > 0.0:
			flash_timer = maxf(0.0, flash_timer - delta)
			need_redraw = true
		if atk_spirit >= 2 or def_spirit >= 2:
			need_redraw = true
		if need_redraw:
			queue_redraw()

	func _draw() -> void:
		var w: float = maxf(size.x, 400.0)
		var h: float = maxf(size.y, 175.0)
		var font: Font = InkTheme.get_font()
		var flash_p: float = clampf(flash_timer / flash_duration, 0.0, 1.0)

		# 1. Xuan-paper sky & ink mountains backdrop
		draw_rect(Rect2(0, 0, w, h), Color("#efe5cf"), true)
		draw_rect(Rect2(0, 0, w, h * 0.42), Color("#e5d7b8", 0.55), true)
		if flash_p > 0.0 and is_special:
			draw_rect(Rect2(0, 0, w, h), Color(0.75, 0.16, 0.12, flash_p * 0.22), true)

		# Sun / ink moon seal
		draw_circle(Vector2(w * 0.5, h * 0.34), 28.0, Color(0.62, 0.20, 0.16, 0.18))
		draw_arc(Vector2(w * 0.5, h * 0.34), 28.0, 0.0, TAU, 32, Color(0.62, 0.20, 0.16, 0.35), 1.5)

		# Layered misty mountains (青绿远山淡墨)
		var m_far := PackedVector2Array([
			Vector2(0, h * 0.72), Vector2(w * 0.12, h * 0.40), Vector2(w * 0.26, h * 0.54),
			Vector2(w * 0.42, h * 0.35), Vector2(w * 0.58, h * 0.50), Vector2(w * 0.74, h * 0.32),
			Vector2(w * 0.88, h * 0.48), Vector2(w, h * 0.38), Vector2(w, h * 0.78), Vector2(0, h * 0.78)
		])
		draw_colored_polygon(m_far, Color(0.24, 0.43, 0.39, 0.20))

		var m_near := PackedVector2Array([
			Vector2(0, h * 0.78), Vector2(w * 0.18, h * 0.56), Vector2(w * 0.35, h * 0.68),
			Vector2(w * 0.62, h * 0.58), Vector2(w * 0.82, h * 0.66), Vector2(w, h * 0.55),
			Vector2(w, h * 0.84), Vector2(0, h * 0.84)
		])
		draw_colored_polygon(m_near, Color(0.22, 0.19, 0.16, 0.22))

		# Ground arena plane & brush stroke edge
		var ground_y: float = h * 0.80
		draw_rect(Rect2(0, ground_y, w, h - ground_y), Color("#d8c7a7"), true)
		draw_line(Vector2(0, ground_y), Vector2(w, ground_y), InkTheme.INK_DEEP, 2.0)

		# Corner war banners
		_draw_banner(Vector2(28, ground_y - 10), InkTheme.JADE, "我", font)
		_draw_banner(Vector2(w - 28, ground_y - 10), InkTheme.CINNABAR, "敌", font)

		# 2. Lunge offsets during clash
		var lunge: float = sin(flash_p * PI) * (58.0 if is_special else 38.0)
		var atk_pos := Vector2(w * 0.25 + lunge, ground_y + 2.0)
		var def_pos := Vector2(w * 0.75 - lunge, ground_y + 2.0)

		# Ground ink shadows
		draw_rect(Rect2(atk_pos.x - 42, ground_y + 2, 84, 5), Color(0.1, 0.08, 0.05, 0.28), true)
		draw_rect(Rect2(def_pos.x - 42, ground_y + 2, 84, 5), Color(0.1, 0.08, 0.05, 0.28), true)

		# Left & Right armored horseback generals
		_draw_mounted_general(atk_pos, 1.0, InkTheme.JADE, atk_spirit >= 2)
		_draw_mounted_general(def_pos, -1.0, InkTheme.CINNABAR, def_spirit >= 2)

		# 3. Top dynamic HUD: Names, HP bars, 3 Cinnabar spirit orbs
		_draw_fighter_hud(Vector2(16, 12), w * 0.36, atk_name, atk_might, atk_hp, atk_spirit, InkTheme.JADE, true, font)
		_draw_fighter_hud(Vector2(w - 16 - w * 0.36, 12), w * 0.36, def_name, def_might, def_hp, def_spirit, InkTheme.CINNABAR, false, font)

		# Center VS seal
		draw_string(font, Vector2(w * 0.5 - 30, 34), "对 决", HORIZONTAL_ALIGNMENT_CENTER, 60, 16, InkTheme.CINNABAR)

		# 4. Clash slash arcs, sparks & big brush move name
		if flash_p > 0.0:
			var cx: float = w * 0.5
			var cy: float = ground_y - 46.0
			var slash_col: Color = Color(0.95, 0.76, 0.28, flash_p) if is_special else Color(0.98, 0.94, 0.84, flash_p)
			var slash_edge: Color = Color(0.75, 0.18, 0.14, flash_p * 0.9)
			draw_arc(Vector2(cx, cy), 42.0 + (1.0 - flash_p) * 32.0, -PI * 0.75, PI * 0.35, 24, slash_edge, 10.0 * flash_p + 2.0, true)
			draw_arc(Vector2(cx, cy), 42.0 + (1.0 - flash_p) * 32.0, -PI * 0.75, PI * 0.35, 24, slash_col, 4.5 * flash_p + 1.5, true)
			draw_arc(Vector2(cx, cy), 28.0 + (1.0 - flash_p) * 26.0, PI * 0.2, PI * 1.15, 20, slash_col, 3.0 * flash_p + 1.0, true)

			# Sparks radiating outward
			var spark_cnt: int = 14 if is_special else 8
			for i in range(spark_cnt):
				var ang: float = float(i) * (TAU / float(spark_cnt)) + 0.3
				var r0: float = 12.0 + (1.0 - flash_p) * 24.0
				var r1: float = r0 + (26.0 if is_special else 16.0) * flash_p + 6.0
				var sp_col: Color = Color(1.0, 0.86, 0.42, flash_p) if (i % 2 == 0) else Color(0.86, 0.24, 0.16, flash_p)
				draw_line(Vector2(cx, cy) + Vector2.from_angle(ang) * r0, Vector2(cx, cy) + Vector2.from_angle(ang) * r1, sp_col, 2.5)

			if move_text != "":
				var lift: float = (1.0 - flash_p) * 18.0
				var fsz: int = 34 if is_special else 26
				var txt_pos := Vector2(w * 0.5 - 150.0, cy - 18.0 - lift)
				var txt_col: Color = Color(InkTheme.CINNABAR.r, InkTheme.CINNABAR.g, InkTheme.CINNABAR.b, minf(1.0, flash_p * 1.8))
				var out_col: Color = Color(1.0, 0.96, 0.86, minf(1.0, flash_p * 1.8))
				draw_string_outline(font, txt_pos, move_text, HORIZONTAL_ALIGNMENT_CENTER, 300.0, fsz, 5, out_col)
				draw_string(font, txt_pos, move_text, HORIZONTAL_ALIGNMENT_CENTER, 300.0, fsz, txt_col)

		if finished:
			var banner_txt: String = "单挑大捷！" if winner == "attacker" else "单挑失利！"
			var banner_col: Color = InkTheme.JADE if winner == "attacker" else InkTheme.CINNABAR
			draw_rect(Rect2(w * 0.5 - 110, h * 0.42 - 24, 220, 44), Color(0.97, 0.94, 0.87, 0.92), true)
			draw_rect(Rect2(w * 0.5 - 110, h * 0.42 - 24, 220, 44), banner_col, false, 2.0)
			draw_string(font, Vector2(w * 0.5 - 100, h * 0.42 + 7), banner_txt, HORIZONTAL_ALIGNMENT_CENTER, 200, 24, banner_col)

		# Frame border
		draw_rect(Rect2(1, 1, w - 2, h - 2), InkTheme.INK_BORDER, false, 1.5)

	func _draw_banner(base: Vector2, col: Color, ch: String, font: Font) -> void:
		draw_line(base, base + Vector2(0, -68), InkTheme.INK_DEEP, 2.5)
		var sway: float = sin(anim_time * 3.0) * 3.0
		var flag := PackedVector2Array([
			base + Vector2(0, -66),
			base + Vector2(24 + sway, -62),
			base + Vector2(20 + sway * 0.6, -40),
			base + Vector2(0, -42),
		])
		draw_colored_polygon(flag, col)
		draw_string(font, base + Vector2(1, -48), ch, HORIZONTAL_ALIGNMENT_CENTER, 18, 13, InkTheme.PAPER_PANEL)

	func _draw_mounted_general(foot: Vector2, facing: float, accent: Color, high_spirit: bool) -> void:
		var ink: Color = InkTheme.INK_DEEP
		var p := func(x: float, y: float) -> Vector2:
			return foot + Vector2(x * facing, y)

		# Subtle high spirit aura
		if high_spirit:
			var pulse: float = 0.16 + 0.08 * sin(anim_time * 7.0)
			draw_circle(p.call(0, -40), 42.0, Color(accent.r, accent.g, accent.b, pulse))

		# Warhorse silhouette split into convex parts (no self-intersection)
		var horse_col := Color("#2a241f")
		var horse_far_col := Color("#3a322b")
		var horse_tail := PackedVector2Array([
			p.call(-24, -29), p.call(-37, -20), p.call(-36, -8), p.call(-27, -21),
		])
		draw_colored_polygon(horse_tail, horse_col)
		# Far legs
		draw_colored_polygon(PackedVector2Array([
			p.call(-21, -19), p.call(-16, -19), p.call(-22, -2), p.call(-26, -2),
		]), horse_far_col)
		draw_colored_polygon(PackedVector2Array([
			p.call(8, -19), p.call(13, -19), p.call(18, -2), p.call(13, -2),
		]), horse_far_col)
		# Torso
		draw_colored_polygon(PackedVector2Array([
			p.call(-24, -31), p.call(18, -31), p.call(20, -18), p.call(-24, -18),
		]), horse_col)
		# Near legs
		draw_colored_polygon(PackedVector2Array([
			p.call(-15, -19), p.call(-10, -19), p.call(-9, -2), p.call(-14, -2),
		]), horse_col)
		draw_colored_polygon(PackedVector2Array([
			p.call(14, -19), p.call(19, -19), p.call(26, -2), p.call(21, -2),
		]), horse_col)
		# Neck, head, ear
		draw_colored_polygon(PackedVector2Array([
			p.call(10, -30), p.call(22, -44), p.call(29, -40), p.call(19, -20),
		]), horse_col)
		draw_colored_polygon(PackedVector2Array([
			p.call(21, -45), p.call(37, -37), p.call(35, -30), p.call(19, -36),
		]), horse_col)
		draw_colored_polygon(PackedVector2Array([
			p.call(20, -44), p.call(23, -50), p.call(26, -43),
		]), horse_col)
		# Saddle blanket accent
		draw_colored_polygon(PackedVector2Array([
			p.call(-11, -32), p.call(8, -32), p.call(9, -23), p.call(-11, -23),
		]), Color(accent.r, accent.g, accent.b, 0.85))

		# Flowing cape
		var sway: float = sin(anim_time * 5.0 + facing) * 3.0
		var cape := PackedVector2Array([
			p.call(-6, -54), p.call(-32, -46 + sway), p.call(-26, -34 + sway * 0.6), p.call(-8, -36)
		])
		draw_colored_polygon(cape, accent)

		# Rider torso, shoulders, helmet & plume
		var torso := PackedVector2Array([
			p.call(-10, -32), p.call(-12, -52), p.call(8, -54), p.call(10, -32)
		])
		draw_colored_polygon(torso, ink)
		draw_circle(p.call(0, -61), 8.5, ink)
		# Helmet crest
		var crest := PackedVector2Array([
			p.call(-2, -68), p.call(-14, -76), p.call(2, -72)
		])
		draw_colored_polygon(crest, accent)

		# Long spear/halberd angled forward
		draw_line(p.call(-10, -44), p.call(52, -56), Color("#473b30"), 3.0)
		var tip := PackedVector2Array([
			p.call(52, -56), p.call(68, -60), p.call(53, -52)
		])
		draw_colored_polygon(tip, Color("#dcd6c8"))

	func _draw_fighter_hud(pos: Vector2, bar_w: float, fname: String, might: int, hp: int, spirit: int, col: Color, is_left: bool, font: Font) -> void:
		var title: String = "%s (武%d)" % [fname, might]
		var align := HORIZONTAL_ALIGNMENT_LEFT if is_left else HORIZONTAL_ALIGNMENT_RIGHT
		draw_string(font, pos + Vector2(0, 14), title, align, bar_w, 15, InkTheme.INK_DEEP)

		# HP Bar
		var by: float = pos.y + 20.0
		var bh: float = 12.0
		draw_rect(Rect2(pos.x, by, bar_w, bh), Color("#d8ccb4"), true)
		var ratio: float = clampf(float(hp) / 100.0, 0.0, 1.0)
		var fill_w: float = bar_w * ratio
		var fill_x: float = pos.x if is_left else (pos.x + bar_w - fill_w)
		draw_rect(Rect2(fill_x, by, fill_w, bh), col, true)
		draw_rect(Rect2(pos.x, by, bar_w, bh), InkTheme.INK_DEEP, false, 1.0)

		# 3 Cinnabar spirit orbs (朱砂斗志珠)
		var oy: float = by + bh + 12.0
		for i in range(3):
			var ox: float = (pos.x + 10.0 + float(i) * 20.0) if is_left else (pos.x + bar_w - 10.0 - float(i) * 20.0)
			var charged: bool = (i < spirit)
			if charged:
				draw_circle(Vector2(ox, oy), 7.0, InkTheme.CINNABAR)
				draw_circle(Vector2(ox - 2, oy - 2), 2.3, Color("#ffccb3"))
			else:
				draw_circle(Vector2(ox, oy), 6.5, Color("#efe5cf"))
			draw_arc(Vector2(ox, oy), 7.0, 0.0, TAU, 16, InkTheme.INK_DEEP, 1.5)
		var orb_txt_x: float = (pos.x + 70.0) if is_left else (pos.x)
		var orb_txt_w: float = bar_w - 70.0
		draw_string(font, Vector2(orb_txt_x, oy + 5.0), "斗志 %d/3" % spirit, align, orb_txt_w, 12, InkTheme.INK_MUTED)

func _init(p_state: Dictionary) -> void:
	state = p_state
	super._init("阵 前 单 挑 · 武将对决", 820.0, 650.0)
	_build_shell()
	_refresh(false, "", false)

func _build_shell() -> void:
	for c in body_vbox.get_children():
		c.queue_free()

	_arena = DuelArenaCanvas.new()
	body_vbox.add_child(_arena)

	_info = DialogBase.add_info(body_vbox, "", InkTheme.CINNABAR, 16)
	_info.add_theme_font_override("font", InkTheme.get_font())

	var bars := HBoxContainer.new()
	bars.add_theme_constant_override("separation", 12)
	body_vbox.add_child(bars)

	_atk_portrait = OfficerPortrait.new(Vector2(76, 94))
	bars.add_child(_atk_portrait)

	var lv := VBoxContainer.new()
	lv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	lv.alignment = BoxContainer.ALIGNMENT_CENTER
	bars.add_child(lv)
	_atk_lbl = DialogBase.add_info(lv, "", InkTheme.JADE, 14)
	_atk_bar = ProgressBar.new()
	_atk_bar.max_value = 100
	_atk_bar.custom_minimum_size = Vector2(0, 20)
	_atk_bar.add_theme_stylebox_override("fill", InkTheme.make_progress_style(InkTheme.JADE, InkTheme.INK_DEEP, 3))
	lv.add_child(_atk_bar)

	var rv := VBoxContainer.new()
	rv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	rv.alignment = BoxContainer.ALIGNMENT_CENTER
	bars.add_child(rv)
	_def_lbl = DialogBase.add_info(rv, "", InkTheme.CINNABAR, 14)
	_def_bar = ProgressBar.new()
	_def_bar.max_value = 100
	_def_bar.custom_minimum_size = Vector2(0, 20)
	_def_bar.add_theme_stylebox_override("fill", InkTheme.make_progress_style(InkTheme.CINNABAR, InkTheme.INK_DEEP, 3))
	rv.add_child(_def_bar)

	_def_portrait = OfficerPortrait.new(Vector2(76, 94))
	bars.add_child(_def_portrait)

	_log_box = RichTextLabel.new()
	_log_box.custom_minimum_size = Vector2(0, 150)
	_log_box.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_log_box.scroll_following = true
	body_vbox.add_child(_log_box)

	_action_row = HBoxContainer.new()
	_action_row.add_theme_constant_override("separation", 10)
	body_vbox.add_child(_action_row)

func _refresh(trigger_anim: bool, move_text: String, is_special: bool) -> void:
	var d: Dictionary = state.get("active_duel", {})
	if d.is_empty():
		return
	var af: Dictionary = d["atk_team"][int(d["atk_idx"])]
	var df: Dictionary = d["def_team"][int(d["def_idx"])]

	_arena.sync_duel(d, trigger_anim, move_text, is_special)

	var find_off := func(fid: String, fname: String) -> Dictionary:
		if fid != "" and state["officers"].has(fid):
			return state["officers"][fid]
		for oid in state["officers"].keys():
			var o: Dictionary = state["officers"][oid]
			if str(o.get("name", "")) == fname:
				return o
		return {"name": fname}
	var a_off: Dictionary = find_off.call(str(af.get("id", "")), str(af["name"]))
	var d_off: Dictionary = find_off.call(str(df.get("id", "")), str(df["name"]))
	var a_col := Color(str(state["factions"].get(str(a_off.get("faction", "")), {}).get("color", "#3c6e63")))
	var d_col := Color(str(state["factions"].get(str(d_off.get("faction", "")), {}).get("color", "#9e3328")))
	_atk_portrait.set_officer(a_off, a_col, DataRegistry.get_skill_name(str(a_off.get("skill_id", ""))))
	_def_portrait.set_officer(d_off, d_col, DataRegistry.get_skill_name(str(d_off.get("skill_id", ""))))

	_info.text = "第 %d 回合  |  我方：%s (武%d·斗志%d/3)  VS  敌方：%s (武%d·斗志%d/3)" % [
		int(d["round"]), str(af["name"]), int(af["might"]), int(d["atk_spirit"]),
		str(df["name"]), int(df["might"]), int(d["def_spirit"])
	]
	_atk_lbl.text = "我方体力 %d/100" % int(d["atk_hp"])
	_atk_bar.value = int(d["atk_hp"])
	_def_lbl.text = "敌方体力 %d/100" % int(d["def_hp"])
	_def_bar.value = int(d["def_hp"])

	var lines: Array = d.get("log", [])
	_log_box.text = "\n".join(PackedStringArray(lines))

	for c in _action_row.get_children():
		c.queue_free()

	var finished: bool = bool(d.get("finished", false))
	if not finished:
		var move_labels: Dictionary = {
			"attack": "力斩！",
			"defense": "铁壁守御！",
			"spirit": "蓄气凝神！",
			"special": "必杀一击！",
		}
		for pair in [["attack", "重视攻击"], ["defense", "重视防御"], ["spirit", "积蓄斗志"], ["special", "必杀一击(1斗志)"]]:
			var b := Button.new()
			b.text = str(pair[1])
			b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			b.custom_minimum_size = Vector2(0, 42)
			if str(pair[0]) == "special":
				InkTheme.style_primary_button(b)
				b.disabled = int(d["atk_spirit"]) < 1
			var st_id: String = str(pair[0])
			b.pressed.connect(func():
				SoundEngine.play("crit" if st_id == "special" else "hit")
				DuelEngine.play_round(st_id, state)
				_refresh(true, str(move_labels.get(st_id, "交锋！")), st_id == "special")
			)
			_action_row.add_child(b)
		if int(d["atk_idx"]) + 1 < d["atk_team"].size():
			var sw := Button.new()
			sw.text = "换副将"
			sw.custom_minimum_size = Vector2(96, 42)
			InkTheme.style_gold_button(sw)
			sw.pressed.connect(func():
				DuelEngine.switch_fighter(state)
				_refresh(true, "副将接战！", false)
			)
			_action_row.add_child(sw)
	else:
		var done := Button.new()
		done.text = "战果已定 · 返回大地图"
		InkTheme.style_primary_button(done)
		done.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		done.custom_minimum_size = Vector2(0, 42)
		done.pressed.connect(func():
			state["active_duel"] = {}
			duel_finished.emit()
			closed.emit()
			queue_free()
		)
		_action_row.add_child(done)
