"""
Checks on what the OpenAI API says about a photo or a food name, before a user
sees it. Numbers must be real, non-negative and physically possible, and totals
are rebuilt from the items so they always add up. A photo without food is
turned away with a clear message.
"""
import re

NOT_FOOD_MESSAGE = (
    "This photo doesn't look like food. Please take a clear photo of your meal or drink."
)


# ── Output guardrail: are the nutrition numbers sensible? ─────────────────
MAX_ITEMS         = 15
MAX_ITEM_GRAMS    = 2500
MAX_PLATE_KCAL    = 6000
MAX_KCAL_PER_GRAM = 9.5     # pure fat is about 9 kcal per gram
NUMBER_FIELDS     = ("weight_grams", "calories", "protein", "carbs", "fat")


class NotFoodPhoto(ValueError):
    """The model says there is no food or drink in the photo."""


def _number(value) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if number == number and abs(number) != float("inf") else None


def _clean_name(value) -> str:
    name = re.sub(r"<[^>]*>", " ", str(value or ""))
    name = re.sub(r"[\x00-\x1f\x7f]", " ", name)
    return re.sub(r"\s+", " ", name).strip()[:80]


def check_plate(data: dict | None) -> tuple[dict | None, list[str]]:
    """
    Validates the plate JSON from the OpenAI API.

    Returns (clean_result, flags). clean_result is None when nothing usable is
    left. flags name every rule that fired, for monitoring.
    Raises NotFoodPhoto when the model says the photo has no food.
    """
    flags: list[str] = []
    if not isinstance(data, dict):
        return None, ["bad_json"]
    if data.get("is_food") is False:
        raise NotFoodPhoto()

    raw_items = data.get("items")
    if not isinstance(raw_items, list):
        return None, ["bad_json"]
    if len(raw_items) > MAX_ITEMS:
        flags.append("too_many_items")
        raw_items = raw_items[:MAX_ITEMS]

    items = []
    for raw in raw_items:
        if not isinstance(raw, dict):
            flags.append("bad_item")
            continue
        name = _clean_name(raw.get("food") or raw.get("name"))
        if not name:
            flags.append("bad_item")
            continue
        values = {f: _number(raw.get(f)) for f in NUMBER_FIELDS}
        if values["calories"] is None:
            flags.append("missing_calories")
            continue
        for f, v in values.items():
            if v is not None and v < 0:
                flags.append("negative_value")
                values[f] = 0.0
        for f in ("protein", "carbs", "fat"):
            if values[f] is None:
                values[f] = 0.0

        weight = values["weight_grams"]
        if weight is not None and weight > MAX_ITEM_GRAMS:
            flags.append("item_too_heavy")
            continue
        if weight and values["calories"] / weight > MAX_KCAL_PER_GRAM:
            flags.append("impossible_density")
            continue

        macro_kcal = 4 * values["protein"] + 4 * values["carbs"] + 9 * values["fat"]
        if macro_kcal > values["calories"] * 1.25 + 40:
            # Macros can't hold more energy than the item. Trust the macros.
            flags.append("calories_below_macros")
            values["calories"] = macro_kcal

        items.append({
            "food"        : name,
            "weight_grams": round(weight) if weight else None,
            "calories"    : round(values["calories"]),
            "protein"     : round(values["protein"], 1),
            "carbs"       : round(values["carbs"], 1),
            "fat"         : round(values["fat"], 1),
        })

    if not items:
        return None, flags or ["no_items"]

    totals = {
        "total_calories": round(sum(i["calories"] for i in items)),
        "total_protein" : round(sum(i["protein"] for i in items), 1),
        "total_carbs"   : round(sum(i["carbs"] for i in items), 1),
        "total_fat"     : round(sum(i["fat"] for i in items), 1),
    }
    if totals["total_calories"] <= 0:
        return None, flags + ["zero_calories"]
    if totals["total_calories"] > MAX_PLATE_KCAL:
        return None, flags + ["plate_too_large"]

    claimed = _number(data.get("total_calories"))
    if claimed is not None and abs(claimed - totals["total_calories"]) > max(10, 0.05 * totals["total_calories"]):
        flags.append("totals_recomputed")

    primary = _clean_name(data.get("primary_food")) or items[0]["food"]
    return {
        "items"       : items,
        **totals,
        "primary_food": primary,
    }, flags


def check_per_100g(calories, protein, carbs, fat) -> list[str]:
    """Flags for a per-100g lookup. An empty list means the values look fine."""
    flags = []
    values = [_number(v) for v in (calories, protein, carbs, fat)]
    if any(v is None or v < 0 for v in values):
        return ["bad_value"]
    kcal, p, c, f = values
    if kcal > 950:
        flags.append("impossible_density")
    if p + c + f > 105:
        flags.append("macros_over_100g")
    return flags
