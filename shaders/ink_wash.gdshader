shader_type canvas_item;

uniform float grain_strength : hint_range(0.0, 0.12) = 0.032;
uniform float vignette_strength : hint_range(0.0, 0.5) = 0.18;
uniform vec4 season_tint : source_color = vec4(0.96, 0.93, 0.85, 1.0);

float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

void fragment() {
	vec2 uv = UV;
	float n = hash(floor(uv * vec2(640.0, 380.0))) - 0.5;
	float fiber = hash(vec2(floor(uv.x * 180.0), floor(uv.y * 12.0))) - 0.5;
	vec2 c = uv - vec2(0.5);
	float vig = 1.0 - smoothstep(0.32, 0.85, length(c * vec2(1.0, 1.15))) * vignette_strength;
	vec3 col = season_tint.rgb * vig + vec3(n * grain_strength + fiber * grain_strength * 0.4);
	COLOR = vec4(col, 1.0);
}
