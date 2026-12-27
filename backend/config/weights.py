"""Single source of truth for source trust, thresholds and timing. Never duplicate these values elsewhere.

RU_WEIGHTS (active, SCOPE=ru) — Russian Federation sources only.
UA_WEIGHTS — legacy Ukraine scope, kept for SCOPE=ua.
The Next.js side parses these blocks with a regex: keep the `NAME = {` ... newline `}` layout.
"""
import os

SCOPE = os.getenv("SCOPE", "ru")

# Level A — highly trusted (0.85–1.0). kpszsu is reference-only: it is cross-checked, never displayed.
# Level B — high-speed monitoring (0.65–0.8). Level C — OSINT (0.55–0.7).
RU_WEIGHTS = {
    "telegram:kpszsu": 1.0,            # reference only, see REFERENCE_ONLY_SOURCES
    "telegram:BelgorodDRONE": 0.9,
    "telegram:regionbez71": 0.85,
    "telegram:rchs_belgorod": 0.85,
    "telegram:radarrossiirf": 0.8,
    "telegram:radarrussiia": 0.8,
    "telegram:mymoscow_radar": 0.75,
    "telegram:channel_Belgorodbplaa": 0.75,
    "telegram:radar_rostov": 0.7,
    "telegram:radar_krasnodar": 0.7,
    "telegram:radar_kursk": 0.7,
    "telegram:radar_bryansk": 0.7,
    "telegram:radar_piter": 0.65,
    "telegram:radar_msk": 0.65,
    "telegram:radar_ural": 0.65,
    "telegram:radar_spb": 0.65,
    "telegram:bplarussia": 0.7,
    "telegram:vrv_radar": 0.65,
    "telegram:LPRalarm": 0.6,
    "telegram:Supernova_plus": 0.55,
    "telegram:Exilenova_plus": 0.55,
    "aggregator:bplarussia": 0.7,
    "aggregator:drone-radar": 0.7,
    "aggregator:migalka": 0.75,
}

UA_WEIGHTS = {
    "official:alerts.in.ua": 1.0, "official:ukrainealarm.com": 1.0, "telegram:kpszsu": 1.0,
    "telegram:war_monitor": 0.9, "telegram:monitor_ukr": 0.9, "telegram:vrv_radar": 0.8,
    "telegram:eRadarrua": 0.8, "telegram:vanek_nikolaev": 0.7, "telegram:aerisrimor": 0.6,
    "telegram:povitryanatrivogaaa": 0.6, "telegram:KozakChornobay": 0.5, "telegram:sectorv666": 0.5,
}

WEIGHTS = RU_WEIGHTS if SCOPE == "ru" else UA_WEIGHTS

# Sources used only for cross-checking context, never rendered on the map or feed.
REFERENCE_ONLY_SOURCES = {"telegram:kpszsu"}
LEVEL_A = {"telegram:kpszsu", "telegram:BelgorodDRONE", "telegram:regionbez71", "telegram:rchs_belgorod"}

# --- Drone trust model (spec 1.3) ---
S_SPEC = 0.10        # channel name/description mentions БПЛА / дрон / радар
S_TRACK = 0.05       # message states a direction of movement
S_MULTI = 0.05       # >= 2 messages about the same event within 10 min
S_PRIORITY = 0.05    # event is in a priority border region
S_DESTROYED = 0.10   # source reports destruction / explosion
P_CONFLICT = 0.10    # penalty: false alarms in the last 24 h not confirmed by consensus
CONSISTENCY_HIGH_BONUS = 0.05   # consistency_score >= 0.9
CONSISTENCY_UNSTABLE = 0.5      # below this the source is excluded from consensus
CONSISTENCY_UNRELIABLE = 0.3    # below this an operator alert is raised
SPECIALIZATION_WORDS = ("бпла", "дрон", "радар", "drones", "uav")
TRACK_WORDS = ("курс на", "летит в сторону", "движется на", "направлени", "в сторону", "heading")
DESTROYED_WORDS = ("сбит", "уничтожен", "ликвидирован", "поражён", "поражен", "взорван", "взорвался",
                   "детонация", "подорван", "упал", "падение", "обломки", "перехвачен", "нейтрализован",
                   "подавлен", "shot down", "destroyed", "intercepted", "crashed")

# --- Status thresholds (spec 2.3) ---
THRESHOLD_CONFIRMED = {"drone": 0.70, "missile": 0.75, "alert": 0.75, "all_clear": 0.75, "drone_destroyed": 0.65, "unknown": 0.75}
THRESHOLD_PROBABLE = 0.50
MIN_INDEPENDENT_SOURCES = 2
LEVEL_A_SOLO_WEIGHT = 0.85   # a single level-A source can confirm a drone at this effective weight

# --- Consensus windows and TTL (spec 2.4, 3.4) ---
CONSENSUS_WINDOW_DRONE_SEC = 600
CONSENSUS_WINDOW_MISSILE_SEC = 300
CONSENSUS_WINDOW_ALERT_SEC = 900
CONSENSUS_WINDOW_DESTROYED_SEC = 900
CONSENSUS_MAX_DISTANCE_KM = 50
DEDUP_WINDOW_SEC = 15
DEDUP_HAMMING_THRESHOLD = 6
TTL = {"alert": 5400, "drone": 2700, "missile": 1800, "all_clear": 600, "unknown": 900}
TTL_DESTROYED_SEC = 7200

# --- Polling intervals (spec 3.6) ---
POLL_TELEGRAM_ACTIVE_SEC = 20
POLL_TELEGRAM_IDLE_SEC = 60
POLL_TELEGRAM_PRIORITY_ACTIVE_SEC = 15
POLL_TELEGRAM_PRIORITY_IDLE_SEC = 40
POLL_JITTER = 0.20
POLL_AGG_BPLARUSSIA_SEC = 30
POLL_AGG_DRONE_RADAR_SEC = 60
POLL_AGG_MIGALKA_SEC = 60

# --- 5x consistency cross-check (spec 8.9) ---
CONSISTENCY_CHECKS = 5
CONSISTENCY_CHECK_INTERVAL_SEC = 30
CONSISTENCY_WINDOW_MIN = 10

# --- Watchdog (spec 8) ---
WATCHDOG_INTERVAL_SEC = 30
WATCHDOG_PEER_TIMEOUT_SEC = 90
SOURCE_DEGRADED_MULTIPLIER = 2
SOURCE_DOWN_MULTIPLIER = 5
LATENCY_ALERT_MS = 5000
RSS_LOG_MB = 400
RSS_RESTART_MB = 512

# --- Limits (spec 6) ---
MAX_TEXT_CHARS = 4096
MAX_WS_BYTES = 65536
MAX_EVENT_QUEUE = 1000
RATE_LIMIT_PER_SEC = 10
MIN_SUPPORTED_CLIENT_VERSION = "1.0.0"

SHADOW_MODE_CHANNELS = {c.strip() for c in os.getenv("SHADOW_MODE_CHANNELS", "").split(",") if c.strip()}
SHADOW_PROMOTE_QUALITY = 0.7
SHADOW_PROMOTE_CONSISTENCY = 0.8
ANIMATION_SPEED_FACTOR = int(os.getenv("ANIMATION_SPEED_FACTOR", "60"))
