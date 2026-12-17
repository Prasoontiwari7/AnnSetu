import json
import os
from decimal import Decimal

import boto3

from common import ok, error, get_caller, decimal_default

TABLE = boto3.resource('dynamodb').Table(os.environ['TABLE_NAME'])
S3 = boto3.client('s3')
HEADERS = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}


def lambda_handler(event, context):
    # Get caller from JWT claims
    caller = get_caller(event)
    user_id = caller.get("user_id")

    status = (event.get('queryStringParameters') or {}).get('status', 'OPEN')
    result = TABLE.query(
        IndexName='StatusIndex',
        KeyConditionExpression='#status = :status',
        ExpressionAttributeNames={'#status': 'status'},
        ExpressionAttributeValues={':status': status},
        ScanIndexForward=False)

    donations = []
    for item in result['Items']:
        # Redact PII: remove phone and exactAddress unless user is donor or claimer
        if user_id != item.get('donor_id') and user_id != item.get('claimed_by_id'):
            item = dict(item)  # shallow copy
            item.pop('phone', None)
            item.pop('exactAddress', None)
            item.pop('volunteer_email', None)
        if item.get('image_key'):
            item['image_url'] = S3.generate_presigned_url(
                'get_object',
                Params={'Bucket': os.environ['BUCKET_NAME'], 'Key': item['image_key']},
                ExpiresIn=3600)
        donations.append(item)

    return ok({'donations': donations})


def _decimal_default(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError('Unsupported type: ' + type(value).__name__)
