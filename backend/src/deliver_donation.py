import json
import os

import boto3
from botocore.exceptions import ClientError
from decimal import Decimal

from common import ok, error, get_caller, decimal_default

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
            UpdateExpression='SET #status = :delivered',
            ExpressionAttributeNames={'#status': 'status'},
            ExpressionAttributeValues={
                ':delivered': 'DELIVERED',
                ':claimed': 'CLAIMED',
                ':uid': user_id,
            },
            ConditionExpression='#status = :claimed AND claimed_by_id = :uid',
        )
    except ClientError as err:
        if err.response['Error']['Code'] == 'ConditionalCheckFailedException':
            return error("NOT_CLAIMED", 'Donation is not CLAIMED by you', 409)
        raise

    topic_arn = os.environ.get('TOPIC_ARN')
    if topic_arn:
        SNS.publish(
            TopicArn=topic_arn,
            Subject='Donation delivered',
            Message=json.dumps({'donationId': donation_id, 'status': 'DELIVERED'}))

    return ok({'donationId': donation_id, 'status': 'DELIVERED'})


def _decimal_default(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError('Unsupported type: ' + type(value).__name__)
