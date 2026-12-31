class_name MinimapView
extends Control

## 右下角可点击全中国水墨小地图（季节底色、水墨装裱边框、闪烁部队光点）

signal jumped_to_hex(q: int, r: int)

var map_view: InkMapView = null
var _pulse_acc: float = 0.0

func _ready() -> void:
	custom_minimum_size = Vector2(216, 144)
	mouse_filter = Control.MOUSE_FILTER_STOP

func _process(delta: float) -> void:
	if not is_visible_in_tree() or map_view == null or map_view.state.is_empty():
		return
	_pulse_acc += delta
	if _pulse_acc >= 0.12:
		_pulse_acc = 0.0
		queue_redraw()

func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT and mb.pressed:
			_jump(mb.position)
	elif event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		if (mm.button_mask & MOUSE_BUTTON_MASK_LEFT) != 0:
			_jump(mm.position)

func _jump(pos: Vector2) -> void:
	var q := clampi(int((pos.x / maxf(1.0, size.x)) * float(HexMath.MAP_W)), 0, HexMath.MAP_W - 1)
	var r := clampi(int((pos.y / maxf(1.0, size.y)) * float(HexMath.MAP_H)), 0, HexMath.MAP_H - 1)
	jumped_to_hex.emit(q, r)

func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), Color("#d8cdb4"))
	if map_view == null or map_view.state.is_empty():
		_draw_ink_frame()
		return
	var st := map_view.state
	var sx := size.x / float(HexMath.MAP_W)
	var sy := size.y / float(HexMath.MAP_H)
	var terrain: PackedStringArray = st["terrain"]
	var bounds: Dictionary = st.get("bounds", {})
	var season := GameStateBuilder.get_season(int(st.get("month", 1)))
	var pal: Dictionary = InkMapView.SEASON_TERRAIN_COLORS[season]

	# Seasonal terrain sampling every 2 hexes
	for r in range(0, HexMath.MAP_H, 2):
		for q in range(0, HexMath.MAP_W, 2):
			var t := terrain[r * HexMath.MAP_W + q]
			var col: Color = pal.get(t, pal["grass"])
			if t == "river":
				col = col.darkened(0.06)
			elif t == "forest":
				col = col.darkened(0.08)
			elif t == "mountain":
				col = col.darkened(0.12)
			if bounds.size() > 0:
				if q < int(bounds["q_min"]) or q > int(bounds["q_max"]) or r < int(bounds["r_min"]) or r > int(bounds["r_max"]):
					col = col.darkened(0.42)
			draw_rect(Rect2(float(q) * sx, float(r) * sy, sx * 2.0 + 0.5, sy * 2.0 + 0.5), col)

	# Active fires (tiny flickering vermilion dots)
	var blink := 0.5 + 0.5 * sin(float(Time.get_ticks_msec()) * 0.008)
	for fk in st.get("fires", {}).keys():
		var fi: Dictionary = st["fires"][fk]
		draw_circle(Vector2(float(fi["q"]) * sx, float(fi["r"]) * sy), 1.8 + blink * 0.8, Color(0.95, 0.35, 0.14, 0.88))

	# Settlements (cities, passes, ports)
	for sid in st["settlements"].keys():
		var s: Dictionary = st["settlements"][sid]
		var owner := str(s["owner"])
		var col := Color(str(st["factions"][owner]["color"])) if owner != "" and st["factions"].has(owner) else Color("#7d7567")
		var sp := Vector2(float(s["q"]) * sx, float(s["r"]) * sy)
		var kind := str(s["kind"])
		if kind == "city":
			var rad := 3.8 if str(s.get("size", "")) == "large" else 3.2
			draw_circle(sp, rad + 0.8, Color("#241d17"))
			draw_circle(sp, rad, col)
		elif kind == "port":
			draw_circle(sp, 2.5, Color("#d9ecf0"))
			draw_circle(sp, 1.8, col)
		else:
			draw_rect(Rect2(sp - Vector2(2.0, 2.0), Vector2(4.0, 4.0)), Color("#241d17"), true)
			draw_rect(Rect2(sp - Vector2(1.4, 1.4), Vector2(2.8, 2.8)), col, true)

	# Blinking unit light dots
	var unit_pulse := 0.48 + 0.52 * sin(float(Time.get_ticks_msec()) * 0.0065)
	for uid in st["units"].keys():
		var u: Dictionary = st["units"][uid]
		if int(u.get("troops", 0)) <= 0:
			continue
		var fid := str(u["faction"])
		var col := Color(str(st["factions"][fid]["color"])) if st["factions"].has(fid) else Color.WHITE
		var up := Vector2(float(u["q"]) * sx, float(u["r"]) * sy)
		draw_circle(up, 2.2 + unit_pulse * 1.4, Color(1.0, 0.96, 0.78, unit_pulse * 0.55))
		draw_rect(Rect2(up - Vector2(1.6, 1.6), Vector2(3.2, 3.2)), col.lightened(0.18 * unit_pulse))

	# Camera viewport box with soft light inner halo
	var tl := map_view.screen_to_world(Vector2.ZERO)
	var br := map_view.screen_to_world(map_view.size)
	var world_w := HexMath.SQRT3 * InkMapView.HEX_SIZE * float(HexMath.MAP_W)
	var world_h := 1.5 * InkMapView.HEX_SIZE * float(HexMath.MAP_H)
	var rx := (tl.x / world_w) * size.x
	var ry := (tl.y / world_h) * size.y
	var rw := ((br.x - tl.x) / world_w) * size.x
	var rh := ((br.y - tl.y) / world_h) * size.y
	var view_rect := Rect2(rx, ry, rw, rh)
	draw_rect(view_rect.grow(0.8), Color(1.0, 0.95, 0.82, 0.52), false, 1.0)
	draw_rect(view_rect, Color("#a82c22"), false, 1.6)

	_draw_ink_frame()

func _draw_ink_frame() -> void:
	# Multi-layer ink scroll mounting border
	draw_rect(Rect2(Vector2.ZERO, size), Color("#3a2f24"), false, 3.0)
	draw_rect(Rect2(Vector2(2.5, 2.5), size - Vector2(5.0, 5.0)), Color("#c9aa63"), false, 1.0)
	var c := Color("#2e241b")
	var t := 8.0
	# Subtle scroll corner ticks
	draw_line(Vector2(2, t), Vector2(t, 2), c, 1.6)
	draw_line(Vector2(size.x - t, 2), Vector2(size.x - 2, t), c, 1.6)
	draw_line(Vector2(2, size.y - t), Vector2(t, size.y - 2), c, 1.6)
	draw_line(Vector2(size.x - t, size.y - 2), Vector2(size.x - 2, size.y - t), c, 1.6)
