import os
from datetime import datetime, timezone

import boto3
from botocore.exceptions import ClientError

from common import ok, error, get_caller, publish_alert

TABLE = boto3.resource('dynamodb').Table(os.environ['TABLE_NAME'])
SNS = boto3.client('sns')


def lambda_handler(event, context):
    caller = get_caller(event)
    user_id = caller.get('user_id')
    user_email = caller.get('email')

    if not user_id:
        return error('UNAUTHORIZED', 'Missing required JWT claims', 401)

    donation_id = (event.get('pathParameters') or {}).get('id')
    if not donation_id:
        return error('MISSING_ID', 'donationId is required', 400)

    now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

    try:
        resp = TABLE.update_item(
            Key={'donationId': donation_id},
            UpdateExpression=(
                'SET #s = :open, updatedAt = :now '
                'REMOVE claimed_by, claimed_by_id, claimed_at, volunteer_email, liveLat, liveLng, liveUpdatedAt'
            ),
            ExpressionAttributeNames={'#s': 'status'},
            ExpressionAttributeValues={
                ':open': 'OPEN',
                ':claimed': 'CLAIMED',
                ':uid': user_id,
                ':now': now_iso,
            },
            ConditionExpression='#s = :claimed AND claimed_by_id = :uid',
            ReturnValues='ALL_NEW',
        )
    except ClientError as err:
        if err.response['Error']['Code'] == 'ConditionalCheckFailedException':
            return error('NOT_CLAIMED', 'Donation is not CLAIMED by you', 409)
        raise

    item = resp.get('Attributes') or {}
    title = item.get('title') or 'Food donation'
    quantity = item.get('quantity') or 'unspecified quantity'
    releaser = user_email or user_id

    publish_alert(
        SNS,
        os.environ.get('TOPIC_ARN'),
        'Donation released',
        f"Donation released: {title} ({quantity}) was released by {releaser} and is OPEN again.",
    )

    return ok({'donationId': donation_id, 'status': 'OPEN'})
