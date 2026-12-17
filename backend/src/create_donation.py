import json
import os
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import boto3

SHELF_HOURS = {'hot_cooked': 4, 'sweets_dairy': 12, 'packaged_groceries': 72}
TABLE = boto3.resource('dynamodb').Table(os.environ['TABLE_NAME'])
STATES = boto3.client('stepfunctions')
HEADERS = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}


def lambda_handler(event, context):
    try:
        body = json.loads(event.get('body') or '{}')
        food_type = body['food_type']
        hours_since_cooked = float(body['hours_since_cooked'])
        ambient_temp_c = float(body['ambient_temp_c'])
    except (KeyError, TypeError, ValueError):
        return _respond(400, {'error': 'food_type, hours_since_cooked and ambient_temp_c are required'})
    if food_type not in SHELF_HOURS:
        return _respond(400, {'error': 'food_type must be one of: ' + ', '.join(sorted(SHELF_HOURS))})

    now = datetime.now(timezone.utc)
    shelf_hours = SHELF_HOURS[food_type]
    temp_factor = 1 + max(0.0, ambient_temp_c - 20) * 0.05
    consumed = max(0.0, hours_since_cooked) * temp_factor
    urgency_score = min(100, round(consumed / shelf_hours * 100))
    safe_until = now + timedelta(hours=max(0.0, shelf_hours - consumed))

    donation = {
        'donationId': str(uuid.uuid4()),
        'status': 'OPEN',
        'food_type': food_type,
        'hours_since_cooked': Decimal(str(hours_since_cooked)),
        'ambient_temp_c': Decimal(str(ambient_temp_c)),
        'urgency_score': urgency_score,
        'safe_until': safe_until.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'created_at': now.strftime('%Y-%m-%dT%H:%M:%SZ'),
    }
    if body.get('image_key'):
        donation['image_key'] = body['image_key']

    TABLE.put_item(Item=donation)
    execution = STATES.start_execution(
        stateMachineArn=os.environ['STATE_MACHINE_ARN'],
        input=json.dumps(donation, default=_decimal_default))
    TABLE.update_item(
        Key={'donationId': donation['donationId']},
        UpdateExpression='SET executionArn = :arn',
        ExpressionAttributeValues={':arn': execution['executionArn']})

    donation['executionArn'] = execution['executionArn']
    return _respond(201, donation)


def _respond(status_code, body):
    return {'statusCode': status_code, 'headers': HEADERS,
            'body': json.dumps(body, default=_decimal_default)}


def _decimal_default(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError('Unsupported type: ' + type(value).__name__)
