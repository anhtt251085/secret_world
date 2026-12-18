"""Conversation tone: how the character should sound in this reply.

The tone mixes three things, so the character stays itself while meeting the user where they are:

- **The user's style**, read from how they write (or talk): casual or polite, how energetic, whether they use
  emoji, how long their messages are, and whether this message sounds down or excited. Read from the
  words themselves, never inferred as a personality judgement about the user.
- **The scene**: every room and open world has a vibe (sweet, dreamy, festive, ...) that flavours the
  words and the gestures.
- **The modality**: a spoken reply avoids emoji and symbols and keeps sentences short and natural.

The tone goes into the prompt, into the scripted model's line choice (via request metadata), into a light
post-processing pass on any model's reply, and back to the client (gesture tempo, voice rate and pitch).
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import asdict, dataclass
from typing import Any, Literal

from tla_contracts import ActionProposal, Emotion, Gesture

Register = Literal["neutral", "casual", "polite"]
Energy = Literal["low", "mid", "high"]
Feeling = Literal["neutral", "down", "excited"]
Modality = Literal["text", "voice"]

# ---- reading the user's style -------------------------------------------------------------------------

_EMOJI = re.compile(
    "[\U0001f300-\U0001faff\U00002600-\U000027bf\U0001f000-\U0001f2ff\U00002b50\U00002764]"
    r"|[:;]-?[)D(pP]|\^\^|\^_\^|＾＾|\(\s*[＾^][\s_]*[＾^]\s*\)|<3|=\)\)|:\)\)"
)
_LAUGH = re.compile(r"\b(?:a?ha(?:ha)+|he(?:he)+|hi(?:hi)+|lol|lmao|kkk+)\b|w{2,}|笑|草|=\)\)", re.I)
_STRETCH = re.compile(r"([a-zà-ỹ])\1{2,}|[〜~ー]{2,}|!{2,}|！{2,}", re.I)

POLITE = {
    "en": (
        "please",
        "could you",
        "would you",
        "may i",
        "thank you",
        "good morning",
        "good evening",
        "kindly",
    ),
    "ja": ("です", "ます", "ください", "でしょうか", "ございます", "いただけ", "お願いします"),
    "vi": (" ạ", "dạ", "vâng", "xin ", "làm ơn", "cảm ơn bạn nhiều"),
}
CASUAL = {
    "en": (
        "lol",
        "gonna",
        "wanna",
        "yo ",
        "hey",
        "heyy",
        "omg",
        "u ",
        "ur ",
        "ya ",
        "yay",
        "sup",
        "kinda",
        "haha",
    ),
    "ja": ("だよ", "じゃん", "だね", "よね", "かな", "やっほ", "ね！", "w", "笑", "めっちゃ", "だ！"),
    "vi": ("nha", "nè", "ne ", "hen", "ko ", "k ", "đc", "dc ", "hihi", "haha", "ghê", "quá à", "nhé", "hí"),
}
DOWN = {
    "en": (
        "sad",
        "tired",
        "bad day",
        "lonely",
        "upset",
        "cry",
        "crying",
        "stressed",
        "exhausted",
        "sick",
        "worried",
    ),
    "ja": (
        "悲しい",
        "かなしい",
        "疲れ",
        "つかれ",
        "つらい",
        "辛い",
        "しんどい",
        "さみしい",
        "寂しい",
        "泣",
        "不安",
    ),
    "vi": ("buồn", "mệt", "chán", "khóc", "căng thẳng", "cô đơn", "lo lắng", "ốm", "met qua", "buon qua"),
}
EXCITED = {
    "en": ("yay", "awesome", "amazing", "so happy", "can't wait", "omg", "wow", "best day", "woohoo"),
    "ja": ("やった", "すごい", "最高", "楽しみ", "うれしい", "嬉しい", "わーい", "わくわく"),
    "vi": ("tuyệt", "vui quá", "yeah", "wow", "hạnh phúc", "háo hức", "đã quá", "yay"),
}


def _fold(text: str) -> str:
    text = unicodedata.normalize("NFC", text.lower())
    stripped = "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn")
    return f" {text} {stripped.replace('đ', 'd')} "


def _hits(words: tuple[str, ...], folded: str) -> int:
    """Latin-script markers match whole words ("u" is not inside "you"); others match anywhere."""
    n = 0
    for w in words:
        k = w.strip()
        if k.isascii() and k.replace(" ", "").replace("'", "").isalpha():
            n += bool(re.search(rf"(?<![\w]){re.escape(k)}(?![\w])", folded))
        else:
            n += w in folded
    return n


@dataclass(frozen=True)
class UserStyle:
    register: Register = "neutral"
    energy: Energy = "mid"
    emoji: bool = False
    brevity: Literal["short", "normal", "long"] = "normal"
    feeling: Feeling = "neutral"


def read_user_style(current: str, earlier: list[str] | None = None, lang: str = "en") -> UserStyle:
    """Style from the current message (weighted double) and a few earlier ones by the same user."""
    lang = lang if lang in POLITE else "en"
    earlier = (earlier or [])[-4:]
    texts = [current, current, *earlier]  # the current message counts double for register

    def loudness(t: str) -> int:
        return (
            t.count("!")
            + t.count("！")
            + 2 * len(_STRETCH.findall(t))
            + 2 * len(_LAUGH.findall(t))
            + len(_EMOJI.findall(t))
            + sum(1 for w in t.split() if len(w) > 2 and w.isupper())
        )

    polite = casual = 0
    for t in texts:
        f = _fold(t)
        # Markers from every language count: people mix languages, and the reply language is fixed anyway.
        polite += sum(_hits(POLITE[k], f) for k in POLITE)
        casual += sum(_hits(CASUAL[k], f) for k in CASUAL)
    # Energy and emoji follow the current message most: people change mood within a chat.
    per = 0.7 * loudness(current) + 0.3 * (
        sum(map(loudness, earlier)) / len(earlier) if earlier else loudness(current)
    )
    emoji = len(_EMOJI.findall(current)) >= 1 or sum(1 for t in earlier if _EMOJI.search(t)) >= 2
    if polite >= 2 and polite > casual:
        register: Register = "polite"
    elif casual >= 2 and casual > polite:
        register = "casual"
    else:
        register = "neutral"
    hushed = any("..." in t or "…" in t for t in texts)
    energy: Energy = "high" if per >= 1.5 else "low" if per == 0 and (hushed or polite >= 2) else "mid"
    f_now = _fold(current)
    if any(_hits(DOWN[k], f_now) for k in DOWN):
        feeling: Feeling = "down"
        energy = "low"
    elif any(_hits(EXCITED[k], f_now) for k in EXCITED) or per >= 2.5:
        feeling = "excited"
        energy = "high"
    else:
        feeling = "neutral"
    sizes = [len(t) for t in texts]
    avg = sum(sizes) / len(sizes)
    brevity = "short" if avg < 14 else "long" if avg > 120 else "normal"
    return UserStyle(register=register, energy=energy, emoji=emoji, brevity=brevity, feeling=feeling)


# ---- scene vibes ----------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Vibe:
    id: str
    energy: int  # -1 calmer, 0, +1 livelier
    gestures: tuple[str, ...]
    emoji: str
    describe: dict[str, str]
    flavour: dict[str, str]  # a short in-world line the scripted model can add


VIBES: dict[str, Vibe] = {
    v.id: v
    for v in (
        Vibe(
            "cozy",
            0,
            ("nod", "wave", "shy"),
            "🏠",
            {
                "en": "a cosy home: soft, comforting words",
                "ja": "ほっこりしたおうち。やわらかく安心する言葉で",
                "vi": "một căn nhà ấm cúng: lời nói nhẹ nhàng, dễ chịu",
            },
            {"en": "It's so cosy in here.", "ja": "おうちっていいね。", "vi": "Ở nhà ấm áp ghê."},
        ),
        Vibe(
            "dreamy",
            -1,
            ("nod", "think", "twirl"),
            "🌙",
            {
                "en": "a quiet, dreamy night: speak softly, with gentle wonder",
                "ja": "しずかで夢のような夜。そっと、ふしぎに思う気持ちで",
                "vi": "một đêm yên tĩnh, mơ màng: nói khẽ, đầy ngạc nhiên dịu dàng",
            },
            {"en": "The night is so pretty.", "ja": "夜がきれいだね。", "vi": "Đêm nay đẹp quá."},
        ),
        Vibe(
            "sweet",
            1,
            ("cheer", "twirl", "clap"),
            "🍭",
            {
                "en": "a sugary, bubbly place: playful, sweet words",
                "ja": "あまくてふわふわな場所。あそび心のある、あまい言葉で",
                "vi": "một nơi ngọt ngào, sôi nổi: lời nói tinh nghịch, ngọt ngào",
            },
            {
                "en": "Everything here smells like candy!",
                "ja": "ここ、あまいにおいがする！",
                "vi": "Ở đây thơm mùi kẹo ghê!",
            },
        ),
        Vibe(
            "festive",
            1,
            ("cheer", "bow", "clap"),
            "🧧",
            {
                "en": "a festive celebration: warm wishes and cheer",
                "ja": "お祝いのふんいき。あたたかいお祝いの言葉で",
                "vi": "không khí lễ hội: lời chúc ấm áp, vui tươi",
            },
            {"en": "Happy New Year!", "ja": "あけましておめでとう！", "vi": "Chúc mừng năm mới!"},
        ),
        Vibe(
            "wintry",
            0,
            ("nod", "shy", "wave"),
            "❄️",
            {
                "en": "snowy and snug: warm, cuddly words",
                "ja": "雪でぬくぬく。あたたかい言葉で",
                "vi": "tuyết rơi, ấm áp: lời nói ấm áp, dễ thương",
            },
            {
                "en": "Brr, let's stay warm together.",
                "ja": "さむいね、ぬくぬくしよう。",
                "vi": "Lạnh ghê, mình cùng giữ ấm nha.",
            },
        ),
        Vibe(
            "seaside",
            0,
            ("wave", "twirl", "laugh"),
            "🌊",
            {
                "en": "a breezy sea: light, splashy, carefree words",
                "ja": "海のそよ風。かるくて、のびのびした言葉で",
                "vi": "biển lộng gió: lời nói nhẹ nhàng, vô tư",
            },
            {"en": "Can you hear the waves?", "ja": "波の音、きこえる？", "vi": "Bạn nghe tiếng sóng không?"},
        ),
        Vibe(
            "garden",
            0,
            ("nod", "bow", "wave"),
            "🌸",
            {
                "en": "a peaceful garden: calm, gentle words about nature",
                "ja": "おだやかな庭。しぜんを感じる、やさしい言葉で",
                "vi": "một khu vườn yên bình: lời nói dịu dàng về thiên nhiên",
            },
            {"en": "The flowers are lovely today.", "ja": "お花がきれいだね。", "vi": "Hoa hôm nay đẹp ghê."},
        ),
        Vibe(
            "magic",
            0,
            ("think", "twirl", "clap"),
            "✨",
            {
                "en": "a magical place: curious, with a sparkle of wonder",
                "ja": "まほうの場所。きらきらしたわくわくで",
                "vi": "một nơi kỳ diệu: tò mò và lấp lánh",
            },
            {
                "en": "I think there's magic in the air.",
                "ja": "まほうの気配がするよ。",
                "vi": "Hình như có phép thuật đâu đây.",
            },
        ),
        Vibe(
            "neon",
            1,
            ("dance", "cheer", "wave"),
            "🌃",
            {
                "en": "a bright neon city at night: upbeat and cool",
                "ja": "ネオンの夜の街。ノリよく、かっこよく",
                "vi": "thành phố neon về đêm: sôi động và ngầu",
            },
            {
                "en": "The city lights are buzzing!",
                "ja": "街のあかりがキラキラ！",
                "vi": "Đèn thành phố rực rỡ ghê!",
            },
        ),
    )
}

SCENE_VIBES: dict[str, str] = {
    "env_cozy_home": "cozy",
    "env_starlight_bedroom": "dreamy",
    "env_sakura_tearoom": "garden",
    "env_under_sea": "seaside",
    "env_candy_cafe": "sweet",
    "env_snow_cabin": "wintry",
    "env_star_station": "dreamy",
    "env_wizard_library": "magic",
    "env_tet_home": "festive",
    "env_treehouse": "garden",
    "env_sakura_hills": "garden",
    "env_candy_kingdom": "sweet",
    "env_coral_reef": "seaside",
    "env_lantern_town": "dreamy",
    "env_snow_village": "wintry",
    "env_mushroom_forest": "dreamy",
    "env_cloud_kingdom": "magic",
    "env_sunset_beach": "seaside",
    "env_neon_city": "neon",
    "env_neon_rain": "neon",
}


def vibe_for(environment_sku: str | None) -> Vibe:
    return VIBES[SCENE_VIBES.get(environment_sku or "", "cozy")]


# ---- the combined tone ------------------------------------------------------------------------------------

_LEVELS: tuple[Energy, ...] = ("low", "mid", "high")
LOUD_GESTURES = {Gesture.dance, Gesture.cheer, Gesture.twirl, Gesture.clap, Gesture.laugh}
VOICE = {"low": (0.9, 1.0), "mid": (1.0, 1.1), "high": (1.1, 1.25)}  # (rate, pitch) for speech synthesis


@dataclass(frozen=True)
class Tone:
    register: Register
    energy: Energy
    emoji: bool
    length: Literal["short", "normal"]
    feeling: Feeling
    vibe: str
    modality: Modality

    def gestures(self) -> tuple[str, ...]:
        if self.feeling == "down":
            return ("nod", "think")
        return VIBES[self.vibe].gestures

    def voice(self) -> dict[str, float]:
        rate, pitch = VOICE[self.energy]
        return {"rate": rate, "pitch": pitch}

    def metadata(self, lang: str = "en") -> dict[str, str]:
        """For the model adapter (the scripted model picks its lines from these)."""
        vibe = VIBES[self.vibe]
        meta = {f"tone.{k}": str(v).lower() for k, v in asdict(self).items()}
        meta["tone.flavour"] = vibe.flavour.get(lang, vibe.flavour["en"])
        meta["tone.emoji_char"] = vibe.emoji
        return meta

    def public(self) -> dict[str, Any]:
        return {**asdict(self), "voice": self.voice()}


def compose(style: UserStyle, vibe: Vibe, modality: Modality = "text", preset: str = "cheerful") -> Tone:
    if style.feeling == "down":
        energy: Energy = "low"  # comfort first, whatever the scene
    else:
        shift = vibe.energy + (-1 if preset == "calm" else 0)
        i = _LEVELS.index(style.energy) + (
            1 if shift > 0 and style.energy == "mid" else -1 if shift < 0 and style.energy != "low" else 0
        )
        energy = _LEVELS[max(0, min(2, i))]
    return Tone(
        register=style.register,
        energy=energy,
        emoji=style.emoji and modality == "text" and style.feeling != "down",
        length="short" if modality == "voice" or style.brevity == "short" else "normal",
        feeling=style.feeling,
        vibe=vibe.id,
        modality=modality,
    )


# ---- prompt and post-processing --------------------------------------------------------------------------

_REGISTER = {
    "en": {
        "casual": "casual and friendly, like a close friend",
        "polite": "polite and gentle",
        "neutral": "warm and natural",
    },
    "ja": {
        "casual": "くだけた、なかよしの友だちのような口調",
        "polite": "ていねいで、やさしい口調",
        "neutral": "あたたかく自然な口調",
    },
    "vi": {"casual": "thân mật, như bạn thân", "polite": "lịch sự, nhẹ nhàng", "neutral": "ấm áp, tự nhiên"},
}
_ENERGY = {
    "en": {"low": "calm and soft", "mid": "cheerful", "high": "bright and bouncy"},
    "ja": {"low": "おだやかで、そっと", "mid": "明るく", "high": "元気いっぱいに"},
    "vi": {"low": "điềm tĩnh, nhẹ nhàng", "mid": "vui vẻ", "high": "tươi tắn, sôi nổi"},
}
_FEELING = {
    "en": {
        "down": " The user sounds down: be gentle and kind, listen first, no jokes or loud excitement.",
        "excited": " The user is excited: share their joy.",
        "neutral": "",
    },
    "ja": {
        "down": " ユーザーは元気がないようです。まず話を聞き、やさしく寄りそって。"
        "冗談や大はしゃぎはしないで。",
        "excited": " ユーザーはわくわくしています。いっしょに喜んで。",
        "neutral": "",
    },
    "vi": {
        "down": " Người dùng có vẻ buồn: hãy dịu dàng, lắng nghe trước, không đùa hay quá phấn khích.",
        "excited": " Người dùng đang rất vui: hãy vui cùng họ.",
        "neutral": "",
    },
}
_TONE = {
    "en": "\nTone for this reply: {register}, {energy}.{feeling} {length}{emoji} Setting: {vibe}. "
    "Match the user's way of talking, but stay yourself and keep every rule above. "
    "When a gesture fits, prefer: {gestures}.{voice}",
    "ja": "\nこの返事のトーン: {register}で、{energy}。{feeling} {length}{emoji} 場所: {vibe}。"
    "ユーザーの話し方に合わせつつ、あなたらしさと上のルールは守ってください。"
    "ジェスチャーを使うなら: {gestures}。{voice}",
    "vi": "\nGiọng điệu cho câu trả lời này: {register}, {energy}.{feeling} {length}{emoji} "
    "Bối cảnh: {vibe}. "
    "Hãy hợp với cách nói của người dùng nhưng vẫn là chính mình và giữ mọi quy tắc trên. "
    "Nếu có cử chỉ, ưu tiên: {gestures}.{voice}",
}
_LENGTH = {
    "en": {"short": "Keep it very short (one sentence).", "normal": ""},
    "ja": {"short": "とても短く(1文)。", "normal": ""},
    "vi": {"short": "Thật ngắn gọn (một câu).", "normal": ""},
}
_EMOJI_RULE = {
    "en": (" No emoji.", " One fitting emoji is welcome."),
    "ja": (" 絵文字なし。", " ぴったりの絵文字を1つ使ってもいいです。"),
    "vi": (" Không dùng emoji.", " Có thể dùng một emoji phù hợp."),
}
_VOICE_RULE = {
    "en": " The user is talking out loud and will hear your reply spoken: plain spoken words, no symbols.",
    "ja": " ユーザーは声で話していて、返事は読み上げられます。記号を使わず、話し言葉で。",
    "vi": " Người dùng đang nói bằng giọng và sẽ nghe câu trả lời: dùng lời nói tự nhiên, không ký hiệu.",
}


def tone_instructions(tone: Tone, lang: str) -> str:
    lang = lang if lang in _TONE else "en"
    return _TONE[lang].format(
        register=_REGISTER[lang][tone.register],
        energy=_ENERGY[lang][tone.energy],
        feeling=_FEELING[lang][tone.feeling],
        length=_LENGTH[lang][tone.length],
        emoji=_EMOJI_RULE[lang][int(tone.emoji)],
        vibe=VIBES[tone.vibe].describe[lang],
        gestures=", ".join(tone.gestures()),
        voice=_VOICE_RULE[lang] if tone.modality == "voice" else "",
    )


_ANY_EMOJI = re.compile(
    "[\U0001f300-\U0001faff\U00002600-\U000027bf\U0001f000-\U0001f2ff\U00002b50\U00002764\ufe0f\u200d]"
)


def shape(proposal: ActionProposal, tone: Tone, seed: str = "") -> ActionProposal:
    """Light, model-independent touches so the reply fits the tone (the model does the real work)."""
    speech = proposal.speech
    if not tone.emoji:
        speech = re.sub(r"\s{2,}", " ", _ANY_EMOJI.sub("", speech)).strip() or proposal.speech
    gesture, emotion = proposal.gesture, proposal.emotion
    acting = proposal.action is not None
    if tone.feeling == "down":
        if gesture in LOUD_GESTURES and not acting:
            gesture = Gesture.nod
        if emotion in (Emotion.joy, Emotion.surprise):
            emotion = Emotion.calm
    elif gesture == Gesture.none and not acting and tone.energy == "high":
        palette = tone.gestures()
        gesture = Gesture(palette[sum(map(ord, seed)) % len(palette)])
    return proposal.model_copy(update={"speech": speech, "gesture": gesture, "emotion": emotion})
