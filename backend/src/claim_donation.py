import json
import os
import boto3
from botocore.exceptions import ClientError
from decimal import Decimal

from common import ok, error, get_caller, decimal_default
from notifications import send_email_safe, build_claim_email

TABLE = boto3.resource('dynamodb').Table(os.environ['TABLE_NAME'])
SNS = boto3.client('sns')
HEADERS = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}

def lambda_handler(event, context):
    caller = get_caller(event)
    claimed_by_id = caller.get("user_id")
    volunteer_email = caller.get("email")

    if not claimed_by_id or not volunteer_email:
        return error("UNAUTHORIZED", "Missing required JWT claims", 401)

    donation_id = (event.get('pathParameters') or {}).get('id')
    if not donation_id:
        return error("MISSING_ID", "donationId is required", 400)

    try:
        item = TABLE.get_item(Key={'donationId': donation_id}).get('Item')
    except Exception:
        return error("NOT_FOUND", "Donation not found", 404)
    if not item:
        return error("NOT_FOUND", "Donation not found", 404)

    try:
        TABLE.update_item(
            Key={'donationId': donation_id},
            UpdateExpression='SET #status = :claimed, claimed_by_id = :by, volunteer_email = :email',
            ExpressionAttributeNames={'#status': 'status'},
            ExpressionAttributeValues={
                ':claimed': 'CLAIMED',
                ':by': claimed_by_id,
                ':email': volunteer_email,
                ':open': 'OPEN',
            },
            ConditionExpression='#status = :open',
        )
    except ClientError as err:
        if err.response['Error']['Code'] == 'ConditionalCheckFailedException':
            return error("NOT_OPEN", 'Donation is not OPEN', 409)
        raise

    # Send claim notification emails (best-effort, never crashes response)
    try:
        donor_email = item.get('donor_email') or item.get('donor_id') or ''
        title = item.get('title') or 'Food donation'
        portions = item.get('quantity') or '—'
        pickup_location = item.get('location') or item.get('exactAddress') or '—'
        subject, body_text, body_html = build_claim_email(title, portions, pickup_location, volunteer_email, donor_email)
        recipients = [addr for addr in [donor_email, volunteer_email] if addr]
        send_email_safe(recipients, subject, body_text, body_html)
    except Exception:
        pass

    topic_arn = os.environ.get('TOPIC_ARN')
    if topic_arn:
        SNS.publish(
            TopicArn=topic_arn,
            Subject='Donation claimed',
            Message=json.dumps({'donationId': donation_id, 'status': 'CLAIMED',
                                'claimed_by': claimed_by_id, 'volunteer_email': volunteer_email}))

    return ok({'donationId': donation_id, 'status': 'CLAIMED'})

def _decimal_default(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError('Unsupported type: ' + type(value).__name__)
