"""
label_rules.py
──────────────
The rule for which food labels may be used for training, shared by the
retraining pipeline and the daily alert Lambda.

A food counts only after MIN_USERS different users have used that name.
Labels saved before user ids were recorded cannot show who made them, so they
do not count towards the 3 users. Once 3 known users agree on a food, its older
labels are used too.
"""
from collections import defaultdict

MIN_USERS = 3


def scan_all(table) -> list:
    """Every item in the table, across all pages."""
    response = table.scan()
    items = response.get("Items", [])
    while "LastEvaluatedKey" in response:
        response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
        items.extend(response.get("Items", []))
    return items


def food_key(item: dict) -> str:
    return (item.get("food_name") or "").strip().lower()


def training_labels(items: list) -> list:
    """Labels that are confirmed, have a photo, are not used yet, and name a food 3 users agree on."""
    confirmed = [i for i in items if i.get("confirmed") is True and food_key(i)]
    users = defaultdict(set)
    for item in confirmed:
        if item.get("user_id"):
            users[food_key(item)].add(item["user_id"])
    agreed = {food for food, ids in users.items() if len(ids) >= MIN_USERS}
    return [
        i for i in confirmed
        if food_key(i) in agreed and i.get("image_url") and not i.get("used_for_training")
    ]
