from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any

import httpx

from .database import Database
from .models import NdmaColor, RiskAssessment, SensorHealthReport

SEVERITY_RANK = {"Info": 0, "Moderate": 1, "High": 2, "Critical": 3}

NDMA_LEVELS: dict[str, tuple[NdmaColor, str]] = {
    "Low": ("Green", "Green: Watch"),
    "Info": ("Green", "Green: Watch"),
    "Moderate": ("Yellow", "Yellow: Be Aware"),
    "High": ("Orange", "Orange: Be Prepared"),
    "Critical": ("Red", "Red: Take Action - Evacuate"),
}

RECIPIENT_ROUTING: dict[str, list[str]] = {
    "SENSOR_FAULT": [
        "SDMA Control Room",
        "District Administration",
    ],
    "Moderate": [
        "District Administration",
        "Local Emergency Response Teams",
    ],
    "High": [
        "SDMA Control Room",
        "District Administration",
        "Local Emergency Response Teams",
    ],
    "Critical": [
        "SDMA Control Room",
        "District Administration",
        "Local Emergency Response Teams",
    ],
}

MULTILINGUAL_SAFETY_ACTIONS: dict[str, dict[str, dict[str, Any]]] = {
    "en": {
        "Low": {
            "ndma_level": "Green: Watch",
            "label": "Low Risk — Routine Monitoring (Green: Watch)",
            "actions": [
                "Normal slope conditions. Continue automated monitoring.",
                "Keep hill drainage channels clear of debris during monsoon.",
            ],
        },
        "Moderate": {
            "ndma_level": "Yellow: Be Aware",
            "label": "Moderate Risk — Stay Alert (Yellow: Be Aware)",
            "actions": [
                "Monitor local weather bulletins and watch for muddy runoff or new ground cracks.",
                "Avoid parking or camping directly below steep road-cut embankments.",
                "Alert Village Council / Aapda Mitra volunteers to remain on standby.",
            ],
        },
        "High": {
            "ndma_level": "Orange: Be Prepared",
            "label": "High Risk — Prepare to Evacuate (Orange: Be Prepared)",
            "actions": [
                "Prepare emergency kit (documents, medicines, torch, drinking water).",
                "Avoid non-essential travel along the affected highway corridor.",
                "Move vulnerable family members (elderly, children) to safer ground.",
                "Notify SDMA / DDMA control room and local highway maintenance team.",
            ],
        },
        "Critical": {
            "ndma_level": "Red: Take Action - Evacuate",
            "label": "CRITICAL RISK — Evacuate Immediately (Red: Take Action - Evacuate)",
            "actions": [
                "EVACUATE steep-slope residences immediately to designated relief shelters.",
                "HALT traffic along the affected hill road corridor immediately.",
                "Stay clear of valley floors, retaining walls, and swollen nallahs.",
                "Do NOT return until SDMA / DDMA & geotechnical authorities declare the slope safe.",
            ],
        },
    },
    "hi": {
        "Low": {
            "ndma_level": "Green: Watch",
            "label": "कम जोखिम — सामान्य निगरानी (Green: Watch)",
            "actions": [
                "ढलान की स्थिति सामान्य है। स्वचालित निगरानी जारी है।",
                "मानसून के दौरान पहाड़ी नालियों को साफ रखें।",
            ],
        },
        "Moderate": {
            "ndma_level": "Yellow: Be Aware",
            "label": "मध्यम जोखिम — सतर्क रहें (Yellow: Be Aware)",
            "actions": [
                "मौसम बुलेटिन पर ध्यान दें और जमीन में दरारों या गंदे पानी के बहाव पर नजर रखें।",
                "खड़ी ढलान के ठीक नीचे वाहन खड़ा न करें।",
                "ग्राम परिषद / आपदा मित्र स्वयंसेवकों को सतर्क करें।",
            ],
        },
        "High": {
            "ndma_level": "Orange: Be Prepared",
            "label": "उच्च जोखिम — निकासी के लिए तैयार रहें (Orange: Be Prepared)",
            "actions": [
                "आपातकालीन किट (दस्तावेज, दवाइयाँ, टॉर्च, पानी) तैयार रखें।",
                "प्रभावित पहाड़ी मार्ग पर अनावश्यक यात्रा से बचें।",
                "बुजुर्गों और बच्चों को सुरक्षित स्थान पर ले जाएँ।",
            ],
        },
        "Critical": {
            "ndma_level": "Red: Take Action - Evacuate",
            "label": "गंभीर जोखिम — तुरंत सुरक्षित स्थान पर जाएँ (Red: Take Action)",
            "actions": [
                "ढलान के पास के घरों को तुरंत खाली करें और राहत शिविर में जाएँ।",
                "प्रभावित पहाड़ी सड़क पर यातायात तुरंत रोकें।",
                "प्रशासन की अनुमति के बिना वापस न लौटें।",
            ],
        },
    },
    "as": {
        "Low": {
            "ndma_level": "Green: Watch",
            "label": "কম বিপদ — সাধাৰণ নিৰীক্ষণ (Green: Watch)",
            "actions": [
                "পাহাৰৰ অৱস্থা স্বাভাৱিক। স্বয়ংক্ৰিয় নিৰীক্ষণ চলি আছে।",
                "বাৰিষাৰ সময়ত নলা-নৰ্দমা পৰিষ্কাৰকৈ ৰাখক।",
            ],
        },
        "Moderate": {
            "ndma_level": "Yellow: Be Aware",
            "label": "মধ্যমীয়া বিপদ — সাৱধান হওক (Yellow: Be Aware)",
            "actions": [
                "বতৰৰ খবৰ লৈ থাকক আৰু মাটিত ফাঁট মেলা বা বোকা পানী ওলোৱা লক্ষ্য কৰক।",
                "থিয় পাহাৰৰ তলত গাড়ী ৰখোৱাৰ পৰা বিৰত থাকক।",
            ],
        },
        "High": {
            "ndma_level": "Orange: Be Prepared",
            "label": "অধিক বিপদ — নিৰাপদ স্থানলৈ যাবলৈ সাজু হওক (Orange: Be Prepared)",
            "actions": [
                "জৰুৰীকালীন সামগ্ৰী (নথি-পত্ৰ, ঔষধ, টৰ্চ, খোৱাপানী) সাজু ৰাখক।",
                "প্ৰভাৱিত পথছোৱাত অলাগতিয়াল যাত্ৰা পৰিহাৰ কৰক।",
                "জিলা দুৰ্যোগ ব্যৱস্থাপনা কৰ্তৃপক্ষক (DDMA) অৱগত কৰক।",
            ],
        },
        "Critical": {
            "ndma_level": "Red: Take Action - Evacuate",
            "label": "অতি বিপজ্জনক — লগে লগে খালী কৰক (Red: Take Action)",
            "actions": [
                "পাহাৰৰ ঢালৰ ঘৰসমূহ লগে লগে খালী কৰি নিৰাপদ আশ্ৰয় শিবিৰলৈ যাওক।",
                "প্ৰভাৱিত পাহাৰীয়া পথত যান-বাহন চলাচল লগে লগে বন্ধ কৰক।",
                "প্ৰশাসনৰ নিৰ্দেশ নোপোৱালৈকে উভতি নাহিব।",
            ],
        },
    },
    "mizo": {
        "Low": {
            "ndma_level": "Green: Watch",
            "label": "Hlauhawm Lo — Enkawl Pangngai (Green: Watch)",
            "actions": [
                "Lei dinhmun a tha rih e. Enkawlna a kal zel e.",
                "Fur laiin tuihawk luankawr tihfai reng tur a ni.",
            ],
        },
        "Moderate": {
            "ndma_level": "Yellow: Be Aware",
            "label": "Hlauhawm Theihna — Fimkhur Rawh (Yellow: Be Aware)",
            "actions": [
                "Khawchin chanchin ngaihven la, lei khi leh tui nut a awm em en reng rawh.",
                "Kham awih hnuai bulah motor dah loh tur.",
            ],
        },
        "High": {
            "ndma_level": "Orange: Be Prepared",
            "label": "Hlauhawm Sang — Insawn Thei Turin Inring Rawh (Orange: Be Prepared)",
            "actions": [
                "Thil pawimawh (leikhawh, damdawi, torch, in tur tui) peih sa rawh.",
                "Kawngpui hlauhawm lai zawh loh hram tur.",
                "DDMA leh YMA / Village Council hriattir nghal rawh.",
            ],
        },
        "Critical": {
            "ndma_level": "Red: Take Action - Evacuate",
            "label": "HLAUHAWM LUTUK — Insawn Nghal Rawh (Red: Take Action)",
            "actions": [
                "Kham bul in atangin hmun himah insawn chhuak NGHAL rawh.",
                "Lirthei kal tlang tihtawp nghal tur a ni.",
                "Thuneituten a him tih an puan hma chu let loh tur.",
            ],
        },
    },
    "khasi": {
        "Low": {
            "ndma_level": "Green: Watch",
            "label": "Duna ka Jingma — Ka Jingpeit Manla ka Sngi (Green: Watch)",
            "actions": [
                "Ka khyndew ka long kaba shngain. Ka jingpeit ka dang iaid shakhmat.",
                "Pynkhuid ia ki nur um ha ka por slap.",
            ],
        },
        "Moderate": {
            "ndma_level": "Yellow: Be Aware",
            "label": "Jingma ba Pynbit — Long ba Husiar (Yellow: Be Aware)",
            "actions": [
                "Peit ia ki khubor suinbneng bad ki dak ba pait ka khyndew.",
                "Wat pynieng kali hapoh ki riat ba jrong.",
            ],
        },
        "High": {
            "ndma_level": "Orange: Be Prepared",
            "label": "Jingma ba Jur — Pynkhreh ban Phet Shngain (Orange: Be Prepared)",
            "actions": [
                "Pynkhreh ia ki tiar kyrkieh (kot, dawai, lait, um dih).",
                "Kieng na ka jingiaid lynti ha ki surok riat ba don jingma.",
                "Pyntip sha ka DDMA bad ki nongialam shnong.",
            ],
        },
        "Critical": {
            "ndma_level": "Red: Take Action - Evacuate",
            "label": "JINGMA BA SHYRKHEI — Phet Noh Mar Mar (Red: Take Action)",
            "actions": [
                "Phet noh mar mar na ki iing ba hajan riat sha ki jaka rieh ba shngain.",
                "Pynkhang noh ia ki kali ha kane ka surok riat.",
                "Wat wan phai tad ynda ki bor synshar ki pynbna ba la shngain.",
            ],
        },
    },
}


def _format_location_label(node: dict[str, Any]) -> str:
    """Returns a concise, non-redundant corridor location string without repeated highway/place tokens."""
    name = str(node.get("name", "")).strip()
    corridor = str(node.get("corridor", "")).strip()
    if not corridor:
        return name
    name_words = set(name.lower().replace("—", " ").replace("/", " ").split())
    extra_parts: list[str] = []
    for part in corridor.split("/"):
        cleaned = part.strip()
        if not cleaned:
            continue
        part_words = set(cleaned.lower().replace("—", " ").split())
        if part_words and part_words.issubset(name_words):
            continue
        extra_parts.append(cleaned)
    if not extra_parts:
        return name
    return f"{name} ({' / '.join(extra_parts)})"


def format_compact_sms(
    node: dict[str, Any],
    ndma_color: str,
    severity: str,
    risk: RiskAssessment | None = None,
    fault_sensors: list[str] | None = None,
) -> str:
    """Formats a low-connectivity GSM SMS alert strictly within 160 characters."""
    short_loc = node["name"].split(" — ")[0][:18]
    if fault_sensors:
        raw = (
            f"[TERRAGUARD MAINT] {node['node_id']} {short_loc}: Sensor fault "
            f"({','.join(fault_sensors)[:28]}). Auto-alert paused. Inspect node."
        )
        return raw[:160]

    action_short = {
        "Moderate": "BE AWARE. Monitor runoff.",
        "High": "BE PREPARED. Restrict hwy.",
        "Critical": "EVACUATE NOW. Halt traffic.",
    }.get(severity, "WATCH.")

    score = risk.risk_score if risk else 0.0
    prob = risk.short_term_probability.probability_pct if risk else 0.0
    susc = risk.long_term_susceptibility.classification if risk else "High"

    raw = (
        f"[TG-{ndma_color.upper()}] {node['node_id']} {short_loc}: {severity.upper()} "
        f"{score:.0f}/100 (Susc:{susc}, Prob:{prob:.0f}%). {action_short} SDMA/DDMA"
    )
    return raw[:160]


class AlertDispatcher:
    def __init__(self, db: Database, cooldown_seconds: int = 90) -> None:
        self.db = db
        self.cooldown_seconds = cooldown_seconds
        self.telegram_token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
        self.telegram_chat_id = os.getenv("TELEGRAM_CHAT_ID", "").strip()

    def process_telemetry_alerts(
        self,
        node: dict[str, Any],
        health: SensorHealthReport,
        risk: RiskAssessment,
    ) -> dict[str, Any] | None:
        node_id = node["node_id"]
        node_name = node["name"]

        # 1. Sensor Fault Alert (suppresses landslide evacuation alert)
        if not health.is_healthy:
            if not self._within_cooldown(node_id, "SENSOR_FAULT", "Moderate"):
                ndma_color, ndma_advisory = NDMA_LEVELS["Moderate"]
                recipients = list(RECIPIENT_ROUTING["SENSOR_FAULT"])
                sms_preview = format_compact_sms(
                    node=node,
                    ndma_color=ndma_color,
                    severity="Moderate",
                    fault_sensors=health.faulty_sensors,
                )
                location_label = _format_location_label(node)
                primary_trigger = (
                    f"Sensor fault ({', '.join(health.faulty_sensors)}) — automated alerting paused"
                )
                msg = f"{primary_trigger} · {location_label} ({node_id})."
                return self.db.insert_alert(
                    node_id=node_id,
                    alert_type="SENSOR_FAULT",
                    severity="Moderate",
                    title=f"Sensor Fault — {node_name}",
                    message=msg,
                    reason_codes=health.warnings,
                    telegram_dispatched=False,
                    ndma_color=ndma_color,
                    ndma_advisory=ndma_advisory,
                    recipients=recipients,
                    sms_preview=sms_preview,
                    sms_status="MAINT-DISPATCH (SIM-GSM)",
                    cooldown_seconds=self.cooldown_seconds,
                )
            return None

        # 2. Landslide Risk Alerts for Moderate / High / Critical
        if risk.risk_level in ("Moderate", "High", "Critical"):
            severity = risk.risk_level
            if not self._within_cooldown(node_id, "LANDSLIDE_RISK", severity):
                ndma_color, ndma_advisory = NDMA_LEVELS[severity]
                recipients = list(RECIPIENT_ROUTING[severity])
                sms_preview = format_compact_sms(
                    node=node,
                    ndma_color=ndma_color,
                    severity=severity,
                    risk=risk,
                )
                location_label = _format_location_label(node)
                primary_trigger = (
                    risk.reason_codes[0] if risk.reason_codes else "Hydro-mechanical threshold exceeded."
                )
                title = f"[{ndma_advisory}] {severity.upper()} Landslide Risk — {node_name}"
                message = (
                    f"{risk.risk_score:.0f}/100 · {primary_trigger} "
                    f"({location_label} | Susc {risk.long_term_susceptibility.score:.1f} · "
                    f"Prob {risk.short_term_probability.probability_pct:.1f}%)"
                )
                dispatched = self._send_telegram_if_configured(title, message, severity)
                return self.db.insert_alert(
                    node_id=node_id,
                    alert_type="LANDSLIDE_RISK",
                    severity=severity,
                    title=title,
                    message=message,
                    reason_codes=risk.reason_codes,
                    telegram_dispatched=dispatched,
                    ndma_color=ndma_color,
                    ndma_advisory=ndma_advisory,
                    recipients=recipients,
                    sms_preview=sms_preview,
                    sms_status="DISPATCHED (SIM-GSM)",
                    cooldown_seconds=self.cooldown_seconds,
                )
        return None

    def _within_cooldown(self, node_id: str, alert_type: str, new_severity: str) -> bool:
        latest = self.db.get_latest_alert_for_node(node_id, alert_type)
        if not latest:
            return False

        # Always allow immediate escalation to a higher severity tier
        if SEVERITY_RANK.get(new_severity, 0) > SEVERITY_RANK.get(latest["severity"], 0):
            return False

        try:
            prev_dt = datetime.fromisoformat(latest["created_at"])
            if prev_dt.tzinfo is None:
                prev_dt = prev_dt.replace(tzinfo=timezone.utc)
            elapsed = (datetime.now(timezone.utc) - prev_dt).total_seconds()
            return elapsed < self.cooldown_seconds
        except ValueError:
            return False

    def _send_telegram_if_configured(self, title: str, message: str, severity: str) -> bool:
        if not self.telegram_token or not self.telegram_chat_id:
            return False
        if severity not in ("High", "Critical"):
            return False
        try:
            url = f"https://api.telegram.org/bot{self.telegram_token}/sendMessage"
            resp = httpx.post(
                url,
                json={"chat_id": self.telegram_chat_id, "text": f"🚨 {title}\n\n{message}"},
                timeout=8.0,
            )
            return resp.status_code == 200
        except Exception:
            return False
