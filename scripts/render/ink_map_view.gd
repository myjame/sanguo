class_name InkMapView
extends Control

## 60fps 视锥裁剪批量绘制 96x64 水墨六角格大地图
## 支持四季色调、42城+10关+12港、城周1-3级建筑地块、造币/谷仓光环、部队棋子、ZOC/射程高亮、火海与浮字动画

signal hex_clicked(q: int, r: int, button: int)
signal hex_hovered(q: int, r: int)

const HEX_SIZE: float = 28.0

var state: Dictionary = {}
var data: Dictionary = {}

var cam_pos: Vector2 = Vector2(1800, 1200)
var zoom: float = 0.85
var show_grid: bool = true

var selected_hex: Vector2i = Vector2i(-1, -1)
var hovered_hex: Vector2i = Vector2i(-1, -1)
var reachable_hexes: Dictionary = {}
var attack_hexes: Dictionary = {}
var highlight_plots: Array[Vector2i] = []

var _hex_poly: PackedVector2Array = HexMath.build_hex_polygon(HEX_SIZE + 0.5)
var _hex_outline: PackedVector2Array = HexMath.build_hex_polygon(HEX_SIZE)
var _dragging: bool = false
var _drag_moved: bool = false
var _drag_start: Vector2 = Vector2.ZERO
var _cam_start: Vector2 = Vector2.ZERO
var _anim_t: float = 0.0
var _floaters: Array[Dictionary] = []

const SEASON_TERRAIN_COLORS: Array = [
	# Spring 春
	{"grass": Color("#b7c59b"), "road": Color("#d9cca9"), "waste": Color("#cbbd9c"), "forest": Color("#6e8f65"),
	 "swamp": Color("#8da08b"), "poison": Color("#7c6882"), "ford": Color("#8eb1b0"), "river": Color("#5c8b99"),
	 "cliffroad": Color("#9f9076"), "mountain": Color("#76786f"), "sand": Color("#dbc99d"), "settlement": Color("#c8b691")},
	# Summer 夏
	{"grass": Color("#9cb682"), "road": Color("#d6c59d"), "waste": Color("#c2b38f"), "forest": Color("#4d754c"),
	 "swamp": Color("#789079"), "poison": Color("#755c7d"), "ford": Color("#84a8aa"), "river": Color("#4b7f91"),
	 "cliffroad": Color("#97866b"), "mountain": Color("#6a7066"), "sand": Color("#d8c28f"), "settlement": Color("#c3af87")},
	# Autumn 秋
	{"grass": Color("#c9be8d"), "road": Color("#dbcca8"), "waste": Color("#c8b48e"), "forest": Color("#8b7d4c"),
	 "swamp": Color("#8c9178"), "poison": Color("#7d6278"), "ford": Color("#90abaa"), "river": Color("#5a828f"),
	 "cliffroad": Color("#a28d6e"), "mountain": Color("#7c776b"), "sand": Color("#dac092"), "settlement": Color("#c8b08a")},
	# Winter 冬
	{"grass": Color("#d6d7cf"), "road": Color("#dcd6c8"), "waste": Color("#c7c4ba"), "forest": Color("#8e9990"),
	 "swamp": Color("#a6b0ab"), "poison": Color("#8c7c8f"), "ford": Color("#a8bcc0"), "river": Color("#7596a3"),
	 "cliffroad": Color("#b2a898"), "mountain": Color("#969894"), "sand": Color("#d8d0bd"), "settlement": Color("#cdc4b4")},
]

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	focus_mode = Control.FOCUS_CLICK
	clip_contents = true

func _process(delta: float) -> void:
	_anim_t += delta
	# Keyboard camera pan (WASD / Arrow keys)
	var pan := Vector2.ZERO
	if not (get_viewport().gui_get_focus_owner() is LineEdit):
		if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
			pan.x -= 1.0
		if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
			pan.x += 1.0
		if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP):
			pan.y -= 1.0
		if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
			pan.y += 1.0
	var need_redraw := false
	if pan != Vector2.ZERO:
		cam_pos += pan.normalized() * (560.0 / maxf(zoom, 0.35)) * delta
		_clamp_camera()
		need_redraw = true
	if _floaters.size() > 0:
		for i in range(_floaters.size() - 1, -1, -1):
			_floaters[i]["life"] = float(_floaters[i]["life"]) - delta
			if float(_floaters[i]["life"]) <= 0.0:
				_floaters.remove_at(i)
		need_redraw = true
	if not state.is_empty() and (state.get("fires", {}).size() > 0 or need_redraw or fmod(_anim_t, 0.25) < delta):
		queue_redraw()

func center_on_hex(q: int, r: int, target_zoom: float = -1.0) -> void:
	cam_pos = HexMath.hex_to_world(q, r, HEX_SIZE)
	if target_zoom > 0.0:
		zoom = clampf(target_zoom, 0.32, 1.85)
	_clamp_camera()
	queue_redraw()

func add_floater(q: int, r: int, text: String, col: Color = Color("#9e3328")) -> void:
	_floaters.append({"q": q, "r": r, "text": text, "color": col, "life": 1.6, "max_life": 1.6})
	queue_redraw()

func screen_to_world(sp: Vector2) -> Vector2:
	return (sp - size * 0.5) / zoom + cam_pos

func world_to_screen(wp: Vector2) -> Vector2:
	return (wp - cam_pos) * zoom + size * 0.5

func _clamp_camera() -> void:
	var max_w := HexMath.SQRT3 * HEX_SIZE * float(HexMath.MAP_W)
	var max_h := 1.5 * HEX_SIZE * float(HexMath.MAP_H)
	cam_pos.x = clampf(cam_pos.x, 0.0, max_w)
	cam_pos.y = clampf(cam_pos.y, 0.0, max_h)

func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			var before := screen_to_world(mb.position)
			zoom = clampf(zoom * 1.14, 0.32, 1.85)
			cam_pos += before - screen_to_world(mb.position)
			_clamp_camera()
			queue_redraw()
			accept_event()
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			var before := screen_to_world(mb.position)
			zoom = clampf(zoom / 1.14, 0.32, 1.85)
			cam_pos += before - screen_to_world(mb.position)
			_clamp_camera()
			queue_redraw()
			accept_event()
		elif mb.button_index in [MOUSE_BUTTON_LEFT, MOUSE_BUTTON_RIGHT, MOUSE_BUTTON_MIDDLE]:
			if mb.pressed:
				_dragging = true
				_drag_moved = false
				_drag_start = mb.position
				_cam_start = cam_pos
			else:
				var was_drag := _drag_moved
				_dragging = false
				if not was_drag and not state.is_empty():
					var hx := HexMath.world_to_hex(screen_to_world(mb.position), HEX_SIZE)
					if HexMath.in_bounds(hx.x, hx.y):
						hex_clicked.emit(hx.x, hx.y, mb.button_index)
	elif event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		if _dragging:
			var d := mm.position - _drag_start
			if d.length() > 6.0:
				_drag_moved = true
			if _drag_moved:
				cam_pos = _cam_start - d / zoom
				_clamp_camera()
				queue_redraw()
		elif not state.is_empty():
			var hx := HexMath.world_to_hex(screen_to_world(mm.position), HEX_SIZE)
			if hx != hovered_hex and HexMath.in_bounds(hx.x, hx.y):
				hovered_hex = hx
				hex_hovered.emit(hx.x, hx.y)
				queue_redraw()

func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), Color("#e6dcc4"))
	if state.is_empty() or not state.has("terrain"):
		return
	var font := InkTheme.get_font()
	var season := GameStateBuilder.get_season(int(state.get("month", 1)))
	var pal: Dictionary = SEASON_TERRAIN_COLORS[season]
	var terrain: PackedStringArray = state["terrain"]
	var bounds: Dictionary = state.get("bounds", {})

	draw_set_transform(size * 0.5 - cam_pos * zoom, 0.0, Vector2(zoom, zoom))

	# Viewport culling in hex coordinates
	var tl := screen_to_world(Vector2(-80, -80))
	var br := screen_to_world(size + Vector2(80, 80))
	var r_min := maxi(0, int(floor(tl.y / (1.5 * HEX_SIZE))) - 2)
	var r_max := mini(HexMath.MAP_H - 1, int(ceil(br.y / (1.5 * HEX_SIZE))) + 2)
	var q_min := maxi(0, int(floor(tl.x / (HexMath.SQRT3 * HEX_SIZE))) - 2)
	var q_max := mini(HexMath.MAP_W - 1, int(ceil(br.x / (HexMath.SQRT3 * HEX_SIZE))) + 2)

	var grid_col := Color(0.22, 0.18, 0.13, 0.16)
	var wave_shift := sin(_anim_t * 2.0) * 1.5

	# 1. Draw visible terrain hexes
	for r in range(r_min, r_max + 1):
		for q in range(q_min, q_max + 1):
			var c := HexMath.hex_to_world(q, r, HEX_SIZE)
			var t := terrain[r * HexMath.MAP_W + q]
			var col: Color = pal.get(t, pal["grass"])
			# Subtle deterministic ink shade variation
			var shade := float(((q * 13 + r * 29) % 7) - 3) * 0.011
			col = Color(clampf(col.r + shade, 0.0, 1.0), clampf(col.g + shade, 0.0, 1.0), clampf(col.b + shade, 0.0, 1.0))

			# Challenge bounds dim outside area
			if bounds.size() > 0:
				if q < int(bounds["q_min"]) or q > int(bounds["q_max"]) or r < int(bounds["r_min"]) or r > int(bounds["r_max"]):
					col = col.darkened(0.45)

			var pts := PackedVector2Array()
			pts.resize(6)
			for i in range(6):
				pts[i] = c + _hex_poly[i]
			draw_colored_polygon(pts, col)

			if show_grid and zoom > 0.42:
				var out_pts := PackedVector2Array()
				out_pts.resize(7)
				for i in range(6):
					out_pts[i] = c + _hex_outline[i]
				out_pts[6] = out_pts[0]
				draw_polyline(out_pts, grid_col, 1.0)

			# Procedural ink landscape details
			if t == "mountain" and zoom > 0.35:
				draw_colored_polygon(PackedVector2Array([c + Vector2(-13, 8), c + Vector2(-2, -11), c + Vector2(9, 8)]), Color("#55574f"))
				draw_colored_polygon(PackedVector2Array([c + Vector2(-2, -11), c + Vector2(9, 8), c + Vector2(2, 8)]), Color("#3f413a"))
				draw_colored_polygon(PackedVector2Array([c + Vector2(1, 9), c + Vector2(10, -6), c + Vector2(16, 9)]), Color("#66685f"))
			elif t == "forest" and zoom > 0.45:
				draw_circle(c + Vector2(-6, -2), 6.0, Color("#3a5937"))
				draw_circle(c + Vector2(6, -1), 5.5, Color("#466941"))
				draw_circle(c + Vector2(0, 6), 5.8, Color("#304b2d"))
			elif t == "river" and zoom > 0.55 and ((q + r) % 2 == 0):
				draw_line(c + Vector2(-9 + wave_shift, -2), c + Vector2(5 + wave_shift, -2), Color(1, 1, 1, 0.25), 1.4)
				draw_line(c + Vector2(-5 - wave_shift, 5), c + Vector2(9 - wave_shift, 5), Color(1, 1, 1, 0.18), 1.2)
			elif t == "road" and zoom > 0.45:
				draw_circle(c, 3.0, Color(0.55, 0.45, 0.30, 0.28))

	# 2. Draw city domestic plots (Lv.1-3 buildings, scaffolds, mint/granary links)
	var plots: Dictionary = state.get("plots", {})
	for pk in plots.keys():
		var p: Dictionary = plots[pk]
		var pq := int(p["q"])
		var pr := int(p["r"])
		if pq < q_min or pq > q_max or pr < r_min or pr > r_max:
			continue
		var pc := HexMath.hex_to_world(pq, pr, HEX_SIZE)
		var sid := str(p["settlement_id"])
		var owner := str(state["settlements"].get(sid, {}).get("owner", ""))
		var fcol := Color(str(state["factions"][owner]["color"])) if owner != "" and state["factions"].has(owner) else Color("#7f7565")
		# Soft plot ownership ring
		draw_arc(pc, HEX_SIZE * 0.72, 0, TAU, 6, Color(fcol.r, fcol.g, fcol.b, 0.35), 1.6)
		var bkind := str(p["building"])
		if bkind != "":
			var bdef: Dictionary = DomesticEngine.BUILDINGS.get(bkind, {})
			var short := str(bdef.get("short", "建"))
			var lv := int(p["level"])
			var building_now := int(p["build_xuns_left"]) > 0
			var box_col := Color("#8c7348") if building_now else (Color("#3c6e63") if bkind in ["mint", "granary", "strategy_hall"] else Color("#524536"))
			if lv == 2:
				box_col = box_col.lightened(0.08)
			elif lv >= 3:
				box_col = Color("#9e3328")
			draw_rect(Rect2(pc - Vector2(11, 11), Vector2(22, 22)), box_col, true)
			draw_rect(Rect2(pc - Vector2(11, 11), Vector2(22, 22)), Color("#f2e7ce"), false, 1.3)
			if zoom > 0.55:
				draw_string(font, pc + Vector2(-7, 5), short, HORIZONTAL_ALIGNMENT_LEFT, -1, 14, Color("#f7f1e3"))
				if building_now:
					draw_string(font, pc + Vector2(6, -5), "筑", HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color("#ffe38d"))
				else:
					draw_string(font, pc + Vector2(5, 11), str(lv), HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color("#ffe38d"))

	# 3. Draw field facilities
	var facs: Dictionary = state.get("facilities", {})
	for fk in facs.keys():
		var f: Dictionary = facs[fk]
		var fq := int(f["q"])
		var fr := int(f["r"])
		if fq < q_min or fq > q_max or fr < r_min or fr > r_max:
			continue
		var fc := HexMath.hex_to_world(fq, fr, HEX_SIZE)
		var fkind := str(f["kind"])
		var fdef: Dictionary = FacilityEngine.FACILITIES.get(fkind, {})
		var is_fire := fkind in ["fire_orb", "fire_seed", "inferno_orb"]
		var col := Color("#c84b28") if is_fire else Color("#4a5346")
		draw_circle(fc, 12.0, col)
		draw_arc(fc, 12.0, 0, TAU, 12, Color("#f2e7ce"), 1.5)
		draw_string(font, fc + Vector2(-7, 5), str(fdef.get("short", "设")), HORIZONTAL_ALIGNMENT_LEFT, -1, 13, Color("#fff5df"))

	# 4. Draw reachable / attack highlight overlays
	for hk in reachable_hexes.keys():
		var hp := HexMath.parse_key(hk)
		var hc := HexMath.hex_to_world(hp.x, hp.y, HEX_SIZE)
		var pts := PackedVector2Array()
		pts.resize(6)
		for i in range(6):
			pts[i] = hc + _hex_outline[i] * 0.92
		draw_colored_polygon(pts, Color(0.24, 0.56, 0.58, 0.32))
	for hk in attack_hexes.keys():
		var hp := HexMath.parse_key(hk)
		var hc := HexMath.hex_to_world(hp.x, hp.y, HEX_SIZE)
		var pts := PackedVector2Array()
		pts.resize(6)
		for i in range(6):
			pts[i] = hc + _hex_outline[i] * 0.92
		draw_colored_polygon(pts, Color(0.76, 0.20, 0.16, 0.38))

	# 5. Draw settlements (42 cities, 10 passes, 12 ports)
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		var sq := int(s["q"])
		var sr := int(s["r"])
		if sq < q_min - 2 or sq > q_max + 2 or sr < r_min - 2 or sr > r_max + 2:
			continue
		var sc := HexMath.hex_to_world(sq, sr, HEX_SIZE)
		var owner := str(s["owner"])
		var fcol := Color(str(state["factions"][owner]["color"])) if owner != "" and state["factions"].has(owner) else Color("#7d7567")
		var kind := str(s["kind"])
		var rad := 22.0 if kind == "city" else 17.0
		if kind == "city" and str(s["size"]) == "large":
			rad = 25.0
		# Drop shadow & ink castle wall
		draw_circle(sc + Vector2(2, 3), rad, Color(0.1, 0.08, 0.06, 0.35))
		draw_rect(Rect2(sc - Vector2(rad, rad * 0.72), Vector2(rad * 2.0, rad * 1.44)), Color("#302821"), true)
		draw_rect(Rect2(sc - Vector2(rad - 3, rad * 0.72 - 3), Vector2(rad * 2.0 - 6, rad * 1.44 - 6)), fcol, true)
		draw_rect(Rect2(sc - Vector2(rad, rad * 0.72), Vector2(rad * 2.0, rad * 1.44)), Color("#f4ebd4"), false, 1.8)
		# Roof silhouette for cities
		if kind == "city":
			draw_colored_polygon(PackedVector2Array([
				sc + Vector2(-rad * 0.75, -rad * 0.65),
				sc + Vector2(0, -rad * 1.25),
				sc + Vector2(rad * 0.75, -rad * 0.65),
			]), Color("#2b231c"))
		# Nameplate & troop count
		var label := str(s["name"])
		if kind == "port":
			label = "⚓" + label
		var tw := font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x
		draw_rect(Rect2(sc + Vector2(-tw * 0.5 - 5, rad * 0.72 + 2), Vector2(tw + 10, 20)), Color(0.14, 0.11, 0.09, 0.86), true)
		draw_string(font, sc + Vector2(-tw * 0.5, rad * 0.72 + 17), label, HORIZONTAL_ALIGNMENT_LEFT, -1, 14, Color("#f7f1e3"))
		if zoom > 0.50:
			var t_str := "%d" % int(s["troops"])
			var tr_w := font.get_string_size(t_str, HORIZONTAL_ALIGNMENT_LEFT, -1, 11).x
			draw_string(font, sc + Vector2(-tr_w * 0.5, 4), t_str, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("#fff8e8"))

	# 6. Draw active fires (flickering ink-vermilion flames)
	for fk in state.get("fires", {}).keys():
		var fi: Dictionary = state["fires"][fk]
		var fc := HexMath.hex_to_world(int(fi["q"]), int(fi["r"]), HEX_SIZE)
		var pulse := 1.0 + sin(_anim_t * 10.0 + float(fi["q"])) * 0.18
		draw_circle(fc, 13.0 * pulse, Color(0.92, 0.30, 0.12, 0.65))
		draw_circle(fc + Vector2(0, -3), 8.0 * pulse, Color(0.99, 0.78, 0.25, 0.82))

	# 7. Draw field units (1+2 officers, branch icon, HP bar, status badge)
	for uid in state.get("units", {}).keys():
		var u: Dictionary = state["units"][uid]
		if int(u["troops"]) <= 0:
			continue
		var uq := int(u["q"])
		var ur := int(u["r"])
		if uq < q_min - 1 or uq > q_max + 1 or ur < r_min - 1 or ur > r_max + 1:
			continue
		var uc := HexMath.hex_to_world(uq, ur, HEX_SIZE)
		var fid := str(u["faction"])
		var fcol := Color(str(state["factions"][fid]["color"])) if state["factions"].has(fid) else Color("#777")
		var b_glyph := _branch_glyph(str(u["branch"]))
		var dimmed := bool(u.get("acted", false))
		var token_col := fcol.darkened(0.35) if dimmed else fcol

		draw_circle(uc + Vector2(1, 2), 16.0, Color(0, 0, 0, 0.40))
		draw_circle(uc, 15.5, token_col)
		draw_arc(uc, 15.5, 0, TAU, 16, Color("#fff5df") if not dimmed else Color("#8f8675"), 2.0)
		draw_string(font, uc + Vector2(-7, 5), b_glyph, HORIZONTAL_ALIGNMENT_LEFT, -1, 15, Color("#fffdf5"))

		# Officer name + troop bar
		var oid := str(u.get("officer_id", ""))
		var oname := str(state["officers"][oid]["name"]) if oid != "" and state["officers"].has(oid) else "输"
		draw_rect(Rect2(uc + Vector2(-18, -23), Vector2(36, 5)), Color("#241e18"))
		var hp_ratio := clampf(float(u["troops"]) / maxf(1.0, float(u.get("max_troops", 10000))), 0.0, 1.0)
		draw_rect(Rect2(uc + Vector2(-18, -23), Vector2(36.0 * hp_ratio, 5)), Color("#7ec868") if hp_ratio > 0.35 else Color("#d94c38"))
		var nw := font.get_string_size(oname, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x
		draw_rect(Rect2(uc + Vector2(-nw * 0.5 - 4, -39), Vector2(nw + 8, 15)), Color(0.12, 0.10, 0.08, 0.84), true)
		draw_string(font, uc + Vector2(-nw * 0.5, -27), oname, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color("#fffdf5"))

		if str(u.get("status", "")) != "":
			var sg := "乱" if str(u["status"]) == "stun" else "伪"
			draw_circle(uc + Vector2(12, -11), 8.0, Color("#a32e24"))
			draw_string(font, uc + Vector2(6, -7), sg, HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color("#ffe99a"))

	# 8. Hover & selection rings
	if hovered_hex.x >= 0:
		var hc := HexMath.hex_to_world(hovered_hex.x, hovered_hex.y, HEX_SIZE)
		var pts := PackedVector2Array()
		pts.resize(7)
		for i in range(6):
			pts[i] = hc + _hex_outline[i]
		pts[6] = pts[0]
		draw_polyline(pts, Color(1.0, 0.96, 0.80, 0.72), 2.2)

	if selected_hex.x >= 0:
		var sc := HexMath.hex_to_world(selected_hex.x, selected_hex.y, HEX_SIZE)
		var pts := PackedVector2Array()
		pts.resize(7)
		for i in range(6):
			pts[i] = sc + _hex_outline[i]
		pts[6] = pts[0]
		draw_polyline(pts, Color("#d43c2c"), 3.2)

	# 9. Floating VFX callouts
	for fl in _floaters:
		var fc := HexMath.hex_to_world(int(fl["q"]), int(fl["r"]), HEX_SIZE)
		var prog := 1.0 - float(fl["life"]) / float(fl["max_life"])
		var pos := fc + Vector2(-28, -24 - prog * 36.0)
		var c: Color = fl["color"]
		c.a = clampf(float(fl["life"]) / 0.6, 0.0, 1.0)
		draw_string(font, pos, str(fl["text"]), HORIZONTAL_ALIGNMENT_LEFT, -1, 18, c)

	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

func _branch_glyph(branch: String) -> String:
	match branch:
		"spear": return "枪"
		"halberd": return "戟"
		"bow": return "弩"
		"cavalry": return "骑"
		"siege": return "兵"
		"navy": return "水"
		"transport": return "输"
		_: return "军"
