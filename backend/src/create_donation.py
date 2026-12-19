import json
import os
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import boto3

from common import ok, error, get_caller, validate_string, validate_number, validate_enum, decimal_default

SHELF_HOURS = {"hot_cooked": 4, "sweets_dairy": 12, "packaged_groceries": 72}
TABLE = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])
STATES = boto3.client("stepfunctions")


def lambda_handler(event, context):
    # Get caller from JWT claims
    caller = get_caller(event)
    donor_id = caller.get("user_id")
    donor_email = caller.get("email")
    if not donor_id:
        return error("UNAUTHORIZED", "Missing donor identity", 401)

    # Parse and validate input
    try:
        body = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return error("INVALID_JSON", "Request body must be valid JSON", 400)

    try:
        food_type = validate_enum(body.get("food_type"), "food_type", set(SHELF_HOURS.keys()))
        hours_since_cooked = validate_number(
            body.get("hours_since_cooked"),
            "hours_since_cooked",
            min_value=0,
            max_value=72,
            required=True,
        )
        ambient_temp_c = validate_number(
            body.get("ambient_temp_c"),
            "ambient_temp_c",
            min_value=-10,
            max_value=60,
            required=True,
        )

        # Optional string fields with length limits
        title = validate_string(body.get("title"), "title", max_length=100)
        quantity = validate_string(body.get("quantity"), "quantity", max_length=50)
        location = validate_string(body.get("location"), "location", max_length=200)
        phone = validate_string(body.get("phone"), "phone", max_length=20)
        exact_address = validate_string(body.get("exactAddress"), "exactAddress", max_length=300)
        image_key = validate_string(body.get("imageKey"), "imageKey", max_length=200)
    except ValueError as exc:
        return error("VALIDATION_ERROR", str(exc), 400)

    now = datetime.now(timezone.utc)
    shelf_hours = SHELF_HOURS[food_type]
    temp_factor = 1 + max(0.0, float(ambient_temp_c) - 20) * 0.05
    consumed = max(0.0, float(hours_since_cooked)) * temp_factor
    urgency_score = min(100, round(consumed / shelf_hours * 100))
    safe_until = now + timedelta(hours=max(0.0, shelf_hours - consumed))

    donation = {
        "donationId": str(uuid.uuid4()),
        "donor_id": donor_id,
        "donor_email": donor_email,
        "status": "OPEN",
        "food_type": food_type,
        "hours_since_cooked": hours_since_cooked,
        "ambient_temp_c": ambient_temp_c,
        "urgency_score": urgency_score,
        "safe_until": safe_until.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "created_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    if title:
        donation["title"] = title
    if quantity:
        donation["quantity"] = quantity
    if location:
        donation["location"] = location
    if phone:
        donation["phone"] = phone
    if exact_address:
        donation["exactAddress"] = exact_address
    if image_key:
        donation["image_key"] = image_key

    TABLE.put_item(Item=donation)
    label = title or food_type.replace("_", " ")
    quantity_text = f" ({quantity})" if quantity else ""
    location_text = f" at {location}" if location else ""
    safe_until_text = safe_until.strftime("%d %b %Y, %I:%M %p UTC")
    alert_message = (
        f"New donation posted: {label}{quantity_text}{location_text}. "
        f"Safe until {safe_until_text}."
    )
    alert_payload = {k: v for k, v in donation.items() if k not in ("phone", "exactAddress")}
    alert_payload["message"] = alert_message
    execution = STATES.start_execution(
        stateMachineArn=os.environ["STATE_MACHINE_ARN"],
        input=json.dumps(alert_payload, default=decimal_default),
    )
    TABLE.update_item(
        Key={"donationId": donation["donationId"]},
        UpdateExpression="SET executionArn = :arn",
        ExpressionAttributeValues={":arn": execution["executionArn"]},
    )

    donation["executionArn"] = execution["executionArn"]
    return ok(donation, 201)

