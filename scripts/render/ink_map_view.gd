class_name InkMapView
extends Control

## 60fps 视锥裁剪批量绘制 96x64 水墨六角格大地图
## 支持四季色调与山水细节、42城+10关+12港立体水墨建筑、城周1-3级吸收合并建筑、
## 造币厂/谷仓金色光环连线、野外设施虚线射程圈、战法朱砂瞄准箭头、部队平滑行军动画与 6 类水墨战斗特效

signal hex_clicked(q: int, r: int, button: int)
signal hex_hovered(q: int, r: int)

const HEX_SIZE: float = 28.0
const MOVE_ANIM_DURATION: float = 0.36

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

# Phase 1 RTK11 enhancements: map overlay layers & live on-map build/absorb-merge preview
var map_layer_mode: String = "standard" # "standard" | "faction" | "troops" | "order" | "corps"
var build_mode_sid: String = ""
var build_mode_kind: String = ""

var _hex_poly: PackedVector2Array = HexMath.build_hex_polygon(HEX_SIZE + 0.6)
var _hex_outline: PackedVector2Array = HexMath.build_hex_polygon(HEX_SIZE)
var _hex_inner: PackedVector2Array = HexMath.build_hex_polygon(HEX_SIZE * 0.82)
var _dragging: bool = false
var _drag_moved: bool = false
var _drag_start: Vector2 = Vector2.ZERO
var _cam_start: Vector2 = Vector2.ZERO
var _anim_t: float = 0.0
var _idle_redraw_acc: float = 0.0

# Visual FX & smooth march state
var _floaters: Array[Dictionary] = []
var _move_anims: Dictionary = {} # uid -> {points: Array[Vector2], elapsed: float, duration: float, dust_t: float}
var _vfx_list: Array[Dictionary] = []
var _particles: Array[Dictionary] = []
var _shake_time: float = 0.0
var _shake_duration: float = 0.0
var _shake_amp: float = 0.0
var _flash_alpha: float = 0.0
var _flash_color: Color = Color(1.0, 0.96, 0.80)

# Pointy-top neighbor edge vertex indices matching HexMath odd-r dir_idx:
# 0:东(0°), 1:东北(-60°), 2:西北(-120°), 3:西(180°), 4:西南(120°), 5:东南(60°)
# build_hex_polygon starts at -30° and steps +60° clockwise in screen coords (y-down).
const DIR_EDGE_VERTS: Array = [
	Vector2i(0, 1), # dir 0 东: -30° -> +30°
	Vector2i(5, 0), # dir 1 东北: -90° -> -30°
	Vector2i(4, 5), # dir 2 西北: -150° -> -90°
	Vector2i(3, 4), # dir 3 西: +150° -> -150°
	Vector2i(2, 3), # dir 4 西南: +90° -> +150°
	Vector2i(1, 2), # dir 5 东南: +30° -> +90°
]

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
	{"grass": Color("#c9be8d"), "road": Color("#dbcca8"), "waste": Color("#c8b48e"), "forest": Color("#8f6f46"),
	 "swamp": Color("#8c9178"), "poison": Color("#7d6278"), "ford": Color("#90abaa"), "river": Color("#5a828f"),
	 "cliffroad": Color("#a28d6e"), "mountain": Color("#7c776b"), "sand": Color("#dac092"), "settlement": Color("#c8b08a")},
	# Winter 冬
	{"grass": Color("#d6d7cf"), "road": Color("#dcd6c8"), "waste": Color("#c7c4ba"), "forest": Color("#8e9990"),
	 "swamp": Color("#a6b0ab"), "poison": Color("#8c7c8f"), "ford": Color("#a8bcc0"), "river": Color("#7596a3"),
	 "cliffroad": Color("#b2a898"), "mountain": Color("#969894"), "sand": Color("#d8d0bd"), "settlement": Color("#cdc4b4")},
]

const SEASON_FOREST_PALETTES: Array = [
	# Spring 春: 嫩绿
	[Color("#4c7443"), Color("#689855"), Color("#3e5e39"), Color("#8cb369")],
	# Summer 夏: 苍翠
	[Color("#2f5c35"), Color("#3e7344"), Color("#24492b"), Color("#4f8752")],
	# Autumn 秋: 赭红
	[Color("#96422c"), Color("#b86830"), Color("#723426"), Color("#cf8d3a")],
	# Winter 冬: 枯灰
	[Color("#78776e"), Color("#918f85"), Color("#5d5c55"), Color("#b5b3a8")],
]

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	focus_mode = Control.FOCUS_CLICK
	clip_contents = true

func _notification(what: int) -> void:
	if what == NOTIFICATION_MOUSE_EXIT and hovered_hex.x >= 0:
		hovered_hex = Vector2i(-1, -1)
		queue_redraw()

func _process(delta: float) -> void:
	_anim_t += delta
	_idle_redraw_acc += delta

	# Keyboard camera pan (WASD / Arrow keys)
	var pan := Vector2.ZERO
	var vp := get_viewport()
	if vp != null and not (vp.gui_get_focus_owner() is LineEdit):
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

	# Screen shake decay
	if _shake_time > 0.0:
		_shake_time = maxf(0.0, _shake_time - delta)
		need_redraw = true

	# Screen flash decay
	if _flash_alpha > 0.0:
		_flash_alpha = maxf(0.0, _flash_alpha - delta * 2.8)
		need_redraw = true

	# Smooth unit march animations
	if _move_anims.size() > 0:
		var finished: Array[String] = []
		for uid in _move_anims.keys():
			var anim: Dictionary = _move_anims[uid]
			anim["elapsed"] = float(anim["elapsed"]) + delta
			anim["dust_t"] = float(anim["dust_t"]) + delta
			var dur := maxf(0.01, float(anim["duration"]))
			var t := clampf(float(anim["elapsed"]) / dur, 0.0, 1.0)
			if float(anim["dust_t"]) >= 0.045 and t < 0.96:
				anim["dust_t"] = 0.0
				var pos := _sample_polyline(anim["points"], _ease_out_cubic(t))
				for _i in range(2):
					var jitter := Vector2(randf_range(-6.0, 6.0), randf_range(4.0, 10.0))
					_spawn_particle(
						pos + jitter,
						Vector2(randf_range(-18.0, 18.0), randf_range(-16.0, -4.0)),
						randf_range(2.6, 5.2),
						Color(0.84, 0.77, 0.62, 0.65),
						randf_range(0.28, 0.45),
						10.0,
						"dust"
					)
			if float(anim["elapsed"]) >= dur:
				finished.append(str(uid))
		for uid in finished:
			_move_anims.erase(uid)
		need_redraw = true

	# VFX animations
	if _vfx_list.size() > 0:
		for i in range(_vfx_list.size() - 1, -1, -1):
			var v: Dictionary = _vfx_list[i]
			v["elapsed"] = float(v["elapsed"]) + delta
			var dur := maxf(0.01, float(v["duration"]))
			if str(v["kind"]) == "arrow" and not bool(v.get("impacted", false)) and float(v["elapsed"]) >= dur * 0.78:
				v["impacted"] = true
				var tp: Vector2 = v["to_pos"]
				for _k in range(7):
					var ang := randf_range(0.0, TAU)
					var spd := randf_range(28.0, 82.0)
					_spawn_particle(tp, Vector2(cos(ang), sin(ang)) * spd, randf_range(1.8, 3.4), Color("#e6b655"), randf_range(0.2, 0.36), 60.0, "spark")
			if float(v["elapsed"]) >= dur:
				_vfx_list.remove_at(i)
		need_redraw = true

	# Particles update
	if _particles.size() > 0:
		for i in range(_particles.size() - 1, -1, -1):
			var p: Dictionary = _particles[i]
			p["life"] = float(p["life"]) - delta
			if float(p["life"]) <= 0.0:
				_particles.remove_at(i)
				continue
			var vel: Vector2 = p["vel"]
			vel.y += float(p["gravity"]) * delta
			p["vel"] = vel
			p["pos"] = (p["pos"] as Vector2) + vel * delta
		need_redraw = true

	# Floaters update
	if _floaters.size() > 0:
		for i in range(_floaters.size() - 1, -1, -1):
			_floaters[i]["life"] = float(_floaters[i]["life"]) - delta
			if float(_floaters[i]["life"]) <= 0.0:
				_floaters.remove_at(i)
		need_redraw = true

	if is_visible_in_tree() and not state.is_empty():
		if need_redraw or state.get("fires", {}).size() > 0 or _idle_redraw_acc >= 0.08:
			_idle_redraw_acc = 0.0
			queue_redraw()

func center_on_hex(q: int, r: int, target_zoom: float = -1.0) -> void:
	cam_pos = HexMath.hex_to_world(q, r, HEX_SIZE)
	if target_zoom > 0.0:
		zoom = clampf(target_zoom, 0.32, 1.85)
	_clamp_camera()
	queue_redraw()

func add_floater(q: int, r: int, text: String, col: Color = Color("#9e3328")) -> void:
	_floaters.append({"q": q, "r": r, "text": text, "color": col, "life": 1.6, "max_life": 1.6, "size": 18})
	queue_redraw()

func animate_unit_move(uid: String, path_hexes: Array) -> void:
	var pts: Array[Vector2] = []
	for h in path_hexes:
		if h is Vector2i:
			pts.append(HexMath.hex_to_world(h.x, h.y, HEX_SIZE))
		elif h is Array and h.size() >= 2:
			pts.append(HexMath.hex_to_world(int(h[0]), int(h[1]), HEX_SIZE))
		elif h is String and "," in h:
			var v := HexMath.parse_key(h)
			pts.append(HexMath.hex_to_world(v.x, v.y, HEX_SIZE))
	if pts.size() < 2:
		return
	_move_anims[uid] = {
		"points": pts,
		"elapsed": 0.0,
		"duration": MOVE_ANIM_DURATION,
		"dust_t": 0.0,
	}
	queue_redraw()

func spawn_vfx(kind: String, from_hex: Vector2i, to_hex: Vector2i, label: String = "") -> void:
	var fp := HexMath.hex_to_world(from_hex.x, from_hex.y, HEX_SIZE)
	var tp := HexMath.hex_to_world(to_hex.x, to_hex.y, HEX_SIZE)
	match kind:
		"slash":
			_vfx_list.append({
				"kind": "slash",
				"from_pos": fp,
				"to_pos": tp,
				"elapsed": 0.0,
				"duration": 0.38,
				"angle": (tp - fp).angle() if fp.distance_to(tp) > 2.0 else -0.6,
			})
			for _i in range(14):
				var ang := randf_range(0.0, TAU)
				var spd := randf_range(55.0, 145.0)
				var col := Color("#ffd966") if (_i % 2 == 0) else Color("#d93f2b")
				_spawn_particle(tp, Vector2(cos(ang), sin(ang)) * spd, randf_range(2.2, 4.2), col, randf_range(0.22, 0.42), 90.0, "spark")
			if label != "":
				add_floater(to_hex.x, to_hex.y, label, Color("#b83324"))
		"arrow":
			var offsets: Array = [-0.26, -0.13, 0.0, 0.13, 0.26]
			var arrows: Array = []
			for i in range(5):
				arrows.append({
					"delay": float(i) * 0.045,
					"arc_h": 42.0 + float(i % 3) * 14.0,
					"side": float(offsets[i]) * 26.0,
				})
			_vfx_list.append({
				"kind": "arrow",
				"from_pos": fp,
				"to_pos": tp,
				"elapsed": 0.0,
				"duration": 0.56,
				"arrows": arrows,
				"impacted": false,
			})
			if label != "":
				add_floater(to_hex.x, to_hex.y, label, Color("#8f2c22"))
		"fire":
			_vfx_list.append({
				"kind": "fire",
				"from_pos": fp,
				"to_pos": tp,
				"elapsed": 0.0,
				"duration": 0.68,
			})
			for _i in range(26):
				var ang := randf_range(0.0, TAU)
				var spd := randf_range(35.0, 120.0)
				var col := Color("#ffbe3d") if (_i % 3 == 0) else (Color("#e85320") if (_i % 3 == 1) else Color("#9e2418"))
				_spawn_particle(tp + Vector2(randf_range(-8, 8), randf_range(-8, 8)), Vector2(cos(ang), sin(ang)) * spd + Vector2(0, -35), randf_range(2.8, 6.2), col, randf_range(0.35, 0.72), -45.0, "ember")
			if label != "":
				add_floater(to_hex.x, to_hex.y, label, Color("#d4461d"))
		"lightning":
			var bolts: Array = []
			var cur := tp + Vector2(randf_range(-18.0, 18.0), -180.0)
			bolts.append(cur)
			var segs := 8
			for i in range(1, segs):
				var frac := float(i) / float(segs)
				var nxt := Vector2(lerpf(bolts[0].x, tp.x, frac) + randf_range(-20.0, 20.0), lerpf(bolts[0].y, tp.y, frac))
				bolts.append(nxt)
			bolts.append(tp)
			_vfx_list.append({
				"kind": "lightning",
				"from_pos": fp,
				"to_pos": tp,
				"elapsed": 0.0,
				"duration": 0.44,
				"bolt": bolts,
			})
			_flash_alpha = 0.42
			_flash_color = Color(1.0, 0.98, 0.84)
			_shake_amp = 5.5
			_shake_duration = 0.22
			_shake_time = 0.22
			for _i in range(16):
				var ang := randf_range(0.0, TAU)
				var spd := randf_range(50.0, 140.0)
				_spawn_particle(tp, Vector2(cos(ang), sin(ang)) * spd, randf_range(2.0, 3.8), Color("#fff3a1"), randf_range(0.22, 0.4), 40.0, "spark")
			if label != "":
				add_floater(to_hex.x, to_hex.y, label, Color("#d99c1e"))
		"crit":
			_shake_amp = 9.0
			_shake_duration = 0.30
			_shake_time = 0.30
			_flash_alpha = 0.28
			_flash_color = Color(1.0, 0.86, 0.56)
			_vfx_list.append({
				"kind": "crit",
				"from_pos": fp,
				"to_pos": tp,
				"elapsed": 0.0,
				"duration": 1.05,
				"label": label if label != "" else "会心一击！",
			})
			for _i in range(18):
				var ang := randf_range(0.0, TAU)
				var spd := randf_range(60.0, 165.0)
				_spawn_particle(tp, Vector2(cos(ang), sin(ang)) * spd, randf_range(2.5, 4.8), Color("#f5c74c") if _i % 2 == 0 else Color("#d93c2a"), randf_range(0.3, 0.55), 55.0, "spark")
		"capture":
			_shake_amp = 4.0
			_shake_duration = 0.20
			_shake_time = 0.20
			_vfx_list.append({
				"kind": "capture",
				"from_pos": fp,
				"to_pos": tp,
				"elapsed": 0.0,
				"duration": 1.25,
				"label": label if label != "" else "攻陷！",
			})
			for _i in range(28):
				var ang := randf_range(0.0, TAU)
				var spd := randf_range(40.0, 130.0)
				var col := Color("#f5cf5b") if _i % 2 == 0 else Color("#c9382a")
				_spawn_particle(tp, Vector2(cos(ang), sin(ang)) * spd + Vector2(0, -25), randf_range(2.6, 5.0), col, randf_range(0.45, 0.9), 45.0, "gold")
		_:
			if label != "":
				add_floater(to_hex.x, to_hex.y, label, Color("#9e3328"))
	queue_redraw()

func screen_to_world(sp: Vector2) -> Vector2:
	return (sp - size * 0.5) / zoom + cam_pos

func world_to_screen(wp: Vector2) -> Vector2:
	return (wp - cam_pos) * zoom + size * 0.5

func _spawn_particle(pos: Vector2, vel: Vector2, rad: float, col: Color, life: float, gravity: float, shape: String) -> void:
	_particles.append({
		"pos": pos,
		"vel": vel,
		"rad": rad,
		"color": col,
		"life": life,
		"max_life": life,
		"gravity": gravity,
		"shape": shape,
	})

func _ease_out_cubic(t: float) -> float:
	var inv := 1.0 - t
	return 1.0 - inv * inv * inv

func _sample_polyline(pts: Array, t: float) -> Vector2:
	if pts.is_empty():
		return Vector2.ZERO
	if pts.size() == 1:
		return pts[0]
	var total := 0.0
	var seg_lens: Array[float] = []
	for i in range(pts.size() - 1):
		var d := (pts[i] as Vector2).distance_to(pts[i + 1] as Vector2)
		seg_lens.append(d)
		total += d
	if total <= 0.001:
		return pts[pts.size() - 1]
	var target := clampf(t, 0.0, 1.0) * total
	var acc := 0.0
	for i in range(seg_lens.size()):
		if acc + seg_lens[i] >= target or i == seg_lens.size() - 1:
			var local_t := (target - acc) / maxf(0.001, seg_lens[i])
			return (pts[i] as Vector2).lerp(pts[i + 1] as Vector2, clampf(local_t, 0.0, 1.0))
		acc += seg_lens[i]
	return pts[pts.size() - 1]

func _get_unit_visual_pos(uid: String, default_pos: Vector2) -> Vector2:
	if _move_anims.has(uid):
		var anim: Dictionary = _move_anims[uid]
		var dur := maxf(0.01, float(anim["duration"]))
		var t := clampf(float(anim["elapsed"]) / dur, 0.0, 1.0)
		return _sample_polyline(anim["points"], _ease_out_cubic(t))
	return default_pos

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

func _is_water_terrain(t: String) -> bool:
	return t == "river" or t == "ford"

func _draw() -> void:
	# Xuan paper outer background
	draw_rect(Rect2(Vector2.ZERO, size), Color("#e6dcc4"))
	if state.is_empty() or not state.has("terrain"):
		return
	var font := InkTheme.get_font()
	var season := GameStateBuilder.get_season(int(state.get("month", 1)))
	var pal: Dictionary = SEASON_TERRAIN_COLORS[season]
	var fpal: Array = SEASON_FOREST_PALETTES[season]
	var terrain: PackedStringArray = state["terrain"]
	var bounds: Dictionary = state.get("bounds", {})

	var shake_off := Vector2.ZERO
	if _shake_time > 0.0 and _shake_duration > 0.0:
		var decay := _shake_time / _shake_duration
		shake_off = Vector2(
			sin(_anim_t * 62.0) * _shake_amp * decay,
			cos(_anim_t * 53.0) * _shake_amp * decay * 0.85
		)

	draw_set_transform(size * 0.5 - cam_pos * zoom + shake_off, 0.0, Vector2(zoom, zoom))

	# Viewport culling in hex coordinates
	var tl := screen_to_world(Vector2(-80, -80))
	var br := screen_to_world(size + Vector2(80, 80))
	var r_min := maxi(0, int(floor(tl.y / (1.5 * HEX_SIZE))) - 2)
	var r_max := mini(HexMath.MAP_H - 1, int(ceil(br.y / (1.5 * HEX_SIZE))) + 2)
	var q_min := maxi(0, int(floor(tl.x / (HexMath.SQRT3 * HEX_SIZE))) - 2)
	var q_max := mini(HexMath.MAP_W - 1, int(ceil(br.x / (HexMath.SQRT3 * HEX_SIZE))) + 2)

	var grid_col := Color(0.22, 0.18, 0.13, 0.16)
	var wave_shift := sin(_anim_t * 2.1) * 2.0
	var pts := PackedVector2Array()
	pts.resize(6)
	var inner_pts := PackedVector2Array()
	inner_pts.resize(6)
	var out_pts := PackedVector2Array()
	out_pts.resize(7)

	# 1. Draw visible terrain hexes (Xuan-paper ink wash + seasonal landscapes)
	for r in range(r_min, r_max + 1):
		for q in range(q_min, q_max + 1):
			var c := HexMath.hex_to_world(q, r, HEX_SIZE)
			var t := terrain[r * HexMath.MAP_W + q]
			var col: Color = pal.get(t, pal["grass"])

			# Multi-frequency deterministic ink-wash mottling
			var h1 := (q * 13 + r * 29 + (q ^ r) * 7) % 11
			var shade := float(h1 - 5) * 0.0085
			var warm := float(((q * 7 + r * 17) % 5) - 2) * 0.006
			col = Color(
				clampf(col.r + shade + warm, 0.0, 1.0),
				clampf(col.g + shade, 0.0, 1.0),
				clampf(col.b + shade - warm * 0.5, 0.0, 1.0)
			)

			# Challenge bounds dim outside area
			var dimmed_out := false
			if bounds.size() > 0:
				if q < int(bounds["q_min"]) or q > int(bounds["q_max"]) or r < int(bounds["r_min"]) or r > int(bounds["r_max"]):
					col = col.darkened(0.45)
					dimmed_out = true

			for i in range(6):
				pts[i] = c + _hex_poly[i]
			draw_colored_polygon(pts, col)

			# Subtle Xuan-paper wet-edge ink pooling inside hex (lighter center for blue-green mountain wash)
			if zoom > 0.48 and not dimmed_out:
				for i in range(6):
					inner_pts[i] = c + _hex_inner[i]
				var wash_col := col.lightened(0.055) if t in ["grass", "sand", "road", "ford"] else col.darkened(0.04)
				wash_col.a = 0.34
				draw_colored_polygon(inner_pts, wash_col)

			if show_grid and zoom > 0.42:
				for i in range(6):
					out_pts[i] = c + _hex_outline[i]
				out_pts[6] = out_pts[0]
				draw_polyline(out_pts, grid_col, 1.0)

			# Procedural ink-wash landscape details
			if t == "mountain" and zoom > 0.33:
				_draw_mountain(c, q, r, season)
				if zoom > 0.38 and ((q * 11 + r * 7) % 5 == 0):
					_draw_mountain_mist(c, q, r)
			elif t == "forest" and zoom > 0.42:
				_draw_forest(c, q, r, season, fpal)
			elif t == "river":
				_draw_river(c, q, r, terrain, wave_shift)
			elif t == "ford":
				_draw_ford(c, q, r, terrain, wave_shift)
			elif t == "road" and zoom > 0.38:
				_draw_road(c, q, r, terrain)
			elif t == "cliffroad" and zoom > 0.38:
				_draw_cliffroad(c, q, r, terrain)
			elif t == "poison" and zoom > 0.40:
				_draw_poison(c, q, r)
			elif t == "swamp" and zoom > 0.42:
				_draw_swamp(c, q, r)
			elif t == "sand" and zoom > 0.55 and ((q + r * 3) % 3 == 0):
				draw_arc(c + Vector2(-4, 4), 10.0, PI * 1.15, PI * 1.85, 7, Color(0.62, 0.50, 0.30, 0.28), 1.2)
			elif t == "grass" and zoom > 0.65 and ((q * 5 + r * 11) % 7 == 0):
				var gc := c + Vector2(float(((q * 3) % 9) - 4), float(((r * 5) % 9) - 4))
				draw_line(gc, gc + Vector2(-2.5, -4.5), Color(0.28, 0.38, 0.22, 0.28), 1.0)
				draw_line(gc, gc + Vector2(1.5, -5.0), Color(0.28, 0.38, 0.22, 0.26), 1.0)

	# 2. Draw gold aura links between mint<->market and granary<->farm
	var plots: Dictionary = state.get("plots", {})
	_draw_domestic_links(plots, q_min - 1, q_max + 1, r_min - 1, r_max + 1)

	# 2b. Draw city domestic plots (Lv.1-3 absorbed gold double frame, scaffolds)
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
		# Soft hexagonal plot ownership ring
		draw_arc(pc, HEX_SIZE * 0.72, 0, TAU, 6, Color(fcol.r, fcol.g, fcol.b, 0.38), 1.6)
		var bkind := str(p["building"])
		if bkind != "":
			var bdef: Dictionary = DomesticEngine.BUILDINGS.get(bkind, {})
			var short := str(bdef.get("short", "建"))
			var lv := int(p["level"])
			var building_now := int(p["build_xuns_left"]) > 0
			var box_col := Color("#8c7348") if building_now else (Color("#2f695e") if bkind in ["mint", "granary", "strategy_hall"] else Color("#524536"))
			if lv == 2 and not building_now:
				box_col = box_col.lightened(0.08)
			elif lv >= 3 and not building_now:
				box_col = Color("#8f2c22")

			var rect := Rect2(pc - Vector2(11, 11), Vector2(22, 22))
			draw_rect(Rect2(pc - Vector2(10, 10), Vector2(22, 22)), Color(0.08, 0.06, 0.04, 0.32), true)
			draw_rect(rect, box_col, true)

			if building_now:
				# Bamboo scaffolding diagonal hatching (施工脚手架斜纹)
				var scaf_col := Color(0.95, 0.85, 0.58, 0.42)
				draw_line(pc + Vector2(-10, -2), pc + Vector2(-2, -10), scaf_col, 1.2)
				draw_line(pc + Vector2(-10, 6), pc + Vector2(6, -10), scaf_col, 1.2)
				draw_line(pc + Vector2(-4, 10), pc + Vector2(10, -4), scaf_col, 1.2)
				draw_line(pc + Vector2(4, 10), pc + Vector2(10, 4), scaf_col, 1.2)
				draw_rect(rect, Color("#e8cf8e"), false, 1.4)
			elif lv >= 3:
				# Lv.3 Absorbed Building: Double golden frame + star crest
				draw_rect(rect.grow(2.2), Color("#d49e32"), false, 1.8)
				draw_rect(rect, Color("#ffea9e"), false, 1.5)
				_draw_star4(pc + Vector2(10, -10), 4.6, Color("#ffe982"), Color("#8c5812"))
			elif lv == 2:
				draw_rect(rect, Color("#f2e0a8"), false, 1.6)
			else:
				draw_rect(rect, Color("#f2e7ce"), false, 1.2)

			if zoom > 0.52:
				draw_string(font, pc + Vector2(-7, 5), short, HORIZONTAL_ALIGNMENT_LEFT, -1, 14, Color("#f7f1e3"))
				if building_now:
					draw_string(font, pc + Vector2(3, -3), "筑", HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color("#ffe38d"))
				else:
					draw_string(font, pc + Vector2(5, 11), str(lv), HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color("#ffe38d"))

	# Optional highlighted domestic plots
	if highlight_plots.size() > 0:
		var pulse := 0.55 + 0.35 * sin(_anim_t * 5.0)
		for hp in highlight_plots:
			var pc := HexMath.hex_to_world(hp.x, hp.y, HEX_SIZE)
			for i in range(6):
				out_pts[i] = pc + _hex_outline[i] * 0.90
			out_pts[6] = out_pts[0]
			draw_polyline(out_pts, Color(0.95, 0.78, 0.25, pulse), 2.4)

	# 3. Draw field facilities & dashed range ring on hover/select
	var facs: Dictionary = state.get("facilities", {})
	for fk in facs.keys():
		var f: Dictionary = facs[fk]
		var fq := int(f["q"])
		var fr := int(f["r"])
		if fq < q_min - 3 or fq > q_max + 3 or fr < r_min - 3 or fr > r_max + 3:
			continue
		var fc := HexMath.hex_to_world(fq, fr, HEX_SIZE)
		var fkind := str(f["kind"])
		var fdef: Dictionary = FacilityEngine.FACILITIES.get(fkind, {})
		var owner := str(f.get("owner", ""))
		var fpos := Vector2i(fq, fr)

		# Range ring if hovered or selected
		if fpos == hovered_hex or fpos == selected_hex:
			var rng := int(fdef.get("range", 0))
			if fkind == "arrow_tower" and state.get("factions", {}).has(owner) and state["factions"][owner].get("unlocked_techs", []).has("defense_2"):
				rng = 3
			if rng > 0:
				var rad_px := (float(rng) + 0.45) * HexMath.SQRT3 * HEX_SIZE
				var ring_col := Color(0.86, 0.32, 0.20, 0.72) if fkind in ["fire_orb", "fire_seed", "inferno_orb", "arrow_tower"] else Color(0.24, 0.56, 0.50, 0.72)
				draw_circle(fc, rad_px, Color(ring_col.r, ring_col.g, ring_col.b, 0.08))
				_draw_dashed_circle(fc, rad_px, ring_col, 2.0, 28)

		if fq < q_min or fq > q_max or fr < r_min or fr > r_max:
			continue

		var is_fire := fkind in ["fire_orb", "fire_seed", "inferno_orb"]
		var col := Color("#c84b28") if is_fire else (Color("#524e42") if fkind == "stone_maze" else Color("#4a5346"))
		draw_circle(fc + Vector2(1, 2), 12.5, Color(0, 0, 0, 0.32))
		draw_circle(fc, 12.0, col)
		if is_fire:
			var glow := 1.0 + sin(_anim_t * 6.5 + float(fq)) * 0.14
			draw_arc(fc, 13.5 * glow, 0, TAU, 16, Color(0.98, 0.72, 0.25, 0.65), 1.6)
		draw_arc(fc, 12.0, 0, TAU, 14, Color("#f2e7ce"), 1.5)
		draw_string(font, fc + Vector2(-7, 5), str(fdef.get("short", "设")), HORIZONTAL_ALIGNMENT_LEFT, -1, 13, Color("#fff5df"))

	# 4. Draw reachable / attack highlight overlays
	for hk in reachable_hexes.keys():
		var hp := HexMath.parse_key(hk)
		var hc := HexMath.hex_to_world(hp.x, hp.y, HEX_SIZE)
		for i in range(6):
			pts[i] = hc + _hex_outline[i] * 0.92
		draw_colored_polygon(pts, Color(0.24, 0.56, 0.58, 0.32))
		for i in range(6):
			out_pts[i] = hc + _hex_outline[i] * 0.92
		out_pts[6] = out_pts[0]
		draw_polyline(out_pts, Color(0.18, 0.48, 0.50, 0.48), 1.2)
	for hk in attack_hexes.keys():
		var hp := HexMath.parse_key(hk)
		var hc := HexMath.hex_to_world(hp.x, hp.y, HEX_SIZE)
		for i in range(6):
			pts[i] = hc + _hex_outline[i] * 0.92
		draw_colored_polygon(pts, Color(0.78, 0.20, 0.16, 0.36))
		for i in range(6):
			out_pts[i] = hc + _hex_outline[i] * 0.92
		out_pts[6] = out_pts[0]
		draw_polyline(out_pts, Color(0.86, 0.22, 0.16, 0.68), 1.6)

	# 5. Draw settlements (42 cities, 10 passes, 12 ports) with ink architecture & waving banners
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		var sq := int(s["q"])
		var sr := int(s["r"])
		if sq < q_min - 2 or sq > q_max + 2 or sr < r_min - 2 or sr > r_max + 2:
			continue
		_draw_settlement(s, font)

	# 6. Draw active fires (flickering ink-vermilion flames)
	for fk in state.get("fires", {}).keys():
		var fi: Dictionary = state["fires"][fk]
		var fq := int(fi["q"])
		var fr := int(fi["r"])
		if fq < q_min - 1 or fq > q_max + 1 or fr < r_min - 1 or fr > r_max + 1:
			continue
		var fc := HexMath.hex_to_world(fq, fr, HEX_SIZE)
		var pulse := 1.0 + sin(_anim_t * 10.0 + float(fq)) * 0.18
		draw_circle(fc, 14.0 * pulse, Color(0.88, 0.25, 0.10, 0.58))
		draw_circle(fc + Vector2(0, -3), 9.0 * pulse, Color(0.99, 0.78, 0.25, 0.85))
		# Dancing tongue tip
		var sway := sin(_anim_t * 14.0 + float(fr)) * 3.0
		draw_colored_polygon(PackedVector2Array([
			fc + Vector2(-5, -2),
			fc + Vector2(sway, -15 * pulse),
			fc + Vector2(5, -2),
		]), Color(0.99, 0.88, 0.42, 0.75))

	# 6b. Hover & selection hex rings (drawn beneath units so unit nameplates & troop micro-badges stay unobstructed)
	if hovered_hex.x >= 0:
		var hc := HexMath.hex_to_world(hovered_hex.x, hovered_hex.y, HEX_SIZE)
		for i in range(6):
			out_pts[i] = hc + _hex_outline[i]
		out_pts[6] = out_pts[0]
		draw_polyline(out_pts, Color(1.0, 0.96, 0.80, 0.78), 2.2)

	if selected_hex.x >= 0:
		var sc := HexMath.hex_to_world(selected_hex.x, selected_hex.y, HEX_SIZE)
		for i in range(6):
			out_pts[i] = sc + _hex_outline[i]
		out_pts[6] = out_pts[0]
		draw_polyline(out_pts, Color("#d43c2c"), 3.2)

	# 7. Draw field units (with smooth path interpolation)
	for uid in state.get("units", {}).keys():
		var u: Dictionary = state["units"][uid]
		if int(u["troops"]) <= 0:
			continue
		var uq := int(u["q"])
		var ur := int(u["r"])
		var raw_pos := HexMath.hex_to_world(uq, ur, HEX_SIZE)
		var uc := _get_unit_visual_pos(str(uid), raw_pos)
		if not _move_anims.has(str(uid)) and (uq < q_min - 1 or uq > q_max + 1 or ur < r_min - 1 or ur > r_max + 1):
			continue
		var fid := str(u["faction"])
		var fcol := Color(str(state["factions"][fid]["color"])) if state["factions"].has(fid) else Color("#777")
		var b_glyph := _branch_glyph(str(u["branch"]))
		var dimmed := bool(u.get("acted", false))
		var token_col := fcol.darkened(0.35) if dimmed else fcol

		draw_circle(uc + Vector2(1.5, 2.5), 16.2, Color(0, 0, 0, 0.40))
		draw_circle(uc, 15.5, token_col)
		draw_arc(uc, 15.5, 0, TAU, 18, Color("#fff5df") if not dimmed else Color("#8f8675"), 2.0)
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

		# Compact dark-lacquer troop count micro-badge below unit token
		if zoom > 0.42:
			var tr_val: int = int(u["troops"])
			var tr_txt: String = _format_troops_compact(tr_val)
			var tr_sz: int = 9
			var tr_tw: float = font.get_string_size(tr_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, tr_sz).x
			var badge_w: float = maxf(28.0, tr_tw + 6.0)
			var badge_rect := Rect2(uc + Vector2(-badge_w * 0.5, 16.5), Vector2(badge_w, 12.5))
			draw_rect(badge_rect, Color(0.08, 0.07, 0.06, 0.90), true)
			draw_rect(badge_rect, InkTheme.BRASS_BORDER, false, 0.9)
			var tr_col: Color = InkTheme.BRASS_LIGHT if hp_ratio > 0.35 else Color("#ff8a73")
			draw_string(font, uc + Vector2(-tr_tw * 0.5, 26.2), tr_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, tr_sz, tr_col)

		if str(u.get("status", "")) != "":
			var sg := "乱" if str(u["status"]) == "stun" else "伪"
			draw_circle(uc + Vector2(12, -11), 8.0, Color("#a32e24"))
			draw_string(font, uc + Vector2(6, -7), sg, HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color("#ffe99a"))

	# 8. Attack aiming arrow preview
	if attack_hexes.size() > 0 and selected_hex.x >= 0 and hovered_hex.x >= 0:
		var hkey := HexMath.key(hovered_hex.x, hovered_hex.y)
		if attack_hexes.has(hkey) and hovered_hex != selected_hex:
			_draw_attack_preview(selected_hex, hovered_hex)

	# 8b. Phase 1: map layer overlays, waypoint lines, and live on-map build/absorb-merge preview
	if map_layer_mode != "standard":
		_draw_map_layer_overlays(font, q_min, q_max, r_min, r_max)
	_draw_waypoint_routes(font)
	if build_mode_sid != "" and build_mode_kind != "":
		_draw_build_mode_preview(font)

	# 9. World-space particles
	for p in _particles:
		var c: Color = p["color"]
		var alpha_frac := clampf(float(p["life"]) / maxf(0.01, float(p["max_life"])), 0.0, 1.0)
		c.a *= alpha_frac
		var rad := float(p["rad"])
		var pos: Vector2 = p["pos"]
		if str(p["shape"]) == "dust":
			draw_circle(pos, rad * (1.25 - alpha_frac * 0.4), c)
		else:
			draw_circle(pos, rad * alpha_frac, c)

	# 10. Combat & stratagem VFX overlays
	_draw_vfx(font)

	# 11. Floating callouts
	for fl in _floaters:
		var fc := HexMath.hex_to_world(int(fl["q"]), int(fl["r"]), HEX_SIZE)
		var prog := 1.0 - float(fl["life"]) / float(fl["max_life"])
		var pos := fc + Vector2(-28, -24 - prog * 36.0)
		var c: Color = fl["color"]
		c.a = clampf(float(fl["life"]) / 0.6, 0.0, 1.0)
		var fsize := int(fl.get("size", 18))
		draw_string(font, pos + Vector2(1, 1), str(fl["text"]), HORIZONTAL_ALIGNMENT_LEFT, -1, fsize, Color(0.1, 0.07, 0.05, c.a * 0.75))
		draw_string(font, pos, str(fl["text"]), HORIZONTAL_ALIGNMENT_LEFT, -1, fsize, c)

	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

	# Screen-space hover terrain / facility micro-tooltip
	_draw_hover_tooltip(font, terrain)

	# Screen-space flash (lightning / crit)
	if _flash_alpha > 0.005:
		var fc := _flash_color
		fc.a = _flash_alpha
		draw_rect(Rect2(Vector2.ZERO, size), fc)

# --- Procedural Ink-Wash Terrain Helpers ---

func _draw_mountain_mist(c: Vector2, q: int, r: int) -> void:
	var phase: float = float(q) * 0.61 + float(r) * 0.37
	var drift: float = sin(_anim_t * 0.42 + phase) * 8.5
	var alpha: float = 0.22 + 0.08 * sin(_anim_t * 0.70 + phase)
	var mc := c + Vector2(drift, -6.0 + float(((q + r) % 3) - 1) * 4.0)
	# Two soft layered Xuan-paper mist ellipses (convex 10-point strips)
	var mist_a := PackedVector2Array()
	mist_a.resize(10)
	var mist_b := PackedVector2Array()
	mist_b.resize(10)
	for i in range(10):
		var a: float = TAU * float(i) / 10.0
		mist_a[i] = mc + Vector2(cos(a) * 19.0, sin(a) * 5.4)
		mist_b[i] = mc + Vector2(4.0 - drift * 0.35 + cos(a) * 12.5, 4.2 + sin(a) * 3.8)
	draw_colored_polygon(mist_a, Color(0.97, 0.95, 0.90, alpha))
	draw_colored_polygon(mist_b, Color(0.99, 0.98, 0.94, alpha * 0.78))

func _format_troops_compact(troops: int) -> String:
	if troops >= 1000:
		var k: float = float(troops) / 1000.0
		if absf(k - roundf(k)) < 0.05:
			return "%dk" % int(roundf(k))
		return "%.1fk" % k
	return str(troops)

func _draw_hover_tooltip(font: Font, terrain: PackedStringArray) -> void:
	if hovered_hex.x < 0 or not HexMath.in_bounds(hovered_hex.x, hovered_hex.y):
		return
	# Do not occlude build absorb-merge preview or attack target reticle hints
	if build_mode_sid != "":
		return
	var hk: String = HexMath.key(hovered_hex.x, hovered_hex.y)
	if attack_hexes.size() > 0 and attack_hexes.has(hk):
		return

	var t: String = terrain[hovered_hex.y * HexMath.MAP_W + hovered_hex.x]
	var tinfo: Dictionary = MapGenerator.TERRAIN_INFO.get(t, {})
	var tname: String = str(tinfo.get("name", t))
	var def_pct: int = int(round(float(tinfo.get("def_bonus", 0.0)) * 100.0))
	var line: String = tname
	if def_pct != 0:
		line = "%s · 防%+d%%" % [tname, def_pct]

	var player_fid: String = str(state.get("player_faction", ""))
	var facs: Dictionary = state.get("facilities", {})
	var set_hit: Dictionary = {}
	for sid in state.get("settlements", {}).keys():
		var sd: Dictionary = state["settlements"][sid]
		if int(sd.get("q", -1)) == hovered_hex.x and int(sd.get("r", -1)) == hovered_hex.y:
			set_hit = sd
			break

	if facs.has(hk):
		var f: Dictionary = facs[hk]
		var fdef: Dictionary = FacilityEngine.FACILITIES.get(str(f.get("kind", "")), {})
		var fname: String = str(fdef.get("name", "设施"))
		var fowner: String = str(f.get("owner", ""))
		var tag: String = "我" if (fowner != "" and fowner == player_fid) else ("敌" if fowner != "" else "中")
		var hp_val: int = int(f.get("hp", 0))
		line = "%s(%s) · 耐久%d" % [fname, tag, hp_val]
	elif not set_hit.is_empty():
		var sname: String = str(set_hit.get("name", ""))
		var sowner: String = str(set_hit.get("owner", ""))
		var owner_txt: String = "无主"
		if sowner != "" and state.get("factions", {}).has(sowner):
			owner_txt = str(state["factions"][sowner].get("name", sowner))
		var sdur: int = int(set_hit.get("durability", 0))
		line = "%s(%s) · 耐久%d" % [sname, owner_txt, sdur]

	var fs: int = 11
	var tw: float = font.get_string_size(line, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
	var bw: float = tw + 14.0
	var bh: float = 20.0
	var anchor_sp: Vector2 = world_to_screen(HexMath.hex_to_world(hovered_hex.x, hovered_hex.y, HEX_SIZE))
	var pos := anchor_sp + Vector2(18.0, 16.0)
	if pos.x + bw > size.x - 8.0:
		pos.x = anchor_sp.x - bw - 14.0
	if pos.y + bh > size.y - 8.0:
		pos.y = anchor_sp.y - bh - 14.0
	pos.x = clampf(pos.x, 6.0, maxf(6.0, size.x - bw - 6.0))
	pos.y = clampf(pos.y, 6.0, maxf(6.0, size.y - bh - 6.0))

	var rect := Rect2(pos, Vector2(bw, bh))
	draw_rect(rect, Color(0.10, 0.09, 0.08, 0.90), true)
	draw_rect(rect, InkTheme.BRASS_BORDER, false, 1.0)
	draw_string(font, pos + Vector2(7.0, 14.5), line, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, InkTheme.IVORY_TEXT)

func _draw_mountain(c: Vector2, q: int, r: int, season: int) -> void:
	# Distant misty peak (远峰淡墨)
	var shift := float(((q * 7 + r * 3) % 5) - 2) * 1.2
	draw_colored_polygon(PackedVector2Array([
		c + Vector2(-17, 10),
		c + Vector2(-6 + shift * 0.4, -10),
		c + Vector2(5, 10),
	]), Color(0.45, 0.46, 0.42, 0.55))
	draw_colored_polygon(PackedVector2Array([
		c + Vector2(1, 11),
		c + Vector2(10 - shift * 0.3, -9),
		c + Vector2(18, 11),
	]), Color("#63665d") if season != 3 else Color("#868a87"))
	# Near hero peak: sunlit left slope (阳面) + shaded right slope (阴面)
	var peak := c + Vector2(-1 + shift * 0.5, -14)
	var base_l := c + Vector2(-14, 10)
	var base_r := c + Vector2(11, 10)
	var ridge := c + Vector2(2 + shift * 0.25, 10)
	var lit_col := Color("#74796e") if season != 3 else Color("#9aa09d")
	var shd_col := Color("#3f423a") if season != 3 else Color("#626766")
	draw_colored_polygon(PackedVector2Array([base_l, peak, ridge]), lit_col)
	draw_colored_polygon(PackedVector2Array([peak, base_r, ridge]), shd_col)
	# Fine ink contour along peak ridge
	draw_polyline(PackedVector2Array([base_l, peak, base_r]), Color(0.16, 0.14, 0.11, 0.48), 1.0)
	# Winter snow caps (冬季山顶积雪白冠)
	if season == 3:
		draw_colored_polygon(PackedVector2Array([
			peak,
			peak.lerp(base_l, 0.42),
			peak + Vector2(-2, 7.5),
			peak + Vector2(2.5, 6.2),
			peak.lerp(base_r, 0.38),
		]), Color("#f4f5f0"))
		draw_colored_polygon(PackedVector2Array([
			c + Vector2(10 - shift * 0.3, -9),
			c + Vector2(6.5 - shift * 0.2, -2.5),
			c + Vector2(10.5 - shift * 0.2, -3.5),
			c + Vector2(13.5 - shift * 0.2, -2.0),
		]), Color("#eef0ea"))

func _draw_forest(c: Vector2, q: int, r: int, season: int, fpal: Array) -> void:
	var c0: Color = fpal[0]
	var c1: Color = fpal[1]
	var c2: Color = fpal[2]
	var c3: Color = fpal[3]
	var jx := float(((q * 5 + r * 7) % 5) - 2)
	var jy := float(((q * 3 + r * 11) % 5) - 2) * 0.6
	# Trunk shadows
	var t_col := Color(0.18, 0.14, 0.10, 0.45)
	draw_line(c + Vector2(-6 + jx * 0.3, 4), c + Vector2(-6 + jx * 0.3, -1), t_col, 1.5)
	draw_line(c + Vector2(6 + jx * 0.2, 5), c + Vector2(6 + jx * 0.2, 0), t_col, 1.5)
	draw_line(c + Vector2(0, 10 + jy * 0.3), c + Vector2(0, 5 + jy * 0.3), t_col, 1.5)

	if season == 3:
		# Winter bare ink branches + sparse frosted canopy
		var branch_col := Color(0.28, 0.25, 0.22, 0.65)
		draw_circle(c + Vector2(-6, -3), 5.6, Color(c0.r, c0.g, c0.b, 0.72))
		draw_circle(c + Vector2(6, -2), 5.2, Color(c1.r, c1.g, c1.b, 0.72))
		draw_circle(c + Vector2(0, 5), 5.4, Color(c2.r, c2.g, c2.b, 0.78))
		draw_line(c + Vector2(-6, -1), c + Vector2(-9, -6), branch_col, 1.0)
		draw_line(c + Vector2(-6, -1), c + Vector2(-3, -6), branch_col, 1.0)
		draw_line(c + Vector2(6, 0), c + Vector2(9, -5), branch_col, 1.0)
		draw_line(c + Vector2(0, 6), c + Vector2(3, 1), branch_col, 1.0)
		draw_circle(c + Vector2(-5, -5), 2.5, Color(0.95, 0.96, 0.92, 0.65))
	else:
		# Multi-layer lush canopy clusters
		draw_circle(c + Vector2(-6.5, -2 + jy * 0.4), 6.2, c0)
		draw_circle(c + Vector2(6.5, -1.5), 5.7, c1)
		draw_circle(c + Vector2(0, 5.5), 6.0, c2)
		draw_circle(c + Vector2(-4.5, -4.5 + jy * 0.3), 3.6, c3)
		draw_circle(c + Vector2(5.2, -3.5), 3.1, c3)
		# Subtle spring blossom specks
		if season == 0 and ((q * 11 + r * 7) % 5 == 0):
			draw_circle(c + Vector2(-7, -3), 1.5, Color("#f2c6c2"))
			draw_circle(c + Vector2(5, 0), 1.3, Color("#f7d8d4"))

func _draw_river(c: Vector2, q: int, r: int, terrain: PackedStringArray, wave_shift: float) -> void:
	# Pale-ink shoreline strokes along edges touching non-water hexes
	for dir_i in range(6):
		var nb := HexMath.neighbor_in_dir(q, r, dir_i)
		if not HexMath.in_bounds(nb.x, nb.y):
			continue
		var nt := terrain[nb.y * HexMath.MAP_W + nb.x]
		if not _is_water_terrain(nt):
			var ev: Vector2i = DIR_EDGE_VERTS[dir_i]
			var p1 := c + _hex_outline[ev.x] * 0.96
			var p2 := c + _hex_outline[ev.y] * 0.96
			draw_line(p1, p2, Color(0.18, 0.25, 0.24, 0.45), 2.2)
			draw_line(p1.lerp(c, 0.14), p2.lerp(c, 0.14), Color(0.92, 0.95, 0.92, 0.28), 1.2)
	# Animated ink-white ripples
	if zoom > 0.46 and ((q + r) % 2 == 0 or zoom > 0.72):
		var ph := sin(_anim_t * 2.4 + float(q) * 0.7 + float(r) * 0.5) * 1.4
		draw_line(c + Vector2(-10 + wave_shift, -3 + ph * 0.4), c + Vector2(4 + wave_shift, -3 + ph * 0.4), Color(1, 1, 1, 0.28), 1.3)
		draw_line(c + Vector2(-4 - wave_shift * 0.8, 5 - ph * 0.4), c + Vector2(10 - wave_shift * 0.8, 5 - ph * 0.4), Color(1, 1, 1, 0.22), 1.1)

func _draw_ford(c: Vector2, q: int, r: int, terrain: PackedStringArray, wave_shift: float) -> void:
	for dir_i in range(6):
		var nb := HexMath.neighbor_in_dir(q, r, dir_i)
		if not HexMath.in_bounds(nb.x, nb.y):
			continue
		if not _is_water_terrain(terrain[nb.y * HexMath.MAP_W + nb.x]):
			var ev: Vector2i = DIR_EDGE_VERTS[dir_i]
			draw_line(c + _hex_outline[ev.x] * 0.95, c + _hex_outline[ev.y] * 0.95, Color(0.32, 0.28, 0.22, 0.35), 1.8)
	# River pebbles (鹅卵石) & gentle shallow wave
	draw_circle(c + Vector2(-6, 3), 2.5, Color(0.76, 0.71, 0.60, 0.75))
	draw_circle(c + Vector2(5, -4), 2.2, Color(0.70, 0.65, 0.55, 0.72))
	draw_circle(c + Vector2(2, 6), 1.9, Color(0.80, 0.76, 0.66, 0.70))
	if zoom > 0.50:
		draw_line(c + Vector2(-8 + wave_shift * 0.7, -1), c + Vector2(2 + wave_shift * 0.7, -1), Color(1, 1, 1, 0.30), 1.1)

func _draw_road(c: Vector2, q: int, r: int, terrain: PackedStringArray) -> void:
	# Connect smoothly to adjacent roads/settlements with double ancient track lines
	var connected := 0
	var track_col := Color(0.45, 0.35, 0.22, 0.42)
	var stone_col := Color(0.62, 0.53, 0.38, 0.50)
	for dir_i in range(6):
		var nb := HexMath.neighbor_in_dir(q, r, dir_i)
		if not HexMath.in_bounds(nb.x, nb.y):
			continue
		var nt := terrain[nb.y * HexMath.MAP_W + nb.x]
		if nt == "road" or nt == "settlement" or nt == "cliffroad":
			var mid := c.lerp(HexMath.hex_to_world(nb.x, nb.y, HEX_SIZE), 0.52)
			var dir_v := (mid - c).normalized()
			var perp := Vector2(-dir_v.y, dir_v.x) * 3.2
			# Double dashed road borders
			draw_line(c + perp, c.lerp(mid, 0.45) + perp, track_col, 1.1)
			draw_line(c.lerp(mid, 0.62) + perp, mid + perp, track_col, 1.1)
			draw_line(c - perp, c.lerp(mid, 0.45) - perp, track_col, 1.1)
			draw_line(c.lerp(mid, 0.62) - perp, mid - perp, track_col, 1.1)
			connected += 1
	# Subtle stone paving centerpiece
	draw_circle(c + Vector2(-3, -1), 1.9, stone_col)
	draw_circle(c + Vector2(3, 1.5), 1.7, stone_col)
	if connected == 0:
		draw_line(c + Vector2(-8, -3), c + Vector2(8, -3), track_col, 1.1)
		draw_line(c + Vector2(-8, 3), c + Vector2(8, 3), track_col, 1.1)

func _draw_cliffroad(c: Vector2, q: int, r: int, terrain: PackedStringArray) -> void:
	# Cliff shadow underside
	draw_rect(Rect2(c + Vector2(-13, 3), Vector2(26, 6)), Color(0.24, 0.19, 0.14, 0.42), true)
	# Determine dominant direction
	var dir_v := Vector2(1, -0.25).normalized()
	for dir_i in range(6):
		var nb := HexMath.neighbor_in_dir(q, r, dir_i)
		if HexMath.in_bounds(nb.x, nb.y) and terrain[nb.y * HexMath.MAP_W + nb.x] in ["cliffroad", "road", "settlement"]:
			dir_v = (HexMath.hex_to_world(nb.x, nb.y, HEX_SIZE) - c).normalized()
			break
	var perp := Vector2(-dir_v.y, dir_v.x)
	# Suspended wooden plank sleepers (木梁悬栈纹理)
	for i in range(-3, 4):
		var p := c + dir_v * (float(i) * 4.2)
		draw_line(p - perp * 5.0, p + perp * 5.0, Color("#5c4028"), 2.0)
	# Twin timber side rails
	draw_line(c - dir_v * 14.0 + perp * 5.2, c + dir_v * 14.0 + perp * 5.2, Color("#3a2618"), 1.5)
	draw_line(c - dir_v * 14.0 - perp * 5.2, c + dir_v * 14.0 - perp * 5.2, Color("#3a2618"), 1.5)

func _draw_poison(c: Vector2, q: int, r: int) -> void:
	# Dark violet spring pool + animated bubbling miasma rings
	draw_circle(c, 9.5, Color(0.32, 0.20, 0.36, 0.65))
	var phase1 := fmod(_anim_t * 0.9 + float(q) * 0.37 + float(r) * 0.19, 1.0)
	var phase2 := fmod(phase1 + 0.5, 1.0)
	draw_arc(c + Vector2(-3, -2), 2.5 + phase1 * 8.5, 0, TAU, 14, Color(0.76, 0.48, 0.88, (1.0 - phase1) * 0.78), 1.4)
	draw_arc(c + Vector2(4, 3), 2.0 + phase2 * 7.5, 0, TAU, 14, Color(0.64, 0.38, 0.78, (1.0 - phase2) * 0.72), 1.3)
	draw_circle(c + Vector2(-2, -1 - phase1 * 6.0), 1.8, Color(0.86, 0.66, 0.95, 1.0 - phase1))

func _draw_swamp(c: Vector2, q: int, r: int) -> void:
	# Soft muddy pools + swaying reed clusters (芦苇丛)
	draw_circle(c + Vector2(-4, 4), 5.5, Color(0.35, 0.42, 0.36, 0.38))
	draw_circle(c + Vector2(5, 2), 4.0, Color(0.32, 0.40, 0.34, 0.34))
	var sway := sin(_anim_t * 2.2 + float(q)) * 1.4
	var reed_col := Color(0.28, 0.34, 0.22, 0.75)
	var head_col := Color("#8a6f4b")
	var bases: Array[Vector2] = [c + Vector2(-7, 6), c + Vector2(-3, 7), c + Vector2(6, 5)]
	for b in bases:
		var tip: Vector2 = b + Vector2(sway, -11.0)
		draw_line(b, tip, reed_col, 1.2)
		draw_circle(tip, 1.4, head_col)

# --- Domestic Aura Links (mint <-> market, granary <-> farm) ---

func _draw_domestic_links(plots: Dictionary, q_lo: int, q_hi: int, r_lo: int, r_hi: int) -> void:
	var pulse := 0.62 + 0.30 * sin(_anim_t * 3.2)
	var gold_outer := Color(0.95, 0.75, 0.20, pulse * 0.42)
	var gold_core := Color(1.0, 0.90, 0.45, pulse)
	for pk in plots.keys():
		var p: Dictionary = plots[pk]
		var bkind := str(p["building"])
		if bkind != "mint" and bkind != "granary":
			continue
		if int(p["build_xuns_left"]) > 0:
			continue
		var pq := int(p["q"])
		var pr := int(p["r"])
		if pq < q_lo or pq > q_hi or pr < r_lo or pr > r_hi:
			continue
		var target_kind := "market" if bkind == "mint" else "farm"
		var pc := HexMath.hex_to_world(pq, pr, HEX_SIZE)
		for nb in HexMath.neighbors(pq, pr):
			var nk := HexMath.key(nb.x, nb.y)
			if not plots.has(nk):
				continue
			var np: Dictionary = plots[nk]
			if str(np["building"]) == target_kind and int(np["build_xuns_left"]) == 0:
				var nc := HexMath.hex_to_world(nb.x, nb.y, HEX_SIZE)
				draw_line(pc, nc, gold_outer, 5.2)
				draw_line(pc, nc, gold_core, 2.0)
				# Glowing midpoint diamond node signifying ×1.5 boost
				var mid := pc.lerp(nc, 0.5)
				_draw_star4(mid, 4.2, Color("#fff3a6"), Color("#b87c18"))

# --- Phase 1: Map Layers, Waypoint Routes & Live On-Map Absorb-Merge Preview ---

func _draw_map_layer_overlays(font: Font, q_min: int, q_max: int, r_min: int, r_max: int) -> void:
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		var sq: int = int(s["q"])
		var sr: int = int(s["r"])
		if sq < q_min - 2 or sq > q_max + 2 or sr < r_min - 2 or sr > r_max + 2:
			continue
		var sc := HexMath.hex_to_world(sq, sr, HEX_SIZE)
		var owner := str(s["owner"])
		var overlay_col := Color(0.5, 0.5, 0.5, 0.25)
		var badge_txt := ""
		match map_layer_mode:
			"faction":
				if owner != "" and state["factions"].has(owner):
					var fc := Color(str(state["factions"][owner]["color"]))
					overlay_col = Color(fc.r, fc.g, fc.b, 0.36)
					badge_txt = str(state["factions"][owner]["name"]).left(2)
			"troops":
				var tr: int = int(s["troops"])
				if tr >= 18000: overlay_col = Color(0.85, 0.22, 0.16, 0.42)
				elif tr >= 10000: overlay_col = Color(0.90, 0.62, 0.18, 0.36)
				else: overlay_col = Color(0.28, 0.62, 0.56, 0.34)
				badge_txt = "%.1fk" % (float(tr) / 1000.0)
			"order":
				var ord: int = int(s["public_order"])
				if ord < 40: overlay_col = Color(0.88, 0.18, 0.16, 0.48)
				elif ord < 70: overlay_col = Color(0.88, 0.68, 0.20, 0.38)
				else: overlay_col = Color(0.28, 0.72, 0.42, 0.34)
				badge_txt = "治%d" % ord
			"corps":
				var cid: int = int(s.get("corps_id", 1))
				var ccols := [Color("#d9b452"), Color("#5696ba"), Color("#68a862"), Color("#b85d8e")]
				var cc: Color = ccols[clampi(cid - 1, 0, 3)]
				overlay_col = Color(cc.r, cc.g, cc.b, 0.38)
				badge_txt = "军%d" % cid
		draw_circle(sc, 38.0 if str(s["kind"]) == "city" else 26.0, overlay_col)
		if badge_txt != "":
			var bw: float = font.get_string_size(badge_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x
			draw_rect(Rect2(sc + Vector2(-bw * 0.5 - 4, -42), Vector2(bw + 8, 16)), Color(0.10, 0.08, 0.07, 0.88), true)
			draw_string(font, sc + Vector2(-bw * 0.5, -29), badge_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color("#f7e5a8"))

func _draw_waypoint_routes(font: Font) -> void:
	for uid in state.get("units", {}).keys():
		var u: Dictionary = state["units"][uid]
		if not u.has("waypoint") or not (u["waypoint"] is Dictionary):
			continue
		var wp: Dictionary = u["waypoint"]
		var fp := HexMath.hex_to_world(int(u["q"]), int(u["r"]), HEX_SIZE)
		var tp := HexMath.hex_to_world(int(wp.get("q", u["q"])), int(wp.get("r", u["r"])), HEX_SIZE)
		if fp.distance_to(tp) < 4.0:
			continue
		draw_dashed_line(fp, tp, Color(0.95, 0.80, 0.34, 0.85), 2.4, 8.0)
		draw_circle(tp, 7.5, Color(0.95, 0.80, 0.34, 0.50))
		draw_arc(tp, 8.0, 0.0, TAU, 16, InkTheme.BRASS_LIGHT, 1.8)
		draw_string(font, tp + Vector2(-10, -10), "赴", HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color("#fff2b2"))

func _draw_build_mode_preview(font: Font) -> void:
	if not state["settlements"].has(build_mode_sid):
		return
	var s: Dictionary = state["settlements"][build_mode_sid]
	var pulse: float = 0.65 + 0.35 * sin(_anim_t * 6.0)
	var out_pts := PackedVector2Array()
	out_pts.resize(7)
	var fill_pts := PackedVector2Array()
	fill_pts.resize(6)
	for pc in s.get("plot_coords", []):
		var pq: int = int(pc[0])
		var pr: int = int(pc[1])
		var pk: String = HexMath.key(pq, pr)
		var p: Dictionary = state["plots"].get(pk, {})
		var center := HexMath.hex_to_world(pq, pr, HEX_SIZE)
		var can_build: bool = (str(p.get("building", "")) == "") or (str(p.get("building", "")) == build_mode_kind and DomesticEngine.MERGEABLE_BUILDINGS.has(build_mode_kind))
		for i in range(6):
			fill_pts[i] = center + _hex_outline[i] * 0.90
			out_pts[i] = center + _hex_outline[i] * 0.90
		out_pts[6] = out_pts[0]
		if can_build:
			draw_colored_polygon(fill_pts, Color(0.24, 0.72, 0.54, 0.22))
			draw_polyline(out_pts, Color(0.32, 0.86, 0.64, 0.78), 2.0)

	# Hover live preview: absorb-merge arrows & mint/granary ×1.5 aura lines!
	if hovered_hex.x < 0:
		return
	var hk: String = HexMath.key(hovered_hex.x, hovered_hex.y)
	if not state["plots"].has(hk):
		return
	var hp: Dictionary = state["plots"][hk]
	if str(hp["settlement_id"]) != build_mode_sid:
		return
	var h_pos := HexMath.hex_to_world(hovered_hex.x, hovered_hex.y, HEX_SIZE)
	var bdef: Dictionary = DomesticEngine.BUILDINGS.get(build_mode_kind, {})

	# 1. 先绘制造币厂/谷仓 ×1.5 光环虚线与不透明徽记（底层）
	if build_mode_kind in ["mint", "granary", "market", "farm"]:
		var match_kind := "market" if build_mode_kind == "mint" else ("farm" if build_mode_kind == "granary" else ("mint" if build_mode_kind == "market" else "granary"))
		for nb in HexMath.neighbors(hovered_hex.x, hovered_hex.y):
			var nk: String = HexMath.key(nb.x, nb.y)
			if state["plots"].has(nk) and str(state["plots"][nk].get("building", "")) == match_kind:
				var n_pos := HexMath.hex_to_world(nb.x, nb.y, HEX_SIZE)
				draw_dashed_line(h_pos, n_pos, Color(1.0, 0.88, 0.35, 0.95), 2.8, 6.0)
				var mid := h_pos.lerp(n_pos, 0.5)
				draw_rect(Rect2(mid + Vector2(-18, -9), Vector2(36, 16)), Color(0.11, 0.09, 0.07, 0.92), true)
				draw_rect(Rect2(mid + Vector2(-18, -9), Vector2(36, 16)), Color("#f0c954"), false, 1.0)
				draw_string(font, mid + Vector2(-14, 3), "×1.5", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("#ffe87a"))

	# 2. 绘制相邻同类设施「吸收合并」金色箭头与「腾空」标签
	var cands: Array[String] = DomesticEngine.get_merge_candidates(hk, build_mode_kind, state)
	var cur_same: bool = (str(hp.get("building", "")) == build_mode_kind)
	var base_lv: int = int(hp.get("level", 1)) if cur_same else 1
	var target_lv: int = mini(3, base_lv + mini(2, cands.size()))

	if cands.size() > 0:
		for i in range(mini(2, cands.size())):
			var ck: String = cands[i]
			var cp: Dictionary = state["plots"][ck]
			var c_pos := HexMath.hex_to_world(int(cp["q"]), int(cp["r"]), HEX_SIZE)
			draw_line(c_pos, h_pos, Color(0.98, 0.80, 0.24, pulse), 4.6)
			var dir := (h_pos - c_pos).normalized()
			var perp := Vector2(-dir.y, dir.x)
			var tip := h_pos - dir * 10.0
			draw_colored_polygon(PackedVector2Array([tip, tip - dir * 11.0 + perp * 6.0, tip - dir * 11.0 - perp * 6.0]), Color("#ffe478"))
			draw_rect(Rect2(c_pos + Vector2(-16, -28), Vector2(32, 16)), Color(0.11, 0.09, 0.07, 0.94), true)
			draw_rect(Rect2(c_pos + Vector2(-16, -28), Vector2(32, 16)), Color("#e5c878"), false, 1.0)
			draw_string(font, c_pos + Vector2(-12, -16), "腾空", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("#ffe478"))
		# 3. 最顶层绘制抬高后的「吸收合并 → Lv.X!」横幅与指示三角
		var banner := "吸收合并 → Lv.%d!" % target_lv
		var bw: float = font.get_string_size(banner, HORIZONTAL_ALIGNMENT_LEFT, -1, 13).x + 14.0
		var brect := Rect2(h_pos + Vector2(-bw * 0.5, -54), Vector2(bw, 22))
		draw_rect(brect, Color(0.12, 0.08, 0.07, 0.96), true)
		draw_rect(brect, Color("#9e3328"), true)
		draw_rect(brect, Color("#f0c954"), false, 1.8)
		draw_colored_polygon(PackedVector2Array([
			Vector2(h_pos.x - 5.0, h_pos.y - 32.0),
			Vector2(h_pos.x + 5.0, h_pos.y - 32.0),
			Vector2(h_pos.x, h_pos.y - 26.0),
		]), Color("#f0c954"))
		draw_string(font, h_pos + Vector2(-bw * 0.5 + 7, -38), banner, HORIZONTAL_ALIGNMENT_LEFT, -1, 13, Color("#fff8d6"))
	else:
		var lbl := "建造 %s" % str(bdef.get("name", build_mode_kind))
		var lw: float = font.get_string_size(lbl, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x + 12.0
		var lrect := Rect2(h_pos + Vector2(-lw * 0.5, -48), Vector2(lw, 20))
		draw_rect(lrect, Color(0.11, 0.10, 0.08, 0.94), true)
		draw_rect(lrect, Color("#b8944f"), false, 1.2)
		draw_string(font, h_pos + Vector2(-lw * 0.5 + 6, -34), lbl, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color("#f2ead7"))

# --- 3D Ink-Wash Settlements (Cities, Passes, Ports) ---

func _draw_settlement(s: Dictionary, font: Font) -> void:
	var sq := int(s["q"])
	var sr := int(s["r"])
	var sc := HexMath.hex_to_world(sq, sr, HEX_SIZE)
	var owner := str(s["owner"])
	var fcol := Color(str(state["factions"][owner]["color"])) if owner != "" and state["factions"].has(owner) else Color("#7d7567")
	var kind := str(s["kind"])
	var sz := str(s.get("size", "medium"))
	var rad := 22.0 if kind == "city" else 17.5
	if kind == "city" and sz == "large":
		rad = 26.0
	elif kind == "city" and sz == "small":
		rad = 19.5

	# Soft ground drop shadow
	draw_circle(sc + Vector2(2.5, 3.5), rad * 0.96, Color(0.10, 0.08, 0.05, 0.34))

	if kind == "city":
		var wall_w := rad * 2.0
		var wall_h := rad * 1.28
		var wall_rect := Rect2(sc - Vector2(rad, wall_h * 0.45), Vector2(wall_w, wall_h))
		# Outer stone ink wall
		draw_rect(wall_rect, Color("#2f2720"), true)
		draw_rect(wall_rect.grow(-2.8), fcol, true)
		# Battlement crenellations (城垛)
		var merlon_count := 6 if sz == "large" else (5 if sz == "medium" else 4)
		var step := wall_w / float(merlon_count)
		for i in range(merlon_count):
			if i % 2 == 0 or sz == "large":
				draw_rect(Rect2(wall_rect.position.x + float(i) * step + 1.0, wall_rect.position.y - 4.0, step * 0.68, 4.5), Color("#302820"), true)
		draw_rect(wall_rect, Color("#f4ebd4"), false, 1.6)

		# Upturned double-eave roof silhouette (重檐城楼屋脊)
		var ry := wall_rect.position.y
		# Lower eave
		draw_colored_polygon(PackedVector2Array([
			Vector2(sc.x - rad * 0.92, ry + 1.0),
			Vector2(sc.x - rad * 0.56, ry - rad * 0.46),
			Vector2(sc.x + rad * 0.56, ry - rad * 0.46),
			Vector2(sc.x + rad * 0.92, ry + 1.0),
		]), Color("#2e261f"))
		draw_line(Vector2(sc.x - rad * 0.95, ry + 1.0), Vector2(sc.x + rad * 0.95, ry + 1.0), Color("#d8c8a6"), 1.1)
		if sz == "large" or sz == "medium":
			# Upper eave & upturned ridge
			var u_h := rad * 0.96 if sz == "large" else rad * 0.80
			draw_colored_polygon(PackedVector2Array([
				Vector2(sc.x - rad * 0.68, ry - rad * 0.44),
				Vector2(sc.x - rad * 0.36, ry - u_h),
				Vector2(sc.x + rad * 0.36, ry - u_h),
				Vector2(sc.x + rad * 0.68, ry - rad * 0.44),
			]), Color("#221c16"))
			# Curved ridge cap with upturned corners
			draw_polyline(PackedVector2Array([
				Vector2(sc.x - rad * 0.46, ry - u_h - 1.5),
				Vector2(sc.x, ry - u_h + 1.5),
				Vector2(sc.x + rad * 0.46, ry - u_h - 1.5),
			]), Color("#d9b45b"), 2.0)
			# Upper hall window strip
			draw_rect(Rect2(sc.x - rad * 0.34, ry - rad * 0.52, rad * 0.68, 4.0), Color("#f2e1b8"), true)

		# Fluttering faction pennant (飘动势力旌旗)
		if owner != "":
			_draw_banner(Vector2(sc.x + rad * 0.82, ry + 2.0), 18.0, fcol, float(sq))

	elif kind == "pass":
		# Twin-tower fortified pass gate (双塔关城拱门)
		var base_rect := Rect2(sc - Vector2(rad * 1.05, rad * 0.45), Vector2(rad * 2.1, rad * 0.98))
		draw_rect(base_rect, Color("#332c24"), true)
		draw_rect(base_rect.grow(-2.0), fcol.darkened(0.1), true)
		# Left & Right gate towers
		var sides: Array[float] = [-1.0, 1.0]
		for side in sides:
			var tx: float = sc.x + side * rad * 0.72
			var t_rect := Rect2(tx - 6.0, sc.y - rad * 0.98, 12.0, rad * 1.05)
			draw_rect(t_rect, Color("#2b241d"), true)
			draw_rect(t_rect.grow(-1.5), fcol, true)
			draw_colored_polygon(PackedVector2Array([
				Vector2(tx - 8.0, t_rect.position.y),
				Vector2(tx, t_rect.position.y - 6.5),
				Vector2(tx + 8.0, t_rect.position.y),
			]), Color("#231c16"))
		# Central dark gate archway
		draw_rect(Rect2(sc.x - 5.5, sc.y + 1.0, 11.0, 8.5), Color("#1a1510"), true)
		draw_arc(Vector2(sc.x, sc.y + 1.0), 5.5, PI, TAU, 10, Color("#f2e5c7"), 1.3)
		if owner != "":
			_draw_banner(Vector2(sc.x - rad * 0.72, sc.y - rad * 1.25), 14.0, fcol, float(sq) + 1.3)

	else:
		# Port: wooden pier jetty + ink sailboat silhouette (木质栈桥 + 帆船剪影)
		# Pier deck planks
		draw_rect(Rect2(sc - Vector2(rad * 0.95, rad * 0.25), Vector2(rad * 1.9, rad * 0.78)), Color("#4f3a25"), true)
		for i in range(-2, 3):
			draw_line(sc + Vector2(float(i) * 6.5, -rad * 0.25), sc + Vector2(float(i) * 6.5, rad * 0.53), Color("#2b1e12"), 1.2)
		draw_rect(Rect2(sc - Vector2(rad * 0.95, rad * 0.25), Vector2(rad * 1.9, rad * 0.78)), Color("#f0e2c4"), false, 1.3)
		# Bobbing ink sailboat
		var bob := sin(_anim_t * 2.6 + float(sq)) * 1.6
		var boat_c := sc + Vector2(0.0, -rad * 0.62 + bob)
		# Hull
		draw_colored_polygon(PackedVector2Array([
			boat_c + Vector2(-11, 2),
			boat_c + Vector2(12, 2),
			boat_c + Vector2(8, 7),
			boat_c + Vector2(-8, 7),
		]), Color("#2e241b"))
		# Mast & billowing sail tinted by faction
		draw_line(boat_c + Vector2(0, 2), boat_c + Vector2(0, -13), Color("#221912"), 1.8)
		draw_colored_polygon(PackedVector2Array([
			boat_c + Vector2(0, -12),
			boat_c + Vector2(10.5, -5),
			boat_c + Vector2(1.5, 1),
		]), fcol.lightened(0.22) if owner != "" else Color("#f2ead5"))
		draw_polyline(PackedVector2Array([
			boat_c + Vector2(0, -12),
			boat_c + Vector2(10.5, -5),
			boat_c + Vector2(1.5, 1),
		]), Color("#2e241b"), 1.0)

	# Centered troop count inside wall
	if zoom > 0.44:
		var t_str := "%d" % int(s.get("troops", 0))
		var tr_w := font.get_string_size(t_str, HORIZONTAL_ALIGNMENT_LEFT, -1, 11).x
		draw_string(font, sc + Vector2(-tr_w * 0.5 + 1, 6), t_str, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color(0, 0, 0, 0.72))
		draw_string(font, sc + Vector2(-tr_w * 0.5, 5), t_str, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("#fff8e8"))

	# Durability micro-bar right below the wall (耐久细条)
	var dur := float(s.get("durability", 1000))
	var max_dur := maxf(1.0, float(s.get("max_durability", 1000)))
	var dur_ratio := clampf(dur / max_dur, 0.0, 1.0)
	var bar_w := rad * 1.65
	var bar_y := sc.y + rad * 0.62
	if kind == "city":
		bar_y = sc.y + rad * 0.80
	draw_rect(Rect2(sc.x - bar_w * 0.5, bar_y, bar_w, 3.6), Color(0.14, 0.11, 0.09, 0.88), true)
	var dur_col := Color("#d9c26b") if dur_ratio > 0.5 else Color("#de633a")
	draw_rect(Rect2(sc.x - bar_w * 0.5, bar_y, bar_w * dur_ratio, 3.6), dur_col, true)

	# Nameplate below durability bar
	var label := str(s["name"])
	if kind == "port":
		label = "⚓" + label
	var tw := font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x
	var np_y := bar_y + 5.0
	draw_rect(Rect2(sc.x - tw * 0.5 - 5.0, np_y, tw + 10.0, 19.0), Color(0.13, 0.10, 0.08, 0.86), true)
	draw_rect(Rect2(sc.x - tw * 0.5 - 5.0, np_y, tw + 10.0, 19.0), Color(fcol.r, fcol.g, fcol.b, 0.55), false, 1.0)
	draw_string(font, Vector2(sc.x - tw * 0.5, np_y + 14.5), label, HORIZONTAL_ALIGNMENT_LEFT, -1, 14, Color("#f7f1e3"))

func _draw_banner(base: Vector2, pole_h: float, fcol: Color, phase: float) -> void:
	var top := base + Vector2(0, -pole_h)
	draw_line(base, top, Color("#2a2219"), 1.6)
	var wave := sin(_anim_t * 4.8 + phase) * 2.4
	var wave2 := cos(_anim_t * 5.2 + phase) * 1.8
	draw_colored_polygon(PackedVector2Array([
		top,
		top + Vector2(10.5, 1.5 + wave * 0.5),
		top + Vector2(8.0, 4.5 + wave2 * 0.4),
		top + Vector2(11.0, 7.5 + wave),
		top + Vector2(0, 8.2),
	]), fcol)
	draw_polyline(PackedVector2Array([
		top,
		top + Vector2(10.5, 1.5 + wave * 0.5),
		top + Vector2(11.0, 7.5 + wave),
		top + Vector2(0, 8.2),
	]), Color(0.98, 0.94, 0.80, 0.65), 0.9)

func _draw_star4(center: Vector2, r: float, fill_col: Color, rim_col: Color) -> void:
	var ri := r * 0.38
	var pts := PackedVector2Array([
		center + Vector2(0, -r),
		center + Vector2(ri, -ri),
		center + Vector2(r, 0),
		center + Vector2(ri, ri),
		center + Vector2(0, r),
		center + Vector2(-ri, ri),
		center + Vector2(-r, 0),
		center + Vector2(-ri, -ri),
	])
	draw_colored_polygon(pts, fill_col)
	pts.append(pts[0])
	draw_polyline(pts, rim_col, 0.9)

func _draw_dashed_circle(center: Vector2, radius: float, col: Color, width: float, segs: int) -> void:
	var step := TAU / float(segs)
	var dash_len := step * 0.58
	for i in range(segs):
		var a0 := float(i) * step + _anim_t * 0.25
		draw_arc(center, radius, a0, a0 + dash_len, 4, col, width)

# --- Attack Hover Preview (Cinnabar Arrow + Target Frame) ---

func _draw_attack_preview(from_hex: Vector2i, to_hex: Vector2i) -> void:
	var fp := HexMath.hex_to_world(from_hex.x, from_hex.y, HEX_SIZE)
	var tp := HexMath.hex_to_world(to_hex.x, to_hex.y, HEX_SIZE)
	var dist := fp.distance_to(tp)
	if dist < 4.0:
		return
	var mid := fp.lerp(tp, 0.5)
	var dir_v := (tp - fp).normalized()
	var perp := Vector2(-dir_v.y, dir_v.x)
	var ctrl := mid + perp * clampf(dist * 0.14, 6.0, 26.0)

	# Build smooth quadratic bezier trajectory
	var steps := 14
	var curve := PackedVector2Array()
	curve.resize(steps + 1)
	for i in range(steps + 1):
		var u := float(i) / float(steps)
		curve[i] = fp.lerp(ctrl, u).lerp(ctrl.lerp(tp, u), u)

	# Glow under-stroke + crisp cinnabar arrow shaft
	var pulse := 0.72 + 0.28 * sin(_anim_t * 8.0)
	draw_polyline(curve, Color(1.0, 0.92, 0.70, 0.45 * pulse), 6.2)
	draw_polyline(curve, Color(0.86, 0.18, 0.14, 0.92), 3.0)

	# Arrowhead at target
	var end_dir := (curve[steps] - curve[steps - 1]).normalized()
	var e_perp := Vector2(-end_dir.y, end_dir.x)
	var tip := tp - end_dir * 8.0
	draw_colored_polygon(PackedVector2Array([
		tip,
		tip - end_dir * 13.0 + e_perp * 6.5,
		tip - end_dir * 9.5,
		tip - end_dir * 13.0 - e_perp * 6.5,
	]), Color("#c92a22"))

	# Pulsing target reticle brackets
	var r := HEX_SIZE * (0.94 + 0.06 * sin(_anim_t * 9.0))
	var out_pts := PackedVector2Array()
	out_pts.resize(7)
	for i in range(6):
		out_pts[i] = tp + _hex_outline[i] * (r / HEX_SIZE)
	out_pts[6] = out_pts[0]
	draw_polyline(out_pts, Color("#ffdf80"), 2.8)
	draw_arc(tp, 11.0 + 3.0 * pulse, 0, TAU, 16, Color(0.95, 0.24, 0.16, pulse), 2.0)

# --- Combat VFX Rendering ---

func _draw_vfx(font: Font) -> void:
	for v in _vfx_list:
		var kind := str(v["kind"])
		var t := clampf(float(v["elapsed"]) / maxf(0.01, float(v["duration"])), 0.0, 1.0)
		var tp: Vector2 = v["to_pos"]
		var fp: Vector2 = v["from_pos"]
		match kind:
			"slash":
				var ang := float(v["angle"])
				var sweep := lerpf(-1.35, 1.35, _ease_out_cubic(t))
				var alpha := 1.0 - t * t
				# Crescent ink-cinnabar blade arc
				draw_arc(tp, 28.0 + t * 8.0, ang - 1.3, ang + sweep, 14, Color(0.86, 0.22, 0.16, alpha * 0.92), 6.5 * (1.0 - t * 0.55))
				draw_arc(tp, 25.5 + t * 7.0, ang - 1.1, ang + sweep, 14, Color(1.0, 0.88, 0.45, alpha), 3.0 * (1.0 - t * 0.45))
			"arrow":
				var arrows: Array = v["arrows"]
				for a in arrows:
					var delay := float(a["delay"])
					var span := 0.72
					var local_t := (t - delay) / span
					if local_t < 0.0 or local_t > 1.0:
						continue
					var arc_h := float(a["arc_h"])
					var side := float(a["side"])
					var dir_v := (tp - fp).normalized() if fp.distance_to(tp) > 1.0 else Vector2.RIGHT
					var perp := Vector2(-dir_v.y, dir_v.x)
					var pos := fp.lerp(tp, local_t) + perp * side * sin(local_t * PI) + Vector2(0, -4.0 * arc_h * local_t * (1.0 - local_t))
					var prev_t := maxf(0.0, local_t - 0.08)
					var prev_pos := fp.lerp(tp, prev_t) + perp * side * sin(prev_t * PI) + Vector2(0, -4.0 * arc_h * prev_t * (1.0 - prev_t))
					var vel_dir := (pos - prev_pos).normalized() if pos.distance_to(prev_pos) > 0.1 else dir_v
					var v_perp := Vector2(-vel_dir.y, vel_dir.x)
					# Trail & shaft
					draw_line(pos - vel_dir * 20.0, pos, Color(0.98, 0.92, 0.78, 0.35), 1.4)
					draw_line(pos - vel_dir * 13.0, pos, Color("#3b281c"), 2.0)
					# Tip & fletching
					draw_colored_polygon(PackedVector2Array([
						pos + vel_dir * 4.0,
						pos - vel_dir * 2.0 + v_perp * 2.6,
						pos - vel_dir * 2.0 - v_perp * 2.6,
					]), Color("#d93b2b"))
					draw_line(pos - vel_dir * 13.0, pos - vel_dir * 16.0 + v_perp * 2.5, Color("#f2ead5"), 1.2)
					draw_line(pos - vel_dir * 13.0, pos - vel_dir * 16.0 - v_perp * 2.5, Color("#f2ead5"), 1.2)
			"fire":
				var r_out := 12.0 + _ease_out_cubic(t) * 48.0
				var r_in := 6.0 + _ease_out_cubic(t) * 32.0
				var a := 1.0 - t
				draw_circle(tp, r_in, Color(0.98, 0.62, 0.18, a * 0.42))
				draw_arc(tp, r_out, 0, TAU, 26, Color(0.92, 0.28, 0.10, a * 0.88), 5.0 * a + 1.0)
				draw_arc(tp, r_in * 1.15, 0, TAU, 22, Color(1.0, 0.86, 0.32, a * 0.90), 2.8 * a + 0.8)
			"lightning":
				var bolts: Array = v["bolt"]
				if bolts.size() >= 2:
					var alpha := 1.0 - t
					var bpts := PackedVector2Array()
					bpts.resize(bolts.size())
					for i in range(bolts.size()):
						bpts[i] = bolts[i]
					draw_polyline(bpts, Color(0.98, 0.85, 0.35, alpha * 0.65), 8.5)
					draw_polyline(bpts, Color(1.0, 0.99, 0.88, alpha), 3.0)
					draw_circle(tp, 14.0 + t * 22.0, Color(1.0, 0.95, 0.68, alpha * 0.55))
			"crit":
				var lbl := str(v.get("label", "会心一击！"))
				var pop := _ease_out_cubic(minf(1.0, t * 4.5))
				var alpha := 1.0 if t < 0.72 else (1.0 - (t - 0.72) / 0.28)
				var fsize := int(round(28.0 * (0.65 + 0.35 * pop)))
				var tw := font.get_string_size(lbl, HORIZONTAL_ALIGNMENT_LEFT, -1, fsize).x
				var center := tp + Vector2(0, -34.0 - t * 18.0)
				var bw := (tw + 34.0) * pop
				var bh := 38.0
				# Ink brush banner backdrop
				draw_rect(Rect2(center.x - bw * 0.5, center.y - bh * 0.5, bw, bh), Color(0.11, 0.08, 0.07, 0.86 * alpha), true)
				draw_rect(Rect2(center.x - bw * 0.5, center.y - bh * 0.5, bw, bh), Color(0.84, 0.22, 0.16, 0.92 * alpha), false, 2.2)
				draw_line(Vector2(center.x - bw * 0.5 + 4, center.y - bh * 0.5 + 3), Vector2(center.x + bw * 0.5 - 4, center.y - bh * 0.5 + 3), Color(0.96, 0.78, 0.30, 0.75 * alpha), 1.4)
				draw_string(font, Vector2(center.x - tw * 0.5 + 1.5, center.y + fsize * 0.34 + 1.5), lbl, HORIZONTAL_ALIGNMENT_LEFT, -1, fsize, Color(0.55, 0.10, 0.08, alpha))
				draw_string(font, Vector2(center.x - tw * 0.5, center.y + fsize * 0.34), lbl, HORIZONTAL_ALIGNMENT_LEFT, -1, fsize, Color(1.0, 0.90, 0.48, alpha))
			"capture":
				var lbl := str(v.get("label", "攻陷！"))
				var r1 := 14.0 + _ease_out_cubic(t) * 68.0
				var r2 := 10.0 + _ease_out_cubic(maxf(0.0, t - 0.18)) * 56.0
				var alpha := 1.0 - t * 0.85
				draw_arc(tp, r1, 0, TAU, 32, Color(0.96, 0.78, 0.24, alpha), 3.6)
				if t > 0.18:
					draw_arc(tp, r2, 0, TAU, 28, Color(0.88, 0.24, 0.16, alpha * 0.9), 2.4)
				var falpha := 1.0 if t < 0.75 else (1.0 - (t - 0.75) / 0.25)
				var tw := font.get_string_size(lbl, HORIZONTAL_ALIGNMENT_LEFT, -1, 24).x
				var pos := tp + Vector2(0, -42.0 - t * 24.0)
				draw_rect(Rect2(pos.x - tw * 0.5 - 14, pos.y - 20, tw + 28, 30), Color(0.62, 0.18, 0.14, 0.90 * falpha), true)
				draw_rect(Rect2(pos.x - tw * 0.5 - 14, pos.y - 20, tw + 28, 30), Color(0.98, 0.84, 0.42, falpha), false, 1.8)
				draw_string(font, Vector2(pos.x - tw * 0.5, pos.y + 4), lbl, HORIZONTAL_ALIGNMENT_LEFT, -1, 24, Color(1.0, 0.96, 0.76, falpha))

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
