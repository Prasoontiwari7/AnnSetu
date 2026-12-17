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
        body = json.loads(event.get('body') or '{}')
        claimed_by = body['claimed_by']
        volunteer_email = body['volunteer_email']
    except (KeyError, TypeError, ValueError):
        return _respond(400, {'error': 'claimed_by and volunteer_email are required'})

    try:
        TABLE.update_item(
            Key={'donationId': donation_id},
            UpdateExpression='SET #status = :claimed, claimed_by = :by, volunteer_email = :email',
            ExpressionAttributeNames={'#status': 'status'},
            ExpressionAttributeValues={
                ':claimed': 'CLAIMED',
                ':open': 'OPEN',
                ':by': claimed_by,
                ':email': volunteer_email},
            ConditionExpression='#status = :open')
    except ClientError as err:
        if err.response['Error']['Code'] == 'ConditionalCheckFailedException':
            return _respond(409, {'error': 'Donation is not OPEN'})
        raise

    topic_arn = os.environ.get('TOPIC_ARN')
    if topic_arn:
        SNS.publish(
            TopicArn=topic_arn,
            Subject='Donation claimed',
            Message=json.dumps({'donationId': donation_id, 'status': 'CLAIMED',
                                'claimed_by': claimed_by, 'volunteer_email': volunteer_email}))

    return _respond(200, {'donationId': donation_id, 'status': 'CLAIMED'})


def _respond(status_code, body):
    return {'statusCode': status_code, 'headers': HEADERS, 'body': json.dumps(body)}
