import json
import os
from datetime import datetime, timezone

import boto3
from botocore.exceptions import ClientError
from decimal import Decimal
from common import ok, error, get_caller, decimal_default

TABLE = boto3.resource('dynamodb').Table(os.environ['TABLE_NAME'])
SNS = boto3.client('sns')


def lambda_handler(event, context):
    caller = get_caller(event)
    user_id = caller.get('user_id')
    role = caller.get('role')
    user_email = caller.get('email')

    if not user_id:
        return error('UNAUTHORIZED', 'Missing required JWT claims', 401)

    donation_id = (event.get('pathParameters') or {}).get('id')
    if not donation_id:
        return error('MISSING_ID', 'donationId is required', 400)

    body = json.loads(event.get('body') or '{}')
    lat = body.get('lat')
    lng = body.get('lng')

    if lat is None or lng is None:
        return error('VALIDATION_ERROR', 'lat and lng are required', 400)

    # Validate lat/lng as floats
    try:
        lat_f = float(lat)
        lng_f = float(lng)
    except (TypeError, ValueError):
        return error('VALIDATION_ERROR', 'lat and lng must be valid floats', 400)

    if not (-90 <= lat_f <= 90) or not (-180 <= lng_f <= 180):
        return error('VALIDATION_ERROR', 'Coordinates out of valid range', 400)

    # Verify the caller is the volunteer/NGO who claimed this donation (status = CLAIMED)
    try:
        item = TABLE.get_item(Key={'donationId': donation_id}).get('Item')
    except ClientError:
        return error('INTERNAL_ERROR', 'Could not load this donation right now. Please try again.', 500)
    if not item:
        return error('NOT_FOUND', 'Donation not found', 404)

    if item.get('status') != 'CLAIMED':
        return error('NOT_CLAIMED', 'Donation is not currently claimed', 409)

    claimed_by_id = item.get('claimed_by_id')
    if not claimed_by_id or claimed_by_id != user_id:
        return error('NOT_CLAIMED', 'You are not the claimer of this donation', 409)

    # Update live location and timestamp
    now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

    TABLE.update_item(
        Key={'donationId': donation_id},
        UpdateExpression='SET liveLat = :lat, liveLng = :lng, liveUpdatedAt = :ts',
        ExpressionAttributeValues={
            ':lat': Decimal(str(lat_f)),
            ':lng': Decimal(str(lng_f)),
            ':ts': now_iso,
        },
    )

    # Publish SNS alert for location update (optional, keeps existing SNS alerts as fallback)
    topic_arn = os.environ.get('TOPIC_ARN')
    if topic_arn:
        try:
            SNS.publish(
                TopicArn=topic_arn,
                Subject='Donation location update',
                Message=json.dumps({
                    'donationId': donation_id,
                    'lat': lat_f,
                    'lng': lng_f,
                    'updatedAt': now_iso,
                    'claimed_by': user_email,
                }),
            )
        except ClientError:
            pass  # SES errors in notifications are caught separately; SNS best-effort

    return ok({
        'donationId': donation_id,
        'lat': lat_f,
        'lng': lng_f,
        'updatedAt': now_iso,
    })
