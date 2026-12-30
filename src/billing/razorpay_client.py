import os
import json
import time
import logging
import urllib.request
try:
    import razorpay
except ImportError:
    razorpay = None

logger = logging.getLogger(__name__)

RAZORPAY_KEY_ID = os.environ.get("RAZORPAY_KEY_ID", "")
RAZORPAY_KEY_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "")

# Canonical USD plan pricing; INR amount is computed dynamically using live USD -> INR rate.
PLAN_PRICING = {
    "solo": {
        "name": "Lead Only Plan",
        "amount_usd": 4,
        "currency": "INR",
        "queries_limit": 2500,
        "seats": 1
    },
    "teams": {
        "name": "Team Plan",
        "amount_usd": 19,
        "currency": "INR",
        "queries_limit": 15000,
        "seats": 10
    }
}

FX_CACHE_TTL_SECONDS = 6 * 3600  # 6 hours
FALLBACK_USD_TO_INR = float(os.environ.get("USD_TO_INR_FALLBACK", "87.0"))
_fx_cache = {"rate": None, "fetched_at": 0.0, "source": "fallback"}


def get_usd_to_inr_rate() -> dict:
    """
    Returns the live USD -> INR exchange rate (cached 6 hours in memory).
    Falls back gracefully to USD_TO_INR_FALLBACK (default 87.0) if the FX API is unreachable.
    """
    now = time.time()
    if _fx_cache["rate"] and (now - _fx_cache["fetched_at"] < FX_CACHE_TTL_SECONDS):
        return {
            "rate": _fx_cache["rate"],
            "source": "cached",
            "fetched_at": _fx_cache["fetched_at"],
        }

    try:
        req = urllib.request.Request(
            "https://open.er-api.com/v6/latest/USD",
            headers={"User-Agent": "CognitragBilling/1.0"},
        )
        with urllib.request.urlopen(req, timeout=4) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        inr_rate = float(payload.get("rates", {}).get("INR", 0))
        if 50.0 < inr_rate < 200.0:
            _fx_cache["rate"] = round(inr_rate, 2)
            _fx_cache["fetched_at"] = now
            _fx_cache["source"] = "live"
            logger.info(f"[FX] Updated live USD->INR rate: {_fx_cache['rate']}")
            return {
                "rate": _fx_cache["rate"],
                "source": "live",
                "fetched_at": now,
            }
    except Exception as e:
        logger.warning(f"[FX] Failed to fetch live USD->INR rate, using fallback: {e}")

    rate = _fx_cache["rate"] or FALLBACK_USD_TO_INR
    return {"rate": round(rate, 2), "source": "fallback", "fetched_at": _fx_cache["fetched_at"]}


def get_live_plan_pricing() -> dict:
    """Returns USD + live converted INR pricing for all plans."""
    fx = get_usd_to_inr_rate()
    rate = fx["rate"]
    plans = {}
    for key, info in PLAN_PRICING.items():
        amount_inr = int(round(info["amount_usd"] * rate))
        plans[key] = {
            **info,
            "amount_inr": amount_inr,
            "amount_paise": amount_inr * 100,
        }
    return {
        "usd_to_inr_rate": rate,
        "rate_source": fx["source"],
        "plans": plans,
    }


def get_razorpay_client():
    """Initializes and returns an authenticated Razorpay client."""
    if razorpay is None:
        raise RuntimeError("razorpay package is not installed. Run: pip install razorpay>=1.4.1")
    return razorpay.Client(auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))


def create_razorpay_order(tenant_id: str, plan: str = "solo", user_email: str = None) -> dict:
    """
    Creates an order in Razorpay using live USD -> INR conversion.
    """
    plan_key = plan.lower()
    if plan_key not in PLAN_PRICING:
        plan_key = "solo"

    live = get_live_plan_pricing()
    plan_info = live["plans"][plan_key]
    rate = live["usd_to_inr_rate"]
    client = get_razorpay_client()

    order_payload = {
        "amount": plan_info["amount_paise"],
        "currency": plan_info["currency"],
        "receipt": f"rcpt_{tenant_id[:8]}_{plan_key}",
        "notes": {
            "tenant_id": str(tenant_id),
            "plan": plan_key,
            "plan_name": plan_info["name"],
            "amount_usd": str(plan_info["amount_usd"]),
            "amount_inr": str(plan_info["amount_inr"]),
            "usd_to_inr_rate": str(rate),
            "user_email": user_email or ""
        }
    }

    try:
        order = client.order.create(data=order_payload)
        logger.info(
            f"[Razorpay] Created order {order.get('id')} for tenant {tenant_id} "
            f"({plan_key}: ${plan_info['amount_usd']} -> ₹{plan_info['amount_inr']} @ {rate})"
        )
        return {
            "order_id": order.get("id"),
            "amount": order.get("amount"),
            "amount_usd": plan_info["amount_usd"],
            "amount_inr": plan_info["amount_inr"],
            "usd_to_inr_rate": rate,
            "currency": order.get("currency"),
            "key_id": RAZORPAY_KEY_ID,
            "plan": plan_key,
            "plan_name": plan_info["name"]
        }
    except Exception as e:
        logger.error(f"[Razorpay] Order creation failed: {e}")
        return {"error": str(e)}

def verify_razorpay_payment(order_id: str, payment_id: str, signature: str) -> bool:
    """
    Cryptographically verifies the HMAC SHA-256 signature from Razorpay.
    """
    client = get_razorpay_client()
    try:
        client.utility.verify_payment_signature({
            "razorpay_order_id": order_id,
            "razorpay_payment_id": payment_id,
            "razorpay_signature": signature
        })
        logger.info(f"[Razorpay] Verified payment signature for order {order_id}, payment {payment_id}")
        return True
    except razorpay.errors.SignatureVerificationError as e:
        logger.error(f"[Razorpay] Signature verification failed: {e}")
        return False
    except Exception as e:
        logger.error(f"[Razorpay] Unexpected verification error: {e}")
        return False
