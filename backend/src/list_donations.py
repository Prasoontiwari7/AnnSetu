import json
import os
from decimal import Decimal

import boto3

TABLE = boto3.resource('dynamodb').Table(os.environ['TABLE_NAME'])
S3 = boto3.client('s3')
HEADERS = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}


def lambda_handler(event, context):
    status = (event.get('queryStringParameters') or {}).get('status', 'OPEN')
    result = TABLE.query(
        IndexName='StatusIndex',
        KeyConditionExpression='#status = :status',
        ExpressionAttributeNames={'#status': 'status'},
        ExpressionAttributeValues={':status': status},
        ScanIndexForward=False)

    donations = []
    for item in result['Items']:
        if item.get('image_key'):
            item['image_url'] = S3.generate_presigned_url(
                'get_object',
                Params={'Bucket': os.environ['BUCKET_NAME'], 'Key': item['image_key']},
                ExpiresIn=3600)
        donations.append(item)

    return {'statusCode': 200, 'headers': HEADERS,
            'body': json.dumps({'donations': donations}, default=_decimal_default)}


def _decimal_default(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError('Unsupported type: ' + type(value).__name__)
