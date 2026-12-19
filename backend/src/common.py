"""Shared helpers for AnnSetu Lambda functions."""

import json
import os
from decimal import Decimal
from typing import Any, Optional


HEADERS = {"Content-Type": "application/json", "Access-Control-Allow-Origin": "*"}

ALLOWED_ROLES = {"donor", "restaurant", "ngo", "volunteer"}


def ok(body: Any, status_code: int = 200) -> dict:
    """Standard successful response with CORS headers and Decimal serialization."""
    return {
        "statusCode": status_code,
        "headers": HEADERS,
        "body": json.dumps(body, default=decimal_default),
    }


def error(code: str, message: str, status_code: int = 400) -> dict:
    """Standard error response with CORS headers."""
    return {
        "statusCode": status_code,
        "headers": HEADERS,
        "body": json.dumps({"error": {"code": code, "message": message}}),
    }


def decimal_default(value: Any):
    """JSON-serialize DynamoDB Decimal values back to int/float."""
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError("Unsupported type: " + type(value).__name__)


def get_caller(event: dict) -> dict:
    """Extract caller identity strictly from JWT claims in the API authorizer context.

    Never trust caller identity from the request body.
    """
    claims = event.get("requestContext", {}).get("authorizer", {}).get("jwt", {}).get("claims", {})
    return {
        "user_id": claims.get("sub"),
        "role": claims.get("custom:role"),
        "email": claims.get("email"),
    }


def publish_alert(sns, topic_arn: Optional[str], subject: str, message: str) -> bool:
    """Publish a plain-English alert to SNS. Best-effort: never raises."""
    if not topic_arn:
        return False
    try:
        sns.publish(TopicArn=topic_arn, Subject=subject[:100], Message=message)
        return True
    except Exception:
        return False


# ---------------------------------------------------------------------------
# Input validation helpers
# ---------------------------------------------------------------------------


def validate_string(
    value: Any,
    field_name: str,
    *,
    min_length: Optional[int] = None,
    max_length: Optional[int] = None,
    required: bool = False,
) -> Optional[str]:
    """Validate an optional/required string field with length bounds."""
    if value is None or value == "":
        if required:
            raise ValueError(f"{field_name} is required")
        return None
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be a string")
    if min_length is not None and len(value) < min_length:
        raise ValueError(f"{field_name} must be at least {min_length} characters")
    if max_length is not None and len(value) > max_length:
        raise ValueError(f"{field_name} must be at most {max_length} characters")
    return value


def validate_number(
    value: Any,
    field_name: str,
    *,
    min_value: Optional[float] = None,
    max_value: Optional[float] = None,
    required: bool = False,
) -> Optional[Decimal]:
    """Validate an optional/required numeric field, returning Decimal(str(v))."""
    if value is None or value == "":
        if required:
            raise ValueError(f"{field_name} is required")
        return None
    try:
        parsed = Decimal(str(value))
    except Exception as exc:
        raise ValueError(f"{field_name} must be a number") from exc
    if min_value is not None and parsed < Decimal(str(min_value)):
        raise ValueError(f"{field_name} must be at least {min_value}")
    if max_value is not None and parsed > Decimal(str(max_value)):
        raise ValueError(f"{field_name} must be at most {max_value}")
    return parsed


def validate_enum(value: Any, field_name: str, allowed: set) -> Any:
    """Validate that value is one of the allowed values."""
    if value not in allowed:
        raise ValueError(
            f"{field_name} must be one of: " + ", ".join(sorted(allowed))
        )
    return value
