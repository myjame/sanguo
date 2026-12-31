class_name StatRadarView
extends Control

## 五维雷达图（统/武/智/政/魅）+ 六系兵种适性彩色徽章

var _stats: Dictionary = {}
var _aptitudes: Dictionary = {}

const STAT_META: Array = [
	{"key": "leadership", "label": "统"},
	{"key": "might",      "label": "武"},
	{"key": "intellect",  "label": "智"},
	{"key": "politics",   "label": "政"},
	{"key": "charisma",   "label": "魅"},
]

const BRANCH_META: Array = [
	{"key": "spear",   "label": "枪"},
	{"key": "halberd", "label": "戟"},
	{"key": "bow",     "label": "弩"},
	{"key": "cavalry", "label": "骑"},
	{"key": "siege",   "label": "兵"},
	{"key": "navy",    "label": "水"},
]

func _init(min_sz: Vector2 = Vector2(168, 152)) -> void:
	custom_minimum_size = min_sz
	mouse_filter = Control.MOUSE_FILTER_IGNORE

func set_stats(stats: Dictionary, aptitudes: Dictionary = {}) -> void:
	_stats = stats
	_aptitudes = aptitudes
	queue_redraw()

func _draw() -> void:
	var w: float = size.x
	var h: float = size.y
	if w < 60.0 or h < 60.0:
		return
	var font := InkTheme.get_font()
	var has_apt: bool = _aptitudes.size() > 0
	var apt_bar_h: float = 24.0 if has_apt else 0.0
	var radar_h: float = h - apt_bar_h
	var center := Vector2(w * 0.5, radar_h * 0.52)
	var radius: float = minf(w * 0.34, radar_h * 0.34)

	# 刻度蛛网（50 / 100）
	for ring in [0.5, 1.0]:
		var poly := PackedVector2Array()
		for i in range(5):
			var ang: float = -PI * 0.5 + float(i) * TAU / 5.0
			poly.append(center + Vector2(cos(ang), sin(ang)) * radius * float(ring))
		poly.append(poly[0])
		draw_polyline(poly, Color(0.72, 0.58, 0.31, 0.35 if ring < 1.0 else 0.72), 1.1)

	for i in range(5):
		var ang: float = -PI * 0.5 + float(i) * TAU / 5.0
		var tip := center + Vector2(cos(ang), sin(ang)) * radius
		draw_line(center, tip, Color(0.72, 0.58, 0.31, 0.30), 1.0)

	# 数值多边形
	if _stats.size() > 0:
		var vals := PackedVector2Array()
		for i in range(5):
			var sm: Dictionary = STAT_META[i]
			var v: float = clampf(float(_stats.get(str(sm["key"]), 50)) / 100.0, 0.05, 1.0)
			var ang: float = -PI * 0.5 + float(i) * TAU / 5.0
			vals.append(center + Vector2(cos(ang), sin(ang)) * radius * v)
		draw_colored_polygon(vals, Color(0.68, 0.22, 0.16, 0.48))
		var edge := PackedVector2Array(vals)
		edge.append(vals[0])
		draw_polyline(edge, InkTheme.BRASS_LIGHT, 1.8)

	# 顶点文字与数值
	for i in range(5):
		var sm: Dictionary = STAT_META[i]
		var ang: float = -PI * 0.5 + float(i) * TAU / 5.0
		var lp := center + Vector2(cos(ang), sin(ang)) * (radius + 17.0)
		var v_int: int = int(_stats.get(str(sm["key"]), 0))
		var txt := "%s%d" % [str(sm["label"]), v_int] if _stats.size() > 0 else str(sm["label"])
		var tw := font.get_string_size(txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 11).x
		draw_string(font, lp + Vector2(-tw * 0.5, 4), txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, InkTheme.IVORY_TEXT)

	# 底部六系兵种适性彩色徽章
	if has_apt:
		var y0: float = h - apt_bar_h + 2.0
		var slot_w: float = (w - 8.0) / 6.0
		for i in range(6):
			var bm: Dictionary = BRANCH_META[i]
			var rank: String = str(_aptitudes.get(str(bm["key"]), "C"))
			var rc := InkTheme.make_aptitude_color(rank)
			var rx: float = 4.0 + float(i) * slot_w
			draw_rect(Rect2(rx + 1, y0, slot_w - 2, 19.0), Color(0.10, 0.09, 0.08, 0.85), true)
			draw_rect(Rect2(rx + 1, y0, slot_w - 2, 19.0), rc, false, 1.0)
			var lbl := "%s%s" % [str(bm["label"]), rank]
			var lw := font.get_string_size(lbl, HORIZONTAL_ALIGNMENT_LEFT, -1, 11).x
			draw_string(font, Vector2(rx + (slot_w - lw) * 0.5, y0 + 14.0), lbl, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, rc)
