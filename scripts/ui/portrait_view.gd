class_name OfficerPortrait
extends Control

## 古典工笔水墨半身武将肖像画布（v4.4 精修版：多层宣纸光韵、立体五官分缕胡须、
## 鱼鳞甲/护心镜/兽面肩吞/交领玉带/凤钗步摇与名将专属兵刃道具，全凸多边形无三角化警告）

var _officer: Dictionary = {}
var _faction_color: Color = Color("#5a8da8")
var _skill_name: String = ""

const FEMALE_NAMES: Array[String] = [
	"貂蝉", "大乔", "小乔", "孙尚香", "黄月英", "祝融",
	"张春华", "张星彩", "蔡夫人", "甘夫人", "糜夫人", "吴国太", "何太后",
]

func _init(min_sz: Vector2 = Vector2(96, 118)) -> void:
	custom_minimum_size = min_sz
	mouse_filter = Control.MOUSE_FILTER_IGNORE

func set_officer(off: Dictionary, faction_color: Color = Color("#5a8da8"), skill_name: String = "") -> void:
	_officer = off
	_faction_color = faction_color
	_skill_name = skill_name
	queue_redraw()

func clear_officer() -> void:
	_officer = {}
	_skill_name = ""
	queue_redraw()

func _seed_hash(text: String) -> int:
	var h: int = 0
	for i in range(text.length()):
		h = (h * 131 + text.unicode_at(i)) & 0x7fffffff
	return h

func _draw() -> void:
	var w: float = size.x
	var h: float = size.y
	if w < 10.0 or h < 10.0:
		return
	var font: Font = InkTheme.get_font()
	var smin: float = minf(w, h)

	# 1. 背景：多层宣纸暖光渐变 + 淡雅云山 + 四角鎏金回纹 + 柔和墨韵暗角
	_draw_background(w, h, smin)

	if _officer.is_empty():
		_draw_frame_and_corners(w, h)
		var empty_txt: String = "无将"
		var ew: float = font.get_string_size(empty_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x
		draw_string(font, Vector2((w - ew) * 0.5, h * 0.52), empty_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 14, InkTheme.INK_MUTED)
		return

	var off_name: String = str(_officer.get("name", "无名"))
	var seed_str: String = str(_officer.get("portrait_seed", off_name))
	var hv: int = _seed_hash(seed_str + off_name)
	var st: Dictionary = _officer.get("stats", {})
	var lead: int = int(st.get("leadership", 60))
	var might: int = int(st.get("might", 60))
	var intel: int = int(st.get("intellect", 60))
	var pol: int = int(st.get("politics", 60))
	var cha: int = int(st.get("charisma", 60))

	var is_female: bool = FEMALE_NAMES.has(off_name)
	var arch: String = "warrior"
	if intel >= might and intel >= pol and intel >= lead:
		arch = "strategist"
	elif pol >= might and pol >= lead:
		arch = "governor"
	elif cha >= 88 and lead >= 70:
		arch = "ruler"

	# 定制名将视觉参数
	var skin: Color = Color("#ecd1b0")
	var robe_col: Color = _faction_color.darkened(0.28)
	var accent_col: Color = InkTheme.BRASS_LIGHT
	var hat_style: String = arch
	var beard_style: int = 0 if is_female else (hv % 4) # 0无 1短髯 2长须 3虬髯
	var has_plumes: bool = false
	var has_fan: bool = false
	var has_fur: bool = false
	var is_fierce: bool = (might >= 88 and not is_female)

	match off_name:
		"关羽":
			skin = Color("#d5866b")
			robe_col = Color("#2a6240")
			accent_col = Color("#e0bb58")
			hat_style = "warrior_cap"
			beard_style = 2
			is_fierce = true
		"张飞":
			skin = Color("#d3af90")
			robe_col = Color("#2a2725")
			accent_col = Color("#c84332")
			hat_style = "warrior"
			beard_style = 3
			is_fierce = true
		"诸葛亮":
			skin = Color("#f0dcc2")
			robe_col = Color("#ebe4d3")
			accent_col = Color("#396e62")
			hat_style = "strategist"
			beard_style = 1
			has_fan = true
		"吕布":
			skin = Color("#e8c8a6")
			robe_col = Color("#8f241f")
			accent_col = Color("#f2cc58")
			hat_style = "lubu"
			beard_style = 0
			has_plumes = true
			is_fierce = true
		"曹操":
			skin = Color("#ebd0b0")
			robe_col = Color("#263b52")
			accent_col = Color("#e5c268")
			hat_style = "ruler"
			beard_style = 1
		"刘备":
			skin = Color("#edd4b5")
			robe_col = Color("#325b3a")
			accent_col = Color("#e5c268")
			hat_style = "ruler"
			beard_style = 1
		"孙权":
			skin = Color("#ebd0b0")
			robe_col = Color("#215752")
			accent_col = Color("#dcb754")
			hat_style = "ruler"
			beard_style = 1
		"周瑜":
			skin = Color("#f1dcc2")
			robe_col = Color("#dfd8c9")
			accent_col = Color("#9e3328")
			hat_style = "handsome_gen"
			beard_style = 0
		"司马懿":
			skin = Color("#e6cfb4")
			robe_col = Color("#2b2530")
			accent_col = Color("#c29c54")
			hat_style = "strategist"
			beard_style = 1
		"张角":
			skin = Color("#e2c7a4")
			robe_col = Color("#c9ad40")
			accent_col = Color("#7a3022")
			hat_style = "taoist"
			beard_style = 2
		"董卓":
			skin = Color("#cfa789")
			robe_col = Color("#543124")
			accent_col = Color("#ce8e44")
			hat_style = "warrior"
			beard_style = 3
			has_fur = true
			is_fierce = true
		"孟获", "兀突骨":
			skin = Color("#c79a72")
			robe_col = Color("#6e4c2e")
			accent_col = Color("#d8b766")
			hat_style = "nanman"
			beard_style = 3
			has_fur = true
			is_fierce = true
		"赵云", "马超", "孙策":
			skin = Color("#edd6b9")
			robe_col = _faction_color.lerp(Color("#e6e0d0"), 0.50)
			accent_col = Color("#e8cc7e")
			hat_style = "handsome_gen"
			beard_style = 0
		"貂蝉", "大乔", "小乔", "孙尚香", "黄月英", "祝融":
			skin = Color("#f4dfd0")
			robe_col = _faction_color.lerp(Color("#b64238"), 0.44)
			accent_col = Color("#f2d06b")
			hat_style = "female"
			beard_style = 0

	var cx: float = w * 0.5
	var head_y: float = h * 0.355
	var head_rx: float = smin * 0.168
	var head_ry: float = head_rx * 1.19
	var is_armored: bool = (arch == "warrior" or hat_style in ["lubu", "handsome_gen", "warrior_cap"]) and not is_female

	# 2. 吕布双翎 / 背后披风飘带 / 兵刃背层
	if has_plumes:
		_draw_lubu_plumes(cx, head_y, head_rx, head_ry, w, h)
	if is_female:
		_draw_female_ribbons(cx, h, head_rx, accent_col, robe_col)

	# 3. 躯干/甲胄/儒袍与精细服饰纹路
	_draw_garment(cx, w, h, head_rx, robe_col, accent_col, is_armored, is_female, has_fur, hat_style)

	# 4. 颈部阴影、耳廓与立体脸庞轮廓
	var neck_w: float = head_rx * (0.64 if is_female else 0.78)
	var neck_rect := Rect2(cx - neck_w * 0.5, head_y + head_ry * 0.52, neck_w, h * 0.16)
	draw_rect(neck_rect, skin.darkened(0.08), true)
	# 下颌投在颈部的柔和阴影（凸三角形）
	draw_colored_polygon(PackedVector2Array([
		Vector2(cx - neck_w * 0.52, head_y + head_ry * 0.55),
		Vector2(cx + neck_w * 0.52, head_y + head_ry * 0.55),
		Vector2(cx, head_y + head_ry * 1.12),
	]), Color(0.24, 0.15, 0.10, 0.28))

	# 左右耳廓
	var ear_y: float = head_y + head_ry * 0.04
	var ear_r: float = head_rx * 0.22
	draw_circle(Vector2(cx - head_rx * 0.92, ear_y), ear_r, skin.darkened(0.09))
	draw_arc(Vector2(cx - head_rx * 0.92, ear_y), ear_r, PI * 0.45, PI * 1.55, 8, Color("#4a3324"), 1.0)
	draw_circle(Vector2(cx + head_rx * 0.92, ear_y), ear_r, skin.darkened(0.09))
	draw_arc(Vector2(cx + head_rx * 0.92, ear_y), ear_r, -PI * 0.55, PI * 0.55, 8, Color("#4a3324"), 1.0)

	# 鹅蛋 / 方正脸型（严格凸 10 边形）
	var jaw_w: float = 0.70 if is_female else (0.86 if is_armored else 0.78)
	var chin_y: float = head_y + head_ry * (0.98 if is_female else 0.96)
	var face_pts := PackedVector2Array([
		Vector2(cx, head_y - head_ry * 0.98),
		Vector2(cx + head_rx * 0.66, head_y - head_ry * 0.76),
		Vector2(cx + head_rx * 0.96, head_y - head_ry * 0.22),
		Vector2(cx + head_rx * 0.94, head_y + head_ry * 0.22),
		Vector2(cx + head_rx * jaw_w, head_y + head_ry * 0.68),
		Vector2(cx, chin_y),
		Vector2(cx - head_rx * jaw_w, head_y + head_ry * 0.68),
		Vector2(cx - head_rx * 0.94, head_y + head_ry * 0.22),
		Vector2(cx - head_rx * 0.96, head_y - head_ry * 0.22),
		Vector2(cx - head_rx * 0.66, head_y - head_ry * 0.76),
	])
	draw_colored_polygon(face_pts, skin)
	# 颧骨与右侧淡阴影增加立体感
	draw_circle(Vector2(cx - head_rx * 0.44, head_y + head_ry * 0.14), head_rx * 0.28,
		Color(0.84, 0.36, 0.32, 0.15 if is_female else 0.06))
	draw_circle(Vector2(cx + head_rx * 0.44, head_y + head_ry * 0.14), head_rx * 0.28,
		Color(0.84, 0.36, 0.32, 0.15 if is_female else 0.06))
	draw_colored_polygon(PackedVector2Array([
		Vector2(cx + head_rx * 0.56, head_y - head_ry * 0.52),
		Vector2(cx + head_rx * 0.93, head_y - head_ry * 0.16),
		Vector2(cx + head_rx * 0.90, head_y + head_ry * 0.24),
		Vector2(cx + head_rx * jaw_w, head_y + head_ry * 0.64),
		Vector2(cx + head_rx * 0.42, head_y + head_ry * 0.52),
	]), Color(0.28, 0.18, 0.12, 0.08))
	var face_out := face_pts.duplicate()
	face_out.append(face_pts[0])
	draw_polyline(face_out, Color("#3a2a1e"), 1.3)

	# 细腻发际线与两侧鬓角
	var hair_col: Color = Color("#241d19") if off_name != "孙权" else Color("#593627")
	draw_polyline(PackedVector2Array([
		Vector2(cx - head_rx * 0.90, head_y - head_ry * 0.18),
		Vector2(cx - head_rx * 0.84, head_y - head_ry * 0.52),
		Vector2(cx - head_rx * 0.38, head_y - head_ry * 0.72),
		Vector2(cx, head_y - head_ry * 0.62),
		Vector2(cx + head_rx * 0.38, head_y - head_ry * 0.72),
		Vector2(cx + head_rx * 0.84, head_y - head_ry * 0.52),
		Vector2(cx + head_rx * 0.90, head_y - head_ry * 0.18),
	]), hair_col, 2.2)
	if not is_female:
		# 鬓角短须阴影
		draw_line(Vector2(cx - head_rx * 0.88, head_y - head_ry * 0.08), Vector2(cx - head_rx * 0.84, head_y + head_ry * 0.28), hair_col, 2.0)
		draw_line(Vector2(cx + head_rx * 0.88, head_y - head_ry * 0.08), Vector2(cx + head_rx * 0.84, head_y + head_ry * 0.28), hair_col, 2.0)

	# 5. 精致五官（眼白 + 瞳孔 + 高光 + 性格眉峰 + 立体鼻梁 + 唇）
	_draw_face_features(cx, head_y, head_rx, head_ry, skin, hair_col, arch, is_female, is_fierce, off_name)

	# 6. 分缕胡须与高光丝线
	_draw_beard(cx, head_y, head_rx, head_ry, hair_col, beard_style, off_name)

	# 7. 头冠 / 发髻 / 凤钗步摇
	_draw_headgear(cx, head_y, head_rx, head_ry, hat_style, is_female, accent_col, hair_col, arch)

	# 8. 名将专属兵器 / 道具前景（侧边展示，绝不遮挡面部与姓名条）
	_draw_signature_prop(off_name, has_fan, cx, w, h, head_rx, head_ry)

	# 9. 右上角特技朱砂徽印 & 底部暗墨鎏金姓名条
	var has_skill_badge: bool = (_skill_name != "" and w >= 86.0)
	if has_skill_badge:
		var sk_sz: int = 10
		var sk_w: float = font.get_string_size(_skill_name, HORIZONTAL_ALIGNMENT_LEFT, -1, sk_sz).x + 9.0
		var srect := Rect2(Vector2(w - sk_w - 5.0, 5.0), Vector2(sk_w, 17.0))
		draw_rect(srect, InkTheme.CINNABAR, true)
		draw_rect(srect, InkTheme.BRASS_LIGHT, false, 1.0)
		draw_string(font, Vector2(w - sk_w - 1.0, 17.0), _skill_name, HORIZONTAL_ALIGNMENT_LEFT, -1, sk_sz, InkTheme.IVORY_TEXT)

	var bar_h: float = clampf(h * 0.18, 18.0, 24.0)
	draw_rect(Rect2(Vector2(0.0, h - bar_h), Vector2(w, bar_h)), Color(0.08, 0.07, 0.06, 0.90), true)
	draw_line(Vector2(0.0, h - bar_h), Vector2(w, h - bar_h), InkTheme.BRASS_BORDER, 1.2)
	var name_sz: int = clampi(int(bar_h * 0.64), 11, 14)
	var nw: float = font.get_string_size(off_name, HORIZONTAL_ALIGNMENT_LEFT, -1, name_sz).x
	draw_string(font, Vector2((w - nw) * 0.5, h - bar_h * 0.25), off_name, HORIZONTAL_ALIGNMENT_LEFT, -1, name_sz, InkTheme.BRASS_LIGHT)

	_draw_frame_and_corners(w, h, has_skill_badge)

func _draw_background(w: float, h: float, smin: float) -> void:
	# 多层宣纸暖光垂直渐变
	var bands: int = 6
	for i in range(bands):
		var t: float = float(i) / float(bands)
		var bh: float = h / float(bands) + 1.0
		var base_c: Color = Color("#efe5cd").lerp(Color("#d9cab0"), t)
		draw_rect(Rect2(0.0, float(i) * (h / float(bands)), w, bh), base_c, true)
	# 淡淡势力氛围光晕
	draw_rect(Rect2(Vector2.ZERO, size), Color(_faction_color.r, _faction_color.g, _faction_color.b, 0.18), true)
	draw_circle(Vector2(w * 0.5, h * 0.36), smin * 0.42, Color(1.0, 0.97, 0.88, 0.24))

	# 朱砂祥云旭日 + 淡金细环
	var sun_c := Vector2(w * 0.77, h * 0.23)
	var sun_r: float = smin * 0.21
	draw_circle(sun_c, sun_r, Color(0.66, 0.22, 0.16, 0.14))
	draw_arc(sun_c, sun_r * 1.06, 0.0, TAU, 28, Color(0.76, 0.60, 0.30, 0.18), 1.0)

	# 淡雅远山（全部用独立凸三角形拼接，避免凹多边形）
	draw_colored_polygon(PackedVector2Array([
		Vector2(-w * 0.04, h), Vector2(w * 0.24, h * 0.56), Vector2(w * 0.56, h)
	]), Color(0.22, 0.26, 0.24, 0.09))
	draw_colored_polygon(PackedVector2Array([
		Vector2(w * 0.44, h), Vector2(w * 0.82, h * 0.50), Vector2(w * 1.08, h)
	]), Color(0.18, 0.22, 0.20, 0.12))
	draw_colored_polygon(PackedVector2Array([
		Vector2(w * 0.22, h), Vector2(w * 0.56, h * 0.66), Vector2(w * 0.88, h)
	]), Color(0.20, 0.21, 0.19, 0.08))

	# 淡雅云纹弧线
	var cloud_c := Color(0.98, 0.95, 0.88, 0.36)
	draw_arc(Vector2(w * 0.20, h * 0.24), smin * 0.13, PI * 0.9, PI * 1.9, 12, cloud_c, 1.8)
	draw_line(Vector2(w * 0.06, h * 0.26), Vector2(w * 0.34, h * 0.26), cloud_c, 1.6)
	draw_arc(Vector2(w * 0.80, h * 0.42), smin * 0.10, PI * 0.85, PI * 1.95, 10, cloud_c, 1.4)

	# 柔和墨韵暗角（四边渐变条）
	var vig_d: float = smin * 0.14
	for k in range(3):
		var frac: float = float(k) / 3.0
		var thick: float = vig_d * (1.0 - frac * 0.62)
		var alpha: float = 0.08 - frac * 0.022
		var vc := Color(0.14, 0.11, 0.08, alpha)
		draw_rect(Rect2(0.0, 0.0, w, thick), vc, true)
		draw_rect(Rect2(0.0, h - thick, w, thick), vc, true)
		draw_rect(Rect2(0.0, 0.0, thick, h), vc, true)
		draw_rect(Rect2(w - thick, 0.0, thick, h), vc, true)

func _draw_frame_and_corners(w: float, h: float, skip_top_right: bool = false) -> void:
	# 外鎏金双框
	draw_rect(Rect2(Vector2.ZERO, size), InkTheme.BRASS_BORDER, false, 2.0)
	if w >= 60.0 and h >= 72.0:
		draw_rect(Rect2(Vector2(3.0, 3.0), Vector2(w - 6.0, h - 6.0)), Color(InkTheme.BRASS_LIGHT.r, InkTheme.BRASS_LIGHT.g, InkTheme.BRASS_LIGHT.b, 0.42), false, 1.0)
		# 四角简约回纹鎏金纹饰（右上角存在特技朱砂徽印时让位，避免交叉压字）
		var cs: float = clampf(minf(w, h) * 0.095, 6.0, 12.0)
		var gc := Color(InkTheme.BRASS_LIGHT.r, InkTheme.BRASS_LIGHT.g, InkTheme.BRASS_LIGHT.b, 0.72)
		var top_l := Vector2(4.0, 4.0)
		var top_r := Vector2(w - 4.0, 4.0)
		var bot_l := Vector2(4.0, h - 4.0)
		var bot_r := Vector2(w - 4.0, h - 4.0)
		draw_polyline(PackedVector2Array([top_l + Vector2(cs, 0.0), top_l, top_l + Vector2(0.0, cs), top_l + Vector2(cs * 0.45, cs), top_l + Vector2(cs * 0.45, cs * 0.45)]), gc, 1.2)
		if not skip_top_right:
			draw_polyline(PackedVector2Array([top_r + Vector2(-cs, 0.0), top_r, top_r + Vector2(0.0, cs), top_r + Vector2(-cs * 0.45, cs), top_r + Vector2(-cs * 0.45, cs * 0.45)]), gc, 1.2)
		draw_polyline(PackedVector2Array([bot_l + Vector2(cs, 0.0), bot_l, bot_l + Vector2(0.0, -cs)]), gc, 1.2)
		draw_polyline(PackedVector2Array([bot_r + Vector2(-cs, 0.0), bot_r, bot_r + Vector2(0.0, -cs)]), gc, 1.2)

func _draw_lubu_plumes(cx: float, head_y: float, head_rx: float, head_ry: float, w: float, h: float) -> void:
	var base_l := Vector2(cx - head_rx * 0.32, head_y - head_ry * 1.06)
	var base_r := Vector2(cx + head_rx * 0.32, head_y - head_ry * 1.06)
	draw_polyline(PackedVector2Array([base_l, Vector2(cx - w * 0.25, h * 0.07), Vector2(cx - w * 0.44, h * 0.17)]), Color("#b83025"), 3.2)
	draw_polyline(PackedVector2Array([base_l, Vector2(cx - w * 0.25, h * 0.068), Vector2(cx - w * 0.42, h * 0.16)]), Color("#f2c868"), 1.0)
	draw_polyline(PackedVector2Array([base_r, Vector2(cx + w * 0.25, h * 0.07), Vector2(cx + w * 0.44, h * 0.17)]), Color("#b83025"), 3.2)
	draw_polyline(PackedVector2Array([base_r, Vector2(cx + w * 0.25, h * 0.068), Vector2(cx + w * 0.42, h * 0.16)]), Color("#f2c868"), 1.0)

func _draw_female_ribbons(cx: float, h: float, head_rx: float, accent_col: Color, robe_col: Color) -> void:
	var rib_col := accent_col.lerp(robe_col.lightened(0.32), 0.55)
	rib_col.a = 0.85
	draw_polyline(PackedVector2Array([
		Vector2(cx - head_rx * 1.5, h * 0.58),
		Vector2(cx - head_rx * 2.1, h * 0.72),
		Vector2(cx - head_rx * 1.8, h * 0.86),
	]), rib_col, 4.2)
	draw_polyline(PackedVector2Array([
		Vector2(cx + head_rx * 1.5, h * 0.58),
		Vector2(cx + head_rx * 2.1, h * 0.72),
		Vector2(cx + head_rx * 1.8, h * 0.86),
	]), rib_col, 4.2)

func _draw_garment(cx: float, w: float, h: float, head_rx: float, robe_col: Color, accent_col: Color, is_armored: bool, is_female: bool, has_fur: bool, hat_style: String) -> void:
	# 披风领背影
	if is_armored or hat_style == "ruler":
		var cape_col := robe_col.darkened(0.42)
		if hat_style == "lubu":
			cape_col = Color("#6a1612")
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - w * 0.46, h * 0.88),
			Vector2(cx - w * 0.39, h * 0.56),
			Vector2(cx + w * 0.39, h * 0.56),
			Vector2(cx + w * 0.46, h * 0.88),
		]), cape_col)

	# 主体躯干（严格凸六边形）
	var body_poly := PackedVector2Array([
		Vector2(cx - w * 0.40, h * 0.88),
		Vector2(cx - w * 0.35, h * 0.60),
		Vector2(cx - head_rx * 0.92, h * 0.50),
		Vector2(cx + head_rx * 0.92, h * 0.50),
		Vector2(cx + w * 0.35, h * 0.60),
		Vector2(cx + w * 0.40, h * 0.88),
	])
	draw_colored_polygon(body_poly, robe_col)
	var body_out := body_poly.duplicate()
	body_out.append(body_poly[0])
	draw_polyline(body_out, Color("#1e1813"), 1.6)

	# 交领与暗纹
	draw_line(Vector2(cx - head_rx * 0.58, h * 0.50), Vector2(cx + w * 0.06, h * 0.72), accent_col, 2.8)
	draw_line(Vector2(cx + head_rx * 0.58, h * 0.50), Vector2(cx - w * 0.06, h * 0.72), accent_col, 2.8)
	draw_line(Vector2(cx - head_rx * 0.72, h * 0.51), Vector2(cx + w * 0.02, h * 0.74), Color(1.0, 0.94, 0.76, 0.42), 1.0)
	draw_line(Vector2(cx + head_rx * 0.72, h * 0.51), Vector2(cx - w * 0.02, h * 0.74), Color(1.0, 0.94, 0.76, 0.42), 1.0)

	if is_armored:
		# 鱼鳞甲片纹路（交错弧线）
		var scale_col := Color(0.95, 0.88, 0.72, 0.28)
		var step_x: float = maxf(6.0, head_rx * 0.48)
		var step_y: float = maxf(5.5, h * 0.048)
		for row in range(3):
			var sy: float = h * 0.66 + float(row) * step_y
			var offset: float = (step_x * 0.5) if (row % 2 == 1) else 0.0
			for col_i in range(-2, 3):
				var sx: float = cx + float(col_i) * step_x + offset
				if absf(sx - cx) <= w * 0.25:
					draw_arc(Vector2(sx, sy), step_x * 0.52, 0.15, PI - 0.15, 6, scale_col, 1.0)

		# 亮铜护心镜
		var mir_c := Vector2(cx, h * 0.69)
		var mir_r: float = clampf(head_rx * 0.56, 5.5, 11.5)
		draw_circle(mir_c, mir_r + 1.2, Color("#2c2219"))
		draw_circle(mir_c, mir_r, Color("#d4ad54"))
		draw_circle(mir_c, mir_r * 0.76, Color("#f2d888"))
		draw_circle(mir_c + Vector2(-mir_r * 0.24, -mir_r * 0.24), mir_r * 0.26, Color(1.0, 0.99, 0.90, 0.78))
		draw_arc(mir_c, mir_r, 0.0, TAU, 16, Color("#5a4018"), 1.0)

		# 兽面肩吞（左右精修）
		var pauldron_r: float = head_rx * 0.58
		var sides: Array[float] = [-1.0, 1.0]
		for side in sides:
			var pc := Vector2(cx + side * w * 0.285, h * 0.615)
			draw_circle(pc, pauldron_r + 1.2, Color("#261d16"))
			draw_circle(pc, pauldron_r, accent_col.darkened(0.20))
			draw_arc(pc, pauldron_r * 0.78, 0.0, TAU, 14, accent_col.lightened(0.25), 1.3)
			# 兽目与额纹点缀
			draw_circle(pc + Vector2(-side * pauldron_r * 0.22, -pauldron_r * 0.10), maxf(1.2, pauldron_r * 0.14), Color("#261914"))
			draw_circle(pc + Vector2(side * pauldron_r * 0.22, -pauldron_r * 0.10), maxf(1.2, pauldron_r * 0.14), Color("#261914"))
			draw_circle(pc + Vector2(0.0, pauldron_r * 0.26), maxf(1.4, pauldron_r * 0.16), Color("#8f241f"))
	elif is_female:
		# 女将曲裾丝绸叠襟与云纹腰封
		var sash_y: float = h * 0.74
		draw_rect(Rect2(cx - w * 0.28, sash_y, w * 0.56, h * 0.06), accent_col.darkened(0.10), true)
		draw_circle(Vector2(cx, sash_y + h * 0.03), maxf(3.0, head_rx * 0.22), Color("#d64838"))
		draw_circle(Vector2(cx, sash_y + h * 0.03), maxf(1.5, head_rx * 0.11), Color("#f6e090"))
	else:
		# 文臣 / 君主：多层曲裾暗纹与青白玉带
		draw_line(Vector2(cx - head_rx * 0.85, h * 0.62), Vector2(cx - w * 0.22, h * 0.84), Color(1.0, 0.96, 0.84, 0.20), 1.2)
		draw_line(Vector2(cx + head_rx * 0.85, h * 0.62), Vector2(cx + w * 0.22, h * 0.84), Color(1.0, 0.96, 0.84, 0.20), 1.2)
		var belt_y: float = h * 0.75
		draw_rect(Rect2(cx - w * 0.30, belt_y, w * 0.60, maxf(4.5, h * 0.05)), Color("#2b231c"), true)
		draw_line(Vector2(cx - w * 0.30, belt_y), Vector2(cx + w * 0.30, belt_y), accent_col, 1.0)
		# 玉带扣
		draw_rect(Rect2(cx - head_rx * 0.32, belt_y - 1.0, head_rx * 0.64, maxf(6.5, h * 0.062)), Color("#cbe0d4"), true)
		draw_rect(Rect2(cx - head_rx * 0.32, belt_y - 1.0, head_rx * 0.64, maxf(6.5, h * 0.062)), accent_col, false, 1.1)

	if has_fur:
		draw_rect(Rect2(cx - w * 0.37, h * 0.54, w * 0.74, h * 0.085), Color("#9d8566"), true)
		for fi in range(-4, 5):
			var fx: float = cx + float(fi) * (w * 0.08)
			draw_line(Vector2(fx, h * 0.545), Vector2(fx + 2.0, h * 0.618), Color("#6e593f"), 1.0)

func _draw_face_features(cx: float, head_y: float, head_rx: float, head_ry: float, skin: Color, hair_col: Color, arch: String, is_female: bool, is_fierce: bool, off_name: String) -> void:
	var eye_y: float = head_y - head_ry * 0.03
	var eye_dx: float = head_rx * 0.40
	var brow_col: Color = Color("#201813")
	var eye_r: float = clampf(head_rx * 0.22, 2.2, 4.5)

	# 眼白（杏眼/凤眼/虎目）+ 深色瞳孔 + 高光
	var sides: Array[float] = [-1.0, 1.0]
	for side in sides:
		var ec := Vector2(cx + side * eye_dx, eye_y)
		# 眼白小椭圆（用 4 点菱形凸多边形模拟）
		var eh: float = eye_r * (0.48 if (off_name == "关羽" or is_female) else 0.58)
		draw_colored_polygon(PackedVector2Array([
			ec + Vector2(-eye_r, 0.0),
			ec + Vector2(0.0, -eh),
			ec + Vector2(eye_r, 0.0),
			ec + Vector2(0.0, eh * 0.85),
		]), Color("#faf6ee"))
		# 上眼睑墨线
		draw_polyline(PackedVector2Array([
			ec + Vector2(-eye_r * 1.15, eh * 0.15 if side > 0.0 else -eh * 0.12),
			ec + Vector2(0.0, -eh * 1.05),
			ec + Vector2(eye_r * 1.15, -eh * 0.12 if side > 0.0 else eh * 0.15),
		]), brow_col, 1.5 if is_female else 1.3)
		# 瞳孔 + 眼神光
		var pupil_r: float = clampf(eye_r * 0.52, 1.4, 2.6)
		draw_circle(ec, pupil_r, brow_col)
		draw_circle(ec + Vector2(-pupil_r * 0.32, -pupil_r * 0.32), maxf(0.6, pupil_r * 0.32), Color("#fffaf0"))

	# 灵动眉峰：武将剑眉、谋士清眉、女将柳叶眉
	var brow_y: float = eye_y - eye_r * 1.65
	if is_female:
		draw_polyline(PackedVector2Array([
			Vector2(cx - eye_dx - eye_r * 1.3, brow_y + 1.5),
			Vector2(cx - eye_dx, brow_y - 1.5),
			Vector2(cx - eye_dx + eye_r * 1.0, brow_y + 0.6),
		]), brow_col, 1.2)
		draw_polyline(PackedVector2Array([
			Vector2(cx + eye_dx - eye_r * 1.0, brow_y + 0.6),
			Vector2(cx + eye_dx, brow_y - 1.5),
			Vector2(cx + eye_dx + eye_r * 1.3, brow_y + 1.5),
		]), brow_col, 1.2)
	elif is_fierce or arch == "warrior":
		draw_polyline(PackedVector2Array([
			Vector2(cx - eye_dx - eye_r * 1.35, brow_y - 1.8),
			Vector2(cx - eye_dx + eye_r * 0.2, brow_y - 0.8),
			Vector2(cx - eye_dx + eye_r * 1.1, brow_y + 1.8),
		]), hair_col, 2.4)
		draw_polyline(PackedVector2Array([
			Vector2(cx + eye_dx - eye_r * 1.1, brow_y + 1.8),
			Vector2(cx + eye_dx - eye_r * 0.2, brow_y - 0.8),
			Vector2(cx + eye_dx + eye_r * 1.35, brow_y - 1.8),
		]), hair_col, 2.4)
	else:
		draw_polyline(PackedVector2Array([
			Vector2(cx - eye_dx - eye_r * 1.2, brow_y + 0.8),
			Vector2(cx - eye_dx, brow_y - 1.6),
			Vector2(cx - eye_dx + eye_r * 1.0, brow_y + 0.4),
		]), hair_col, 1.8)
		draw_polyline(PackedVector2Array([
			Vector2(cx + eye_dx - eye_r * 1.0, brow_y + 0.4),
			Vector2(cx + eye_dx, brow_y - 1.6),
			Vector2(cx + eye_dx + eye_r * 1.2, brow_y + 0.8),
		]), hair_col, 1.8)

	# 立体鼻梁（淡高光 + 鼻影 + 鼻翼）
	var nose_top_y: float = eye_y + head_ry * 0.04
	var nose_bot_y: float = head_y + head_ry * 0.34
	draw_line(Vector2(cx - 0.8, nose_top_y), Vector2(cx - 0.8, nose_bot_y - 1.5), Color(1.0, 0.96, 0.88, 0.36), 1.3)
	draw_line(Vector2(cx + 1.0, nose_top_y + 1.0), Vector2(cx + 1.0, nose_bot_y), skin.darkened(0.28), 1.2)
	draw_line(Vector2(cx - 2.6, nose_bot_y), Vector2(cx + 2.6, nose_bot_y), Color(0.32, 0.20, 0.14, 0.55), 1.1)

	# 唇
	var lip_y: float = head_y + head_ry * 0.54
	var lip_w: float = head_rx * (0.28 if is_female else 0.34)
	var lip_col: Color = Color("#b8433b") if is_female else Color("#724236")
	draw_line(Vector2(cx - lip_w, lip_y), Vector2(cx, lip_y + (0.8 if is_female else 0.4)), lip_col, 1.9 if is_female else 1.7)
	draw_line(Vector2(cx, lip_y + (0.8 if is_female else 0.4)), Vector2(cx + lip_w, lip_y), lip_col, 1.9 if is_female else 1.7)

func _draw_beard(cx: float, head_y: float, head_rx: float, head_ry: float, hair_col: Color, beard_style: int, off_name: String) -> void:
	if beard_style == 0:
		return
	var hi_col: Color = hair_col.lightened(0.26)
	if beard_style == 1:
		# 儒雅短髯 + 分缕高光丝线
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 0.30, head_y + head_ry * 0.72),
			Vector2(cx + head_rx * 0.30, head_y + head_ry * 0.72),
			Vector2(cx + head_rx * 0.14, head_y + head_ry * 1.08),
			Vector2(cx, head_y + head_ry * 1.22),
			Vector2(cx - head_rx * 0.14, head_y + head_ry * 1.08),
		]), hair_col)
		draw_line(Vector2(cx - head_rx * 0.10, head_y + head_ry * 0.76), Vector2(cx - head_rx * 0.04, head_y + head_ry * 1.12), hi_col, 0.9)
		draw_line(Vector2(cx + head_rx * 0.10, head_y + head_ry * 0.76), Vector2(cx + head_rx * 0.04, head_y + head_ry * 1.12), hi_col, 0.9)
	elif beard_style == 2:
		# 关羽 / 张角飘逸美髯长须
		var len_mult: float = 2.55 if off_name == "关羽" else 2.25
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 0.44, head_y + head_ry * 0.66),
			Vector2(cx + head_rx * 0.44, head_y + head_ry * 0.66),
			Vector2(cx + head_rx * 0.24, head_y + head_ry * (len_mult - 0.18)),
			Vector2(cx, head_y + head_ry * len_mult),
			Vector2(cx - head_rx * 0.24, head_y + head_ry * (len_mult - 0.18)),
		]), hair_col)
		for k in range(-2, 3):
			var fx: float = float(k) * head_rx * 0.12
			draw_line(Vector2(cx + fx, head_y + head_ry * 0.72), Vector2(cx + fx * 0.45, head_y + head_ry * (len_mult - 0.12)), hi_col, 0.9)
	elif beard_style == 3:
		# 虬髯满腮（拆成 3 个严格凸多边形：左颊 + 右颊 + 下巴蓬须）
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 0.90, head_y + head_ry * 0.20),
			Vector2(cx - head_rx * 0.46, head_y + head_ry * 0.56),
			Vector2(cx - head_rx * 0.52, head_y + head_ry * 1.18),
			Vector2(cx - head_rx * 0.84, head_y + head_ry * 0.78),
		]), hair_col)
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx + head_rx * 0.90, head_y + head_ry * 0.20),
			Vector2(cx + head_rx * 0.84, head_y + head_ry * 0.78),
			Vector2(cx + head_rx * 0.52, head_y + head_ry * 1.18),
			Vector2(cx + head_rx * 0.46, head_y + head_ry * 0.56),
		]), hair_col)
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 0.64, head_y + head_ry * 0.62),
			Vector2(cx + head_rx * 0.64, head_y + head_ry * 0.62),
			Vector2(cx + head_rx * 0.58, head_y + head_ry * 1.24),
			Vector2(cx, head_y + head_ry * 1.56),
			Vector2(cx - head_rx * 0.58, head_y + head_ry * 1.24),
		]), hair_col)
		for k in range(-2, 3):
			var fx: float = float(k) * head_rx * 0.18
			draw_line(Vector2(cx + fx, head_y + head_ry * 0.70), Vector2(cx + fx * 1.05, head_y + head_ry * 1.38), hi_col, 0.9)

func _draw_headgear(cx: float, head_y: float, head_rx: float, head_ry: float, hat_style: String, is_female: bool, accent_col: Color, hair_col: Color, arch: String) -> void:
	var top_y: float = head_y - head_ry * 0.58
	if is_female or hat_style == "female":
		draw_circle(Vector2(cx, top_y - 4.0), head_rx * 0.74, hair_col)
		draw_circle(Vector2(cx - head_rx * 0.68, head_y - head_ry * 0.30), head_rx * 0.36, hair_col)
		draw_circle(Vector2(cx + head_rx * 0.68, head_y - head_ry * 0.30), head_rx * 0.36, hair_col)
		# 凤钗步摇与垂珠
		draw_line(Vector2(cx - head_rx * 1.05, top_y - 8.0), Vector2(cx + head_rx * 1.05, top_y - 8.0), Color("#f2d06b"), 2.0)
		draw_circle(Vector2(cx, top_y - 10.0), 4.0, Color("#d44534"))
		draw_circle(Vector2(cx, top_y - 10.0), 1.8, Color("#fff2b8"))
		# 左右珠串步摇
		draw_line(Vector2(cx - head_rx * 0.96, top_y - 8.0), Vector2(cx - head_rx * 1.02, top_y + 3.0), Color("#e5c268"), 1.0)
		draw_circle(Vector2(cx - head_rx * 1.02, top_y + 4.5), 2.1, Color("#f7f1e0"))
		draw_line(Vector2(cx + head_rx * 0.96, top_y - 8.0), Vector2(cx + head_rx * 1.02, top_y + 3.0), Color("#e5c268"), 1.0)
		draw_circle(Vector2(cx + head_rx * 1.02, top_y + 4.5), 2.1, Color("#f7f1e0"))
	elif hat_style == "strategist":
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 1.06, top_y + 4.0),
			Vector2(cx - head_rx * 0.74, top_y - head_ry * 0.96),
			Vector2(cx + head_rx * 0.74, top_y - head_ry * 0.96),
			Vector2(cx + head_rx * 1.06, top_y + 4.0),
		]), Color("#2e373a"))
		draw_line(Vector2(cx - head_rx * 0.88, top_y - 1.5), Vector2(cx + head_rx * 0.88, top_y - 1.5), Color("#ece5d8"), 2.2)
		draw_circle(Vector2(cx, top_y - 1.5), 2.5, Color("#88b8ac"))
	elif hat_style == "ruler":
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 1.04, top_y + 3.0),
			Vector2(cx - head_rx * 0.80, top_y - head_ry * 0.84),
			Vector2(cx + head_rx * 0.80, top_y - head_ry * 0.84),
			Vector2(cx + head_rx * 1.04, top_y + 3.0),
		]), Color("#261e1a"))
		draw_rect(Rect2(cx - head_rx * 1.18, top_y - head_ry * 0.92, head_rx * 2.36, 5.2), Color("#e8cb76"), true)
		draw_circle(Vector2(cx, top_y - head_ry * 0.36), 2.8, Color("#e8cb76"))
	elif hat_style == "taoist":
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 1.06, top_y + 3.0),
			Vector2(cx, top_y - head_ry * 1.08),
			Vector2(cx + head_rx * 1.06, top_y + 3.0),
		]), Color("#d4b946"))
		draw_line(Vector2(cx - head_rx * 0.96, top_y + 2.0), Vector2(cx + head_rx * 0.96, top_y + 2.0), Color("#7a3022"), 2.0)
	elif hat_style == "warrior_cap":
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 1.06, top_y + 4.0),
			Vector2(cx - head_rx * 0.80, top_y - head_ry * 0.68),
			Vector2(cx + head_rx * 0.80, top_y - head_ry * 0.68),
			Vector2(cx + head_rx * 1.06, top_y + 4.0),
		]), Color("#2a6240"))
		draw_rect(Rect2(cx - head_rx * 0.92, top_y - 2.0, head_rx * 1.84, 4.2), Color("#e8cb76"), true)
		draw_circle(Vector2(cx, top_y - 0.5), 2.4, Color("#c84332"))
	elif hat_style == "nanman":
		draw_line(Vector2(cx - head_rx * 1.02, top_y + 2.0), Vector2(cx + head_rx * 1.02, top_y + 2.0), Color("#e2c792"), 4.2)
		draw_colored_polygon(PackedVector2Array([Vector2(cx - head_rx * 0.9, top_y), Vector2(cx - head_rx * 1.28, top_y - 12.0), Vector2(cx - head_rx * 0.52, top_y - 2.0)]), Color("#f2e8d0"))
		draw_colored_polygon(PackedVector2Array([Vector2(cx + head_rx * 0.9, top_y), Vector2(cx + head_rx * 1.28, top_y - 12.0), Vector2(cx + head_rx * 0.52, top_y - 2.0)]), Color("#f2e8d0"))
	elif hat_style == "lubu" or hat_style == "handsome_gen":
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 0.88, top_y + 4.0),
			Vector2(cx - head_rx * 0.44, top_y - head_ry * 0.98),
			Vector2(cx + head_rx * 0.44, top_y - head_ry * 0.98),
			Vector2(cx + head_rx * 0.88, top_y + 4.0),
		]), accent_col)
		draw_rect(Rect2(cx - head_rx * 0.94, top_y + 0.5, head_rx * 1.88, 3.6), accent_col.darkened(0.26), true)
		draw_circle(Vector2(cx, top_y - head_ry * 0.35), 2.8, Color("#c84332"))
	else:
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 1.04, top_y + 5.0),
			Vector2(cx - head_rx * 0.64, top_y - head_ry * 0.68),
			Vector2(cx, top_y - head_ry * 0.94),
			Vector2(cx + head_rx * 0.64, top_y - head_ry * 0.68),
			Vector2(cx + head_rx * 1.04, top_y + 5.0),
		]), Color("#474039") if arch == "warrior" else Color("#2f2a26"))
		draw_circle(Vector2(cx, top_y - head_ry * 0.94), 3.0, Color("#c84332"))

func _draw_signature_prop(off_name: String, has_fan: bool, cx: float, w: float, h: float, head_rx: float, head_ry: float) -> void:
	if w < 52.0 or h < 66.0:
		return
	var bar_top: float = h - clampf(h * 0.18, 18.0, 24.0)
	match off_name:
		"关羽":
			# 青龙偃月刀（左侧斜立，吞口金环 + 弯月冷银刀刃 + 红缨）
			var bx: float = w * 0.11
			draw_line(Vector2(bx, bar_top - 2.0), Vector2(bx + 4.0, h * 0.44), Color("#4c331e"), 3.2)
			draw_circle(Vector2(bx + 4.0, h * 0.43), 3.6, Color("#e0bb58"))
			draw_colored_polygon(PackedVector2Array([
				Vector2(bx + 1.0, h * 0.41),
				Vector2(bx + 7.5, h * 0.41),
				Vector2(bx + 13.0, h * 0.21),
				Vector2(bx + 3.5, h * 0.15),
			]), Color("#c8d0d6"))
			draw_polyline(PackedVector2Array([
				Vector2(bx + 7.5, h * 0.41),
				Vector2(bx + 13.0, h * 0.21),
				Vector2(bx + 3.5, h * 0.15),
			]), Color("#f8fbff"), 1.6)
			draw_line(Vector2(bx + 3.0, h * 0.45), Vector2(bx - 4.0, h * 0.56), Color("#c23226"), 2.0)
		"张飞":
			# 丈八蛇矛（右侧斜立，乌黑矛杆 + 弯曲蛇形双刃）
			var bx: float = w * 0.89
			draw_line(Vector2(bx, bar_top - 2.0), Vector2(bx - 3.0, h * 0.42), Color("#2b2623"), 3.0)
			draw_circle(Vector2(bx - 3.0, h * 0.42), 3.0, Color("#b83025"))
			var snake := PackedVector2Array([
				Vector2(bx - 3.0, h * 0.41),
				Vector2(bx + 1.5, h * 0.34),
				Vector2(bx - 6.0, h * 0.28),
				Vector2(bx + 0.5, h * 0.21),
				Vector2(bx - 4.0, h * 0.13),
			])
			draw_polyline(snake, Color("#5a6066"), 4.2)
			draw_polyline(snake, Color("#eaf0f5"), 1.6)
		"吕布":
			# 方天画戟（左侧，戟尖 + 月牙耳刃 + 朱红大缨）
			var bx: float = w * 0.11
			draw_line(Vector2(bx, bar_top - 2.0), Vector2(bx + 2.0, h * 0.12), Color("#4e3418"), 3.0)
			draw_colored_polygon(PackedVector2Array([
				Vector2(bx + 2.0, h * 0.08),
				Vector2(bx - 2.5, h * 0.23),
				Vector2(bx + 6.5, h * 0.23),
			]), Color("#e2e8ed"))
			draw_arc(Vector2(bx - 4.0, h * 0.29), 8.5, -PI * 0.45, PI * 0.45, 10, Color("#d4dce2"), 2.6)
			draw_arc(Vector2(bx + 8.0, h * 0.29), 8.5, PI * 0.55, PI * 1.45, 10, Color("#d4dce2"), 2.6)
			draw_line(Vector2(bx + 1.5, h * 0.34), Vector2(bx - 5.5, h * 0.46), Color("#d13024"), 2.6)
			draw_line(Vector2(bx + 2.0, h * 0.34), Vector2(bx + 7.5, h * 0.47), Color("#a82218"), 2.2)
		"诸葛亮":
			_draw_feather_fan(cx, w, h, head_rx)
		"赵云", "马超":
			# 龙胆亮银枪（右侧斜立，菱形枪尖 + 银光）
			var bx: float = w * 0.89
			draw_line(Vector2(bx, bar_top - 2.0), Vector2(bx - 2.0, h * 0.34), Color("#9ea6ad"), 2.8)
			draw_colored_polygon(PackedVector2Array([
				Vector2(bx - 2.0, h * 0.12),
				Vector2(bx - 6.8, h * 0.26),
				Vector2(bx - 2.0, h * 0.35),
				Vector2(bx + 2.8, h * 0.26),
			]), Color("#eef3f7"))
			draw_line(Vector2(bx - 2.0, h * 0.12), Vector2(bx - 2.0, h * 0.35), Color("#808991"), 1.0)
			var tassel_c: Color = Color("#f4f6f8") if off_name == "赵云" else Color("#4a7ab0")
			draw_line(Vector2(bx - 2.0, h * 0.35), Vector2(bx - 7.5, h * 0.46), tassel_c, 2.2)
		"周瑜":
			# 佩剑鎏金剑格
			var hx: float = w * 0.17
			var hy: float = bar_top - 14.0
			draw_line(Vector2(hx - 6.0, hy - 18.0), Vector2(hx + 6.0, hy + 8.0), Color("#3a2a1e"), 3.2)
			draw_line(Vector2(hx - 10.0, hy - 6.0), Vector2(hx + 5.0, hy - 12.0), Color("#e5c268"), 3.4)
			draw_circle(Vector2(hx - 7.0, hy - 19.0), 3.0, Color("#e5c268"))
			draw_line(Vector2(hx - 8.0, hy - 20.0), Vector2(hx - 11.0, hy - 9.0), Color("#c23226"), 1.8)
		"曹操", "刘备", "孙权":
			# 传国玉印 / 鎏金虎印（右下角）
			var seal_s: float = clampf(minf(w, h) * 0.14, 10.0, 18.0)
			var sx: float = w - seal_s - 7.0
			var sy: float = bar_top - seal_s - 5.0
			var seal_col: Color = Color("#d8e6dc") if off_name == "刘备" else (Color("#e6c465") if off_name == "曹操" else Color("#b8d9cd"))
			draw_rect(Rect2(sx, sy + seal_s * 0.35, seal_s, seal_s * 0.65), seal_col, true)
			draw_rect(Rect2(sx, sy + seal_s * 0.35, seal_s, seal_s * 0.65), Color("#6e5420"), false, 1.1)
			draw_arc(Vector2(sx + seal_s * 0.5, sy + seal_s * 0.35), seal_s * 0.28, PI, TAU, 8, seal_col.lightened(0.15), 2.0)
			draw_line(Vector2(sx + seal_s * 0.5, sy + seal_s * 0.12), Vector2(sx + seal_s * 0.85, sy + seal_s * 0.88), Color("#b83025"), 1.5)
		_:
			if has_fan:
				_draw_feather_fan(cx, w, h, head_rx)

func _draw_feather_fan(cx: float, w: float, h: float, head_rx: float) -> void:
	var fc := Vector2(cx + w * 0.25, h * 0.67)
	var fr: float = clampf(head_rx * 0.72, 10.0, 20.0)
	# 竹节扇柄
	draw_line(fc + Vector2(-fr * 0.35, fr * 0.45), fc + Vector2(-fr * 0.65, fr * 1.18), Color("#7a5c32"), 2.4)
	# 分片白羽（扇形羽片 + 淡墨羽轴）
	var angles: Array[float] = [-0.85, -0.42, 0.0, 0.42, 0.85]
	for ang in angles:
		var tip := fc + Vector2(sin(ang) * fr, -cos(ang) * fr)
		var lpt := fc + Vector2(sin(ang - 0.28) * fr * 0.62, -cos(ang - 0.28) * fr * 0.62)
		var rpt := fc + Vector2(sin(ang + 0.28) * fr * 0.62, -cos(ang + 0.28) * fr * 0.62)
		draw_colored_polygon(PackedVector2Array([fc, lpt, tip, rpt]), Color("#f9f6ee"))
		draw_polyline(PackedVector2Array([lpt, tip, rpt]), Color("#aba08b"), 0.9)
		draw_line(fc, tip, Color(0.56, 0.50, 0.42, 0.35), 0.8)
	draw_arc(fc, fr * 0.34, 0.0, TAU, 10, Color("#b89c68"), 1.0)
