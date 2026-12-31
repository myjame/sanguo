class_name OfficerPortrait
extends Control

## 古典水墨半身武将肖像画布（名将定制头冠/袍甲/髯饰/羽扇，其余武将按五维与 portrait_seed 确定性生成）

var _officer: Dictionary = {}
var _faction_color: Color = Color("#5a8da8")
var _skill_name: String = ""

const FEMALE_NAMES: Array[String] = ["貂蝉", "大乔", "小乔", "孙尚香", "黄月英", "祝融", "张春华", "张星彩", "蔡夫人", "甘夫人", "糜夫人", "吴国太", "何太后"]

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
	var font := InkTheme.get_font()

	# 1. 背景：宣纸底色 + 鎏金双框
	draw_rect(Rect2(Vector2.ZERO, size), Color("#e7dcc4"), true)
	draw_rect(Rect2(Vector2(0, 0), size), Color(_faction_color.r, _faction_color.g, _faction_color.b, 0.22), true)
	# 远山祥云底纹
	draw_circle(Vector2(w * 0.78, h * 0.22), minf(w, h) * 0.22, Color(0.62, 0.20, 0.16, 0.14))
	draw_colored_polygon(PackedVector2Array([
		Vector2(0, h * 0.76), Vector2(w * 0.26, h * 0.56), Vector2(w * 0.55, h * 0.70),
		Vector2(w * 0.84, h * 0.52), Vector2(w, h * 0.68), Vector2(w, h), Vector2(0, h)
	]), Color(0.18, 0.16, 0.14, 0.12))

	if _officer.is_empty():
		draw_rect(Rect2(Vector2.ZERO, size), InkTheme.BRASS_BORDER, false, 2.0)
		var empty_txt := "无将"
		var ew := font.get_string_size(empty_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x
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
	var skin := Color("#ecd2b2")
	var robe_col := _faction_color.darkened(0.28)
	var accent_col := InkTheme.BRASS_LIGHT
	var hat_style := arch
	var beard_style: int = 0 if is_female else (hv % 4) # 0无 1短髯 2长须 3虬髯
	var has_plumes := false
	var has_fan := false
	var has_fur := false

	match off_name:
		"关羽":
			skin = Color("#d88d73")
			robe_col = Color("#2e6644")
			accent_col = Color("#d9b452")
			hat_style = "warrior_cap"
			beard_style = 2
		"张飞":
			skin = Color("#d8b698")
			robe_col = Color("#2d2a28")
			accent_col = Color("#c84332")
			hat_style = "warrior"
			beard_style = 3
		"诸葛亮":
			robe_col = Color("#eae3d2")
			accent_col = Color("#3c6e63")
			hat_style = "strategist"
			beard_style = 1
			has_fan = true
		"吕布":
			robe_col = Color("#8f241f")
			accent_col = Color("#f0c954")
			hat_style = "lubu"
			beard_style = 0
			has_plumes = true
		"曹操":
			robe_col = Color("#283d54")
			accent_col = Color("#e2be65")
			hat_style = "ruler"
			beard_style = 1
		"刘备":
			robe_col = Color("#355c3c")
			accent_col = Color("#e2be65")
			hat_style = "ruler"
			beard_style = 1
		"孙权":
			robe_col = Color("#245954")
			accent_col = Color("#d9b452")
			hat_style = "ruler"
			beard_style = 1
		"周瑜":
			robe_col = Color("#dcd6c7")
			accent_col = Color("#9e3328")
			hat_style = "handsome_gen"
			beard_style = 0
		"司马懿":
			robe_col = Color("#2b2630")
			accent_col = Color("#b8944f")
			hat_style = "strategist"
			beard_style = 1
		"张角":
			robe_col = Color("#c9ad40")
			accent_col = Color("#7a3022")
			hat_style = "taoist"
			beard_style = 2
		"董卓":
			robe_col = Color("#543124")
			accent_col = Color("#c88a42")
			hat_style = "warrior"
			beard_style = 3
			has_fur = true
		"孟获", "兀突骨":
			skin = Color("#c99d77")
			robe_col = Color("#6e4c2e")
			accent_col = Color("#d4b464")
			hat_style = "nanman"
			beard_style = 3
			has_fur = true
		"赵云", "马超", "孙策":
			robe_col = _faction_color.lerp(Color("#dfd8c6"), 0.45)
			accent_col = Color("#e5c878")
			hat_style = "handsome_gen"
			beard_style = 0
		"貂蝉", "大乔", "小乔", "孙尚香", "黄月英", "祝融":
			robe_col = _faction_color.lerp(Color("#b24339"), 0.42)
			accent_col = Color("#f2d06b")
			hat_style = "female"
			beard_style = 0

	var cx: float = w * 0.5
	var head_y: float = h * 0.36
	var head_rx: float = minf(w, h) * 0.165
	var head_ry: float = head_rx * 1.18

	# 2. 吕布双翎 / 背后旗饰
	if has_plumes:
		draw_polyline(PackedVector2Array([Vector2(cx - head_rx * 0.3, head_y - head_ry * 1.05), Vector2(cx - w * 0.28, h * 0.06), Vector2(cx - w * 0.42, h * 0.16)]), Color("#b83025"), 3.0)
		draw_polyline(PackedVector2Array([Vector2(cx + head_rx * 0.3, head_y - head_ry * 1.05), Vector2(cx + w * 0.28, h * 0.06), Vector2(cx + w * 0.42, h * 0.16)]), Color("#b83025"), 3.0)

	# 3. 躯干/甲胄/儒袍
	var body_poly := PackedVector2Array([
		Vector2(cx - w * 0.40, h * 0.86),
		Vector2(cx - w * 0.34, h * 0.60),
		Vector2(cx - head_rx * 0.9, h * 0.50),
		Vector2(cx + head_rx * 0.9, h * 0.50),
		Vector2(cx + w * 0.34, h * 0.60),
		Vector2(cx + w * 0.40, h * 0.86),
	])
	draw_colored_polygon(body_poly, robe_col)
	draw_polyline(body_poly, Color("#1f1a15"), 1.6)
	# 交领与金纹
	draw_line(Vector2(cx - head_rx * 0.55, h * 0.51), Vector2(cx + w * 0.05, h * 0.72), accent_col, 2.5)
	draw_line(Vector2(cx + head_rx * 0.55, h * 0.51), Vector2(cx - w * 0.05, h * 0.72), accent_col, 2.5)
	if has_fur:
		draw_rect(Rect2(cx - w * 0.36, h * 0.54, w * 0.72, h * 0.08), Color("#9e8768"), true)
	if arch == "warrior" or hat_style in ["lubu", "handsome_gen", "warrior_cap"]:
		# 兽面肩吞轮廓
		draw_circle(Vector2(cx - w * 0.28, h * 0.62), head_rx * 0.58, accent_col.darkened(0.18))
		draw_circle(Vector2(cx + w * 0.28, h * 0.62), head_rx * 0.58, accent_col.darkened(0.18))

	# 4. 颈部与头部面庞
	draw_rect(Rect2(cx - head_rx * 0.36, head_y + head_ry * 0.6, head_rx * 0.72, h * 0.14), skin.darkened(0.08))
	draw_set_transform(Vector2(cx, head_y), 0.0, Vector2(1.0, head_ry / maxf(1.0, head_rx)))
	draw_circle(Vector2.ZERO, head_rx, skin)
	draw_arc(Vector2.ZERO, head_rx, 0.0, TAU, 24, Color("#3a2b20"), 1.4)
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

	# 5. 五官（古典水墨简笔眉目）
	var eye_y := head_y - head_ry * 0.04
	var eye_dx := head_rx * 0.40
	var brow_col := Color("#231c17")
	draw_line(Vector2(cx - eye_dx - 5, eye_y - 6), Vector2(cx - eye_dx + 5, eye_y - (8 if arch == "warrior" else 6)), brow_col, 2.0)
	draw_line(Vector2(cx + eye_dx - 5, eye_y - (8 if arch == "warrior" else 6)), Vector2(cx + eye_dx + 5, eye_y - 6), brow_col, 2.0)
	draw_circle(Vector2(cx - eye_dx, eye_y), 1.9, brow_col)
	draw_circle(Vector2(cx + eye_dx, eye_y), 1.9, brow_col)
	# 鼻梁与唇
	draw_line(Vector2(cx, eye_y + 2), Vector2(cx - 1.5, head_y + head_ry * 0.32), Color(0.35, 0.25, 0.18, 0.65), 1.2)
	var lip_col := Color("#b0473f") if is_female else Color("#6e4338")
	draw_line(Vector2(cx - 5, head_y + head_ry * 0.50), Vector2(cx + 5, head_y + head_ry * 0.50), lip_col, 1.8)

	# 6. 胡须
	var hair_col := Color("#2a231e") if off_name != "孙权" else Color("#5c3a2c")
	if beard_style == 1:
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 0.28, head_y + head_ry * 0.72),
			Vector2(cx + head_rx * 0.28, head_y + head_ry * 0.72),
			Vector2(cx, head_y + head_ry * 1.15),
		]), hair_col)
	elif beard_style == 2:
		# 关羽美髯长须
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 0.45, head_y + head_ry * 0.68),
			Vector2(cx + head_rx * 0.45, head_y + head_ry * 0.68),
			Vector2(cx + head_rx * 0.22, head_y + head_ry * 2.25),
			Vector2(cx, head_y + head_ry * 2.45),
			Vector2(cx - head_rx * 0.22, head_y + head_ry * 2.25),
		]), hair_col)
	elif beard_style == 3:
		# 张飞/董卓虬髯满腮
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 0.85, head_y + head_ry * 0.25),
			Vector2(cx - head_rx * 0.45, head_y + head_ry * 0.62),
			Vector2(cx + head_rx * 0.45, head_y + head_ry * 0.62),
			Vector2(cx + head_rx * 0.85, head_y + head_ry * 0.25),
			Vector2(cx + head_rx * 0.70, head_y + head_ry * 1.25),
			Vector2(cx, head_y + head_ry * 1.55),
			Vector2(cx - head_rx * 0.70, head_y + head_ry * 1.25),
		]), hair_col)

	# 7. 头冠 / 发髻
	var top_y := head_y - head_ry * 0.55
	if is_female or hat_style == "female":
		draw_circle(Vector2(cx, top_y - 3), head_rx * 0.72, Color("#241e1b"))
		draw_circle(Vector2(cx - head_rx * 0.68, head_y - head_ry * 0.3), head_rx * 0.35, Color("#241e1b"))
		draw_circle(Vector2(cx + head_rx * 0.68, head_y - head_ry * 0.3), head_rx * 0.35, Color("#241e1b"))
		# 金步摇凤钗
		draw_line(Vector2(cx - head_rx * 0.9, top_y - 8), Vector2(cx + head_rx * 0.9, top_y - 8), Color("#f2d06b"), 2.0)
		draw_circle(Vector2(cx, top_y - 10), 4.0, Color("#d44534"))
	elif hat_style == "strategist":
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 1.05, top_y + 4),
			Vector2(cx - head_rx * 0.75, top_y - head_ry * 0.92),
			Vector2(cx + head_rx * 0.75, top_y - head_ry * 0.92),
			Vector2(cx + head_rx * 1.05, top_y + 4),
		]), Color("#30383a"))
		draw_line(Vector2(cx - head_rx * 0.78, top_y - 2), Vector2(cx + head_rx * 0.78, top_y - 2), Color("#e5dfd2"), 2.0)
	elif hat_style == "ruler":
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 1.02, top_y + 3),
			Vector2(cx - head_rx * 0.80, top_y - head_ry * 0.82),
			Vector2(cx + head_rx * 0.80, top_y - head_ry * 0.82),
			Vector2(cx + head_rx * 1.02, top_y + 3),
		]), Color("#2b231e"))
		draw_rect(Rect2(cx - head_rx * 1.15, top_y - head_ry * 0.90, head_rx * 2.30, 5.0), Color("#e5c878"), true)
	elif hat_style == "taoist":
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 1.05, top_y + 3),
			Vector2(cx, top_y - head_ry * 1.05),
			Vector2(cx + head_rx * 1.05, top_y + 3),
		]), Color("#d4b946"))
	elif hat_style == "warrior_cap":
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 1.05, top_y + 3),
			Vector2(cx - head_rx * 0.82, top_y - head_ry * 0.65),
			Vector2(cx + head_rx * 0.82, top_y - head_ry * 0.65),
			Vector2(cx + head_rx * 1.05, top_y + 3),
		]), Color("#2e6644"))
		draw_rect(Rect2(cx - head_rx * 0.88, top_y - 2, head_rx * 1.76, 4.0), Color("#e5c878"), true)
	elif hat_style == "nanman":
		draw_line(Vector2(cx - head_rx, top_y + 2), Vector2(cx + head_rx, top_y + 2), Color("#e2c792"), 4.0)
		draw_colored_polygon(PackedVector2Array([Vector2(cx - head_rx * 0.9, top_y), Vector2(cx - head_rx * 1.25, top_y - 12), Vector2(cx - head_rx * 0.55, top_y - 2)]), Color("#f2e8d0"))
		draw_colored_polygon(PackedVector2Array([Vector2(cx + head_rx * 0.9, top_y), Vector2(cx + head_rx * 1.25, top_y - 12), Vector2(cx + head_rx * 0.55, top_y - 2)]), Color("#f2e8d0"))
	elif hat_style == "lubu" or hat_style == "handsome_gen":
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 0.85, top_y + 4),
			Vector2(cx - head_rx * 0.45, top_y - head_ry * 0.95),
			Vector2(cx + head_rx * 0.45, top_y - head_ry * 0.95),
			Vector2(cx + head_rx * 0.85, top_y + 4),
		]), accent_col)
	else:
		# 兜鍪 / 进贤冠
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - head_rx * 1.02, top_y + 5),
			Vector2(cx - head_rx * 0.65, top_y - head_ry * 0.68),
			Vector2(cx, top_y - head_ry * 0.92),
			Vector2(cx + head_rx * 0.65, top_y - head_ry * 0.68),
			Vector2(cx + head_rx * 1.02, top_y + 5),
		]), Color("#47413a") if arch == "warrior" else Color("#2f2a26"))
		draw_circle(Vector2(cx, top_y - head_ry * 0.92), 3.0, Color("#c84332"))

	# 诸葛亮白羽扇
	if has_fan:
		draw_circle(Vector2(cx + w * 0.24, h * 0.69), head_rx * 0.65, Color("#f7f4ec"))
		draw_arc(Vector2(cx + w * 0.24, h * 0.69), head_rx * 0.65, 0.0, TAU, 16, Color("#968b76"), 1.0)

	# 8. 右上角势力徽印 & 底部暗墨姓名条
	if _skill_name != "" and w >= 86.0:
		var sk_sz := 10
		var sk_w := font.get_string_size(_skill_name, HORIZONTAL_ALIGNMENT_LEFT, -1, sk_sz).x + 8.0
		draw_rect(Rect2(Vector2(w - sk_w - 4, 4), Vector2(sk_w, 17)), InkTheme.CINNABAR, true)
		draw_rect(Rect2(Vector2(w - sk_w - 4, 4), Vector2(sk_w, 17)), InkTheme.BRASS_LIGHT, false, 1.0)
		draw_string(font, Vector2(w - sk_w, 16), _skill_name, HORIZONTAL_ALIGNMENT_LEFT, -1, sk_sz, InkTheme.IVORY_TEXT)

	var bar_h: float = clampf(h * 0.18, 18.0, 24.0)
	draw_rect(Rect2(Vector2(0, h - bar_h), Vector2(w, bar_h)), Color(0.08, 0.07, 0.06, 0.88), true)
	draw_line(Vector2(0, h - bar_h), Vector2(w, h - bar_h), InkTheme.BRASS_BORDER, 1.2)
	var name_sz: int = clampi(int(bar_h * 0.64), 11, 14)
	var nw := font.get_string_size(off_name, HORIZONTAL_ALIGNMENT_LEFT, -1, name_sz).x
	draw_string(font, Vector2((w - nw) * 0.5, h - bar_h * 0.25), off_name, HORIZONTAL_ALIGNMENT_LEFT, -1, name_sz, InkTheme.BRASS_LIGHT)

	# 外鎏金边框
	draw_rect(Rect2(Vector2.ZERO, size), InkTheme.BRASS_BORDER, false, 2.0)
