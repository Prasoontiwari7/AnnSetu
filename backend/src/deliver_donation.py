import json
import os

import boto3
from botocore.exceptions import ClientError

TABLE = boto3.resource('dynamodb').Table(os.environ['TABLE_NAME'])
SNS = boto3.client('sns')
HEADERS = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}


def lambda_handler(event, context):
    donation_id = (event.get('pathParameters') or {}).get('id')
    if not donation_id:
        return _respond(400, {'error': 'donationId is required'})

    try:
        TABLE.update_item(
            Key={'donationId': donation_id},
            UpdateExpression='SET #status = :delivered',
            ExpressionAttributeNames={'#status': 'status'},
            ExpressionAttributeValues={':delivered': 'DELIVERED', ':claimed': 'CLAIMED'},
            ConditionExpression='#status = :claimed')
    except ClientError as err:
        if err.response['Error']['Code'] == 'ConditionalCheckFailedException':
            return _respond(409, {'error': 'Donation is not CLAIMED'})
        raise

    topic_arn = os.environ.get('TOPIC_ARN')
    if topic_arn:
        SNS.publish(
            TopicArn=topic_arn,
            Subject='Donation delivered',
            Message=json.dumps({'donationId': donation_id, 'status': 'DELIVERED'}))

    return _respond(200, {'donationId': donation_id, 'status': 'DELIVERED'})


def _respond(status_code, body):
    return {'statusCode': status_code, 'headers': HEADERS, 'body': json.dumps(body)}
