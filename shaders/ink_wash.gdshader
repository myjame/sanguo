shader_type canvas_item;

uniform float grain_strength : hint_range(0.0, 0.12) = 0.032;
uniform float vignette_strength : hint_range(0.0, 0.5) = 0.18;
uniform vec4 season_tint : source_color = vec4(0.96, 0.93, 0.85, 1.0);
uniform float ink_bleed_strength : hint_range(0.0, 0.25) = 0.045;
uniform float scroll_warmth : hint_range(0.0, 0.2) = 0.04;

float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float value_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash(i);
	float b = hash(i + vec2(1.0, 0.0));
	float c = hash(i + vec2(0.0, 1.0));
	float d = hash(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
	float v = 0.0;
	float amp = 0.5;
	for (int i = 0; i < 4; i++) {
		v += amp * value_noise(p);
		p *= 2.03;
		amp *= 0.5;
	}
	return v;
}

void fragment() {
	vec2 uv = UV;
	// Fine Xuan-paper tooth & cross-laid bamboo fibers
	float n = hash(floor(uv * vec2(680.0, 400.0))) - 0.5;
	float h_fiber = value_noise(vec2(uv.x * 26.0, uv.y * 210.0)) - 0.5;
	float v_fiber = value_noise(vec2(uv.x * 190.0, uv.y * 22.0)) - 0.5;
	// Organic ink-wash clouds (青绿淡墨晕染)
	float cloud = fbm(uv * vec2(4.2, 2.8) + vec2(1.7, 3.1));
	float cloud_fine = fbm(uv * vec2(11.5, 7.6) - vec2(4.2, 1.3));
	float bleed = (cloud * 0.65 + cloud_fine * 0.35 - 0.48) * ink_bleed_strength;

	// Soft scroll vignette & aged edge warmth
	vec2 c = uv - vec2(0.5);
	float dist = length(c * vec2(1.0, 1.15));
	float vig = 1.0 - smoothstep(0.30, 0.88, dist) * vignette_strength;
	float edge_warm = smoothstep(0.28, 0.82, dist) * scroll_warmth;

	vec3 paper = season_tint.rgb * vig;
	paper += vec3(edge_warm * 0.6, edge_warm * 0.15, -edge_warm * 0.7);
	paper -= vec3(bleed * 0.9, bleed * 0.82, bleed * 0.68);
	paper += vec3(n * grain_strength + (h_fiber * 0.6 + v_fiber * 0.4) * grain_strength * 0.55);

	COLOR = vec4(clamp(paper, 0.0, 1.0), 1.0);
}
