class_name MinimapView
extends Control

## 右下角可点击全中国水墨小地图

signal jumped_to_hex(q: int, r: int)

var map_view: InkMapView = null

func _ready() -> void:
	custom_minimum_size = Vector2(216, 144)
	mouse_filter = Control.MOUSE_FILTER_STOP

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
		return
	var st := map_view.state
	var sx := size.x / float(HexMath.MAP_W)
	var sy := size.y / float(HexMath.MAP_H)
	var terrain: PackedStringArray = st["terrain"]

	# Coarsely sample terrain every 2 hexes for fast crisp drawing
	for r in range(0, HexMath.MAP_H, 2):
		for q in range(0, HexMath.MAP_W, 2):
			var t := terrain[r * HexMath.MAP_W + q]
			var col := Color("#b7c29c")
			if t == "river": col = Color("#5b8a99")
			elif t == "mountain": col = Color("#74756a")
			elif t == "forest": col = Color("#6c8861")
			elif t == "sand": col = Color("#d4bf92")
			draw_rect(Rect2(float(q) * sx, float(r) * sy, sx * 2.0 + 0.5, sy * 2.0 + 0.5), col)

	# Settlements
	for sid in st["settlements"].keys():
		var s: Dictionary = st["settlements"][sid]
		var owner := str(s["owner"])
		var col := Color(str(st["factions"][owner]["color"])) if owner != "" and st["factions"].has(owner) else Color("#7d7567")
		var rad := 3.5 if str(s["kind"]) == "city" else 2.2
		draw_circle(Vector2(float(s["q"]) * sx, float(s["r"]) * sy), rad, col)

	# Units
	for uid in st["units"].keys():
		var u: Dictionary = st["units"][uid]
		var fid := str(u["faction"])
		var col := Color(str(st["factions"][fid]["color"])) if st["factions"].has(fid) else Color.WHITE
		draw_rect(Rect2(float(u["q"]) * sx - 1.5, float(u["r"]) * sy - 1.5, 3.0, 3.0), col)

	# Camera viewport box
	var tl := map_view.screen_to_world(Vector2.ZERO)
	var br := map_view.screen_to_world(map_view.size)
	var world_w := HexMath.SQRT3 * InkMapView.HEX_SIZE * float(HexMath.MAP_W)
	var world_h := 1.5 * InkMapView.HEX_SIZE * float(HexMath.MAP_H)
	var rx := (tl.x / world_w) * size.x
	var ry := (tl.y / world_h) * size.y
	var rw := ((br.x - tl.x) / world_w) * size.x
	var rh := ((br.y - tl.y) / world_h) * size.y
	draw_rect(Rect2(rx, ry, rw, rh), Color("#9e3328"), false, 1.5)
	draw_rect(Rect2(Vector2.ZERO, size), Color("#6e5f48"), false, 2.0)
