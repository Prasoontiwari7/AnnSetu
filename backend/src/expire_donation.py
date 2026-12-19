import os

import boto3
from botocore.exceptions import ClientError

from common import publish_alert

TABLE = boto3.resource('dynamodb').Table(os.environ['TABLE_NAME'])
SNS = boto3.client('sns')


def lambda_handler(event, context):
    donation_id = event.get('donationId')
    if not donation_id:
        return {'error': 'donationId is required'}

    item = TABLE.get_item(Key={'donationId': donation_id}).get('Item')
    if not item:
        return {'donationId': donation_id, 'error': 'Donation not found', 'expired': False}
    if item.get('status') != 'OPEN':
        return {'donationId': donation_id, 'status': item.get('status'), 'expired': False}

    try:
        TABLE.update_item(
            Key={'donationId': donation_id},
            UpdateExpression='SET #status = :expired',
            ExpressionAttributeNames={'#status': 'status'},
            ExpressionAttributeValues={':expired': 'EXPIRED', ':open': 'OPEN'},
            ConditionExpression='#status = :open')
    except ClientError as err:
        if err.response['Error']['Code'] == 'ConditionalCheckFailedException':
            return {'donationId': donation_id, 'expired': False, 'reason': 'status changed before expiry'}
        raise

    title = item.get('title') or (item.get('food_type') or 'Food donation').replace('_', ' ')
    quantity = item.get('quantity') or 'unspecified quantity'
    safe_until = item.get('safe_until') or 'its safe window'
    publish_alert(
        SNS,
        os.environ.get('TOPIC_ARN'),
        'Donation expired',
        f"Donation expired: {title} ({quantity}) was not claimed in time. Safe until {safe_until} had passed.",
    )

    return {'donationId': donation_id, 'status': 'EXPIRED', 'expired': True}
