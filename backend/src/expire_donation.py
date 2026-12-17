import json
import os

import boto3
from botocore.exceptions import ClientError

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

    topic_arn = os.environ.get('TOPIC_ARN')
    if topic_arn:
        SNS.publish(
            TopicArn=topic_arn,
            Subject='Donation expired',
            Message=json.dumps({'donationId': donation_id, 'status': 'EXPIRED',
                                'food_type': item.get('food_type'),
                                'safe_until': item.get('safe_until')}))

    return {'donationId': donation_id, 'status': 'EXPIRED', 'expired': True}
