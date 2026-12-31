extends Node

## 程序化古风音效引擎（零外链、零版权依赖，headless 模式自动静默）

var enabled: bool = true
var volume: float = 0.65
var bgm_enabled: bool = true
var bgm_volume: float = 0.28
var _players: Array[AudioStreamPlayer] = []
var _bgm_player: AudioStreamPlayer = null
var _streams: Dictionary = {}
var _is_headless: bool = false

const SAMPLE_RATE: int = 22050

func _ready() -> void:
	_is_headless = DisplayServer.get_name() == "headless"
	if _is_headless:
		return
	for i in range(6):
		var p := AudioStreamPlayer.new()
		p.bus = "Master"
		add_child(p)
		_players.append(p)
	_build_streams()
	_bgm_player = AudioStreamPlayer.new()
	_bgm_player.bus = "Master"
	_bgm_player.stream = _synth_bgm_loop()
	add_child(_bgm_player)
	update_bgm_state()

func update_bgm_state() -> void:
	if _is_headless or _bgm_player == null:
		return
	if bgm_enabled and bgm_volume > 0.01:
		_bgm_player.volume_db = linear_to_db(clampf(bgm_volume, 0.01, 1.0))
		if not _bgm_player.playing:
			_bgm_player.play()
	else:
		_bgm_player.stop()

func _synth_bgm_loop() -> AudioStreamWAV:
	# 16秒柔和五声音阶（C宫商角徵羽）古筝琶音 + 低音箫垫循环
	var dur: float = 16.0
	var n: int = int(SAMPLE_RATE * dur)
	var out := PackedFloat32Array()
	out.resize(n)
	var notes: Array[float] = [
		261.63, 293.66, 329.63, 392.00, 440.00, 392.00, 329.63, 293.66,
		261.63, 329.63, 392.00, 523.25, 440.00, 392.00, 329.63, 261.63,
		293.66, 392.00, 440.00, 523.25, 587.33, 440.00, 392.00, 329.63,
		261.63, 293.66, 329.63, 392.00, 329.63, 293.66, 261.63, 220.00,
	]
	var step_sec: float = dur / float(notes.size())
	var step_n: int = int(SAMPLE_RATE * step_sec)
	for idx in range(notes.size()):
		var freq: float = notes[idx]
		var start_i: int = idx * step_n
		var pluck_len: int = mini(int(SAMPLE_RATE * 1.4), n - start_i)
		for j in range(pluck_len):
			var t: float = float(j) / float(SAMPLE_RATE)
			var env: float = minf(1.0, t * 55.0) * exp(-t * 2.6)
			var s: float = (sin(TAU * freq * t) * 0.65 + sin(TAU * freq * 2.0 * t) * 0.22 + sin(TAU * freq * 3.0 * t) * 0.08) * env * 0.22
			var wi: int = (start_i + j) % n
			out[wi] += s
	# 柔和低音长鸣衬底
	for i in range(n):
		var t: float = float(i) / float(SAMPLE_RATE)
		var breath: float = 0.7 + 0.3 * sin(TAU * t / dur * 2.0)
		var drone: float = (sin(TAU * 130.81 * t) * 0.55 + sin(TAU * 196.00 * t) * 0.30) * 0.06 * breath
		out[i] = clampf(out[i] + drone, -0.95, 0.95)
	var wav := _make_wav(out)
	wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
	wav.loop_begin = 0
	wav.loop_end = n
	return wav

func _build_streams() -> void:
	_streams["click"] = _synth_pluck(587.33, 0.08, 0.25)       # D5 宣纸轻叩
	_streams["seal"] = _synth_drum(130.0, 0.16, 0.55)           # 朱砂落印
	_streams["turn"] = _synth_chord([261.63, 329.63, 392.0], 0.45, 0.30) # 五声换旬
	_streams["build"] = _synth_pluck(392.0, 0.18, 0.35)         # 筑城落成
	_streams["march"] = _synth_drum(105.0, 0.28, 0.55)          # 战鼓出征
	_streams["hit"] = _synth_noise_burst(0.14, 0.45)            # 兵刃交击
	_streams["crit"] = _synth_chord([220.0, 330.0, 440.0, 659.25], 0.32, 0.42) # 暴击鸣金
	_streams["fire"] = _synth_noise_burst(0.42, 0.52)           # 烈火轰鸣
	_streams["arrow"] = _synth_sweep(1400.0, 360.0, 0.12, 0.28) # 箭矢破空
	_streams["victory"] = _synth_chord([261.63, 329.63, 392.0, 523.25], 0.75, 0.40) # 凯旋
	_streams["duel"] = _synth_sweep(300.0, 920.0, 0.22, 0.42)   # 拔剑单挑

func play(sound_name: String) -> void:
	if _is_headless or not enabled or volume <= 0.01:
		return
	if not _streams.has(sound_name):
		return
	for p in _players:
		if not p.playing:
			p.stream = _streams[sound_name]
			p.volume_db = linear_to_db(clampf(volume, 0.01, 1.0))
			p.play()
			return
	_players[0].stream = _streams[sound_name]
	_players[0].volume_db = linear_to_db(clampf(volume, 0.01, 1.0))
	_players[0].play()

func _make_wav(samples: PackedFloat32Array) -> AudioStreamWAV:
	var bytes := PackedByteArray()
	bytes.resize(samples.size() * 2)
	for i in range(samples.size()):
		var v := int(clampf(samples[i], -1.0, 1.0) * 32767.0)
		bytes.encode_s16(i * 2, v)
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = SAMPLE_RATE
	wav.stereo = false
	wav.data = bytes
	return wav

func _synth_pluck(freq: float, dur: float, amp: float) -> AudioStreamWAV:
	var n := int(SAMPLE_RATE * dur)
	var out := PackedFloat32Array()
	out.resize(n)
	for i in range(n):
		var t := float(i) / float(SAMPLE_RATE)
		var env := exp(-t * (5.5 / dur))
		var s := sin(TAU * freq * t) * 0.7 + sin(TAU * freq * 2.0 * t) * 0.25
		out[i] = s * env * amp
	return _make_wav(out)

func _synth_drum(freq: float, dur: float, amp: float) -> AudioStreamWAV:
	var n := int(SAMPLE_RATE * dur)
	var out := PackedFloat32Array()
	out.resize(n)
	for i in range(n):
		var t := float(i) / float(SAMPLE_RATE)
		var f := freq * (1.0 - 0.35 * (t / dur))
		var env := exp(-t * (6.0 / dur))
		var s := sin(TAU * f * t) + (randf() * 2.0 - 1.0) * 0.12 * exp(-t * 28.0)
		out[i] = s * env * amp
	return _make_wav(out)

func _synth_chord(freqs: Array, dur: float, amp: float) -> AudioStreamWAV:
	var n := int(SAMPLE_RATE * dur)
	var out := PackedFloat32Array()
	out.resize(n)
	var inv := 1.0 / maxf(1.0, float(freqs.size()))
	for i in range(n):
		var t := float(i) / float(SAMPLE_RATE)
		var env := minf(1.0, t * 40.0) * exp(-t * (4.0 / dur))
		var s := 0.0
		for f in freqs:
			s += sin(TAU * float(f) * t)
		out[i] = s * inv * env * amp
	return _make_wav(out)

func _synth_noise_burst(dur: float, amp: float) -> AudioStreamWAV:
	var n := int(SAMPLE_RATE * dur)
	var out := PackedFloat32Array()
	out.resize(n)
	var last := 0.0
	for i in range(n):
		var t := float(i) / float(SAMPLE_RATE)
		var env := exp(-t * (5.0 / dur))
		last = lerpf(last, randf() * 2.0 - 1.0, 0.45)
		out[i] = last * env * amp
	return _make_wav(out)

func _synth_sweep(f0: float, f1: float, dur: float, amp: float) -> AudioStreamWAV:
	var n := int(SAMPLE_RATE * dur)
	var out := PackedFloat32Array()
	out.resize(n)
	var phase := 0.0
	for i in range(n):
		var t := float(i) / float(SAMPLE_RATE)
		var u := t / dur
		var f := lerpf(f0, f1, u)
		phase += TAU * f / float(SAMPLE_RATE)
		var env := sin(PI * u)
		out[i] = sin(phase) * env * amp
	return _make_wav(out)
