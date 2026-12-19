import os
from datetime import datetime, timezone
from decimal import Decimal

import boto3
from botocore.exceptions import ClientError

from common import ok, error, get_caller, decimal_default, publish_alert
from notifications import send_email_safe, build_delivery_email

TABLE = boto3.resource('dynamodb').Table(os.environ['TABLE_NAME'])
SNS = boto3.client('sns')
HEADERS = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}

def lambda_handler(event, context):
    caller = get_caller(event)
    user_id = caller.get("user_id")
    volunteer_email = caller.get("email")
    if not user_id:
        return error("UNAUTHORIZED", "Missing required JWT claims", 401)

    donation_id = (event.get('pathParameters') or {}).get('id')
    if not donation_id:
        return error("MISSING_ID", "donationId is required", 400)

    now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

    try:
        TABLE.update_item(
            Key={'donationId': donation_id},
            UpdateExpression='SET #s = :delivered, delivered_at = :now, updatedAt = :now',
            ExpressionAttributeNames={'#s': 'status'},
            ExpressionAttributeValues={
                ':delivered': 'DELIVERED',
                ':claimed': 'CLAIMED',
                ':uid': user_id,
                ':now': now_iso,
            },
            ConditionExpression='#s = :claimed AND claimed_by_id = :uid',
        )
    except ClientError as err:
        if err.response['Error']['Code'] == 'ConditionalCheckFailedException':
            return error("NOT_CLAIMED", 'Donation is not CLAIMED by you', 409)
        raise

    item = {}
    try:
        item = TABLE.get_item(Key={'donationId': donation_id}).get('Item') or {}
    except ClientError:
        item = {}

    title = item.get('title') or 'Food donation'
    quantity = item.get('quantity') or 'unspecified quantity'

    # Notify donor + volunteer by email (best-effort, never crashes response)
    try:
        donor_email = item.get('donor_email') or item.get('donor_id') or ''
        subject, body_text, body_html = build_delivery_email(title, quantity, now_iso, volunteer_email or '', donor_email)
        recipients = [addr for addr in [donor_email, volunteer_email] if addr]
        send_email_safe(recipients, subject, body_text, body_html)
    except Exception:
        pass

    publish_alert(
        SNS,
        os.environ.get('TOPIC_ARN'),
        'Donation delivered',
        f"Donation delivered: {title} ({quantity}) was marked delivered. Thank you!",
    )

    return ok({'donationId': donation_id, 'status': 'DELIVERED'})

def _decimal_default(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError('Unsupported type: ' + type(value).__name__)
