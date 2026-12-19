import os

import boto3
from botocore.exceptions import ClientError
from decimal import Decimal

from common import ok, error, get_caller, decimal_default, publish_alert

TABLE = boto3.resource('dynamodb').Table(os.environ['TABLE_NAME'])
SNS = boto3.client('sns')
HEADERS = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}


def lambda_handler(event, context):
    # Get caller from JWT claims
    caller = get_caller(event)
    user_id = caller.get("user_id")
    if not user_id:
        return error("UNAUTHORIZED", "Missing required JWT claims", 401)

    donation_id = (event.get('pathParameters') or {}).get('id')
    if not donation_id:
        return error("MISSING_ID", "donationId is required", 400)

    try:
        TABLE.update_item(
            Key={'donationId': donation_id},
            UpdateExpression='SET #status = :cancelled',
            ExpressionAttributeNames={'#status': 'status'},
            ExpressionAttributeValues={
                ':cancelled': 'CANCELLED',
                ':open': 'OPEN',
                ':claimed': 'CLAIMED',
                ':uid': user_id,
            },
            ConditionExpression='donor_id = :uid AND #status IN (:open, :claimed)',
        )
    except ClientError as err:
        if err.response['Error']['Code'] == 'ConditionalCheckFailedException':
            return error("NOT_CANCELLABLE", 'Only the donor can cancel an OPEN or CLAIMED donation', 409)
        raise

    item = {}
    try:
        item = TABLE.get_item(Key={'donationId': donation_id}).get('Item') or {}
    except ClientError:
        item = {}

    title = item.get('title') or 'Food donation'
    quantity = item.get('quantity') or 'unspecified quantity'
    publish_alert(
        SNS,
        os.environ.get('TOPIC_ARN'),
        'Donation cancelled',
        f"Donation cancelled: {title} ({quantity}) is no longer available. Status: CANCELLED.",
    )

    return ok({'donationId': donation_id, 'status': 'CANCELLED'})


def _decimal_default(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError('Unsupported type: ' + type(value).__name__)