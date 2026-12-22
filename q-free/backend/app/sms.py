"""Optional SMS through Twilio, so patients with basic phones are included.

Inbound:  text "JOIN <queue code>" to your Twilio number -> get a ticket by SMS.
Outbound: "your turn is close" and "please go to Room 2" alerts.
Everything is skipped quietly when Twilio isn't configured.
"""
from __future__ import annotations

import logging
from xml.sax.saxutils import escape

import httpx

from . import config

log = logging.getLogger("qfree.sms")

TEMPLATES = {
    "joined": {
        "en": "{place}: your number is {label}. {ahead} ahead of you, about {low}-{high} min. Track it: {link}",
        "ur": "{place}: آپ کا نمبر {label} ہے۔ آپ سے پہلے {ahead} لوگ ہیں، تقریباً {low}-{high} منٹ۔ دیکھیں: {link}",
        "es": "{place}: su número es {label}. {ahead} personas antes que usted, unos {low}-{high} min. Siga su turno: {link}",
        "ar": "{place}: رقمك {label}. أمامك {ahead}، حوالي {low}-{high} دقيقة. تابع دورك: {link}",
        "fr": "{place} : votre numéro est {label}. {ahead} avant vous, environ {low}-{high} min. Suivre : {link}",
    },
    "close": {
        "en": "{place}: {label}, your turn is close. Please come back now.",
        "ur": "{place}: {label}، آپ کی باری قریب ہے۔ براہ کرم ابھی واپس آئیں۔",
        "es": "{place}: {label}, su turno está cerca. Por favor regrese ahora.",
        "ar": "{place}: {label}، اقترب دورك. يرجى العودة الآن.",
        "fr": "{place} : {label}, votre tour approche. Merci de revenir maintenant.",
    },
    "called": {
        "en": "{place}: {label}, it's your turn. Please go to {counter}.",
        "ur": "{place}: {label}، آپ کی باری ہے۔ براہ کرم {counter} پر جائیں۔",
        "es": "{place}: {label}, es su turno. Por favor vaya a {counter}.",
        "ar": "{place}: {label}، حان دورك. يرجى التوجه إلى {counter}.",
        "fr": "{place} : {label}, c'est votre tour. Allez à {counter}.",
    },
}


def render(kind: str, lang: str, **values) -> str:
    t = TEMPLATES[kind].get(lang) or TEMPLATES[kind]["en"]
    return t.format(**values)


async def send(to: str | None, body: str) -> bool:
    if not to or not config.sms_enabled():
        return False
    url = f"https://api.twilio.com/2010-04-01/Accounts/{config.TWILIO_ACCOUNT_SID}/Messages.json"
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            r = await client.post(url, data={"To": to, "From": config.TWILIO_FROM, "Body": body},
                                  auth=(config.TWILIO_ACCOUNT_SID, config.TWILIO_AUTH_TOKEN))
            r.raise_for_status()
        return True
    except httpx.HTTPError as e:
        log.warning("SMS to %s failed: %s", to[-4:], e)
        return False


def twiml(message: str) -> str:
    return f'<?xml version="1.0" encoding="UTF-8"?><Response><Message>{escape(message)}</Message></Response>'
